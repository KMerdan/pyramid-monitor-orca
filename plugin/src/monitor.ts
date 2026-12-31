import { inspectResult, type Plan } from './plan.ts'
import type { Inspection } from './plan-types.ts'
import { createConnection } from 'node:net'
import {
  parseInstant,
  notification,
  offeredVersion,
  response,
  sameInstant,
  type Reading,
  type ReportReading,
  type ReportWindow,
} from './protocol.ts'
import type { Binding } from './registration.ts'
import { earlierHistoryState, shiftDate, type ActiveSearchMeta } from './report.ts'
import { check, frame, Frames, fields } from './wire.ts'

type Failure = 'restart' | 'revoked' | 'incompatible' | 'protocol' | 'unavailable'
export type Update = Reading | Failure | 'resync'
type Expected = 'hello' | 'snapshot' | 'subscribed'
export type ReportFailure = Failure | 'unsupported' | 'expired' | 'invalid'
export type ReportQuery = {
  mode: 'window' | 'active'
  asOf: string
  window: ReportWindow
  maxWeeks?: number
}
export type ReportOutcome =
  | { kind: 'report'; reading: ReportReading; search?: ActiveSearchMeta }
  | { kind: ReportFailure }

// One connection and at most one active request per panel. Queue one extra
// read for a burst of changes while the current read is outstanding.
export function subscribe(binding: Binding, resume: string | undefined, publish: (update: Update) => void) {
  const socket = createConnection({ path: binding.socket })
  const frames = new Frames()
  const scope = { worktree_id: binding.worktree }
  let serial = 0
  let pending: { id: string; kind: Expected } | undefined
  let first: Reading | undefined
  let subscription: string | undefined
  let negotiated = false
  let detailed = false
  let measurements = false
  let cancel = false
  let retired = false
  let dirty = false
  let resetting = false
  let resets = 0
  let deadline = setTimeout(() => fail('unavailable'), 4000)

  function stop() {
    if (retired) return
    retired = true
    clearTimeout(deadline)
    if (socket.destroyed || socket.connecting || !socket.writable) return socket.destroy()
    if (pending && cancel) {
      socket.write(frame({ jsonrpc: '2.0', method: 'monitor.cancel', params: { request_id: pending.id } }))
    }
    if (subscription) {
      socket.write(
        frame({
          jsonrpc: '2.0',
          id: String(++serial),
          method: 'monitor.unsubscribe',
          params: { ...scope, subscription_id: subscription },
        }),
      )
    }
    socket.end()
    const expiry = setTimeout(() => socket.destroy(), 250)
    socket.once('close', () => clearTimeout(expiry))
  }

  function fail(reason: Failure) {
    if (retired) return
    socket.destroy()
    stop()
    publish(reason)
  }

  function request(kind: Expected, after?: string) {
    check(!pending)
    const id = String(++serial)
    pending = { id, kind }
    const method = kind === 'subscribed' ? 'subscribe' : kind
    const params =
      kind === 'hello'
        ? offeredVersion
        : after
          ? { ...scope, after }
          : detailed
            ? { ...scope, details: true, ...(measurements && { measurements: true }) }
            : scope
    clearTimeout(deadline)
    deadline = setTimeout(() => fail('unavailable'), 4000)
    socket.write(frame({ jsonrpc: '2.0', id, method: 'monitor.' + method, params }))
  }

  function reset() {
    if (++resets > 3) return fail('unavailable')
    first = undefined
    subscription = undefined
    dirty = false
    publish('resync')
    resetting = !!pending
    if (!resetting) request('snapshot')
  }

  function receive(message: Record<string, unknown>) {
    if (retired) return
    if ('method' in message) {
      check(subscription)
      const method = notification(message, binding.worktree, subscription)
      if (method === 'monitor.resync') return reset()
      if (pending) dirty = true
      else request('snapshot')
      return
    }
    check(pending)
    const { id, kind } = pending
    const reply = response(message, id, kind, binding.worktree)
    pending = undefined
    clearTimeout(deadline)
    if (reply.kind === 'error') {
      if (reply.code === -32001) return fail('incompatible')
      if (reply.code === -32002) return fail('revoked')
      if (reply.code === -32003) {
        if (kind === 'hello') return fail('protocol')
        // A scoped RPC error doesn't retire an existing stream. Close
        // that connection before the frame requests a full snapshot.
        if (subscription) return fail('restart')
        return reset()
      }
      if (reply.code === -32004 && resetting) {
        resetting = false
        return request('snapshot')
      }
      if ([-32603, -32005, -32006].includes(reply.code)) return fail('unavailable')
      return fail('protocol')
    }
    if (reply.kind === 'snapshot' && reply.reading.insights) check(negotiated)
    if (reply.kind === 'snapshot' && (reply.reading.plan || reply.reading.omission)) check(detailed)
    if (reply.kind === 'snapshot' && reply.reading.plan?.measurements) check(measurements)
    // A resync invalidates even the read already in flight.
    if (resetting) {
      resetting = false
      return request('snapshot')
    }
    if (reply.kind === 'hello') {
      const { capabilities } = reply
      if (!capabilities.includes('snapshot') || !capabilities.includes('subscribe'))
        return fail('incompatible')
      negotiated = reply.minor >= 1 && capabilities.includes('insights')
      detailed = negotiated && capabilities.includes('plan_details')
      measurements = detailed && capabilities.includes('measurements')
      cancel = capabilities.includes('cancel')
      if (resume) request('subscribed', resume)
      else request('snapshot')
    } else if (reply.kind === 'subscribed') {
      subscription = reply.subscription
      if (first) {
        publish(first)
        first = undefined
        resets = 0
      } else {
        // Reconnected from the last applied cursor. Always refresh, even
        // when the peer has no changes to replay.
        request('snapshot')
      }
    } else if (!subscription) {
      first = reply.reading
      request('subscribed', first.cursor)
    } else if (dirty) {
      dirty = false
      request('snapshot')
    } else {
      resets = 0
      publish(reply.reading)
    }
  }

  socket.once('connect', () => {
    if (!retired) request('hello')
  })
  socket.on('error', () => fail('unavailable'))
  socket.once('close', () => fail(frames.incomplete ? 'protocol' : 'unavailable'))
  socket.on('data', (bytes) => {
    if (retired) return
    try {
      frames.push(bytes, receive)
    } catch {
      fail('protocol')
    }
  })
  return stop
}

function sameWindow(a: ReportWindow, b: ReportWindow) {
  return a.start === b.start && a.end === b.end && a.time_zone === b.time_zone
}

// One short-lived connection per report lookup, isolated from live snapshot
// subscriptions. At most one RPC is in flight on the connection at a time.
export function requestReport(
  binding: Binding,
  query: ReportQuery,
  signal: AbortSignal,
): Promise<ReportOutcome> {
  if (signal.aborted) return Promise.resolve({ kind: 'restart' })
  return new Promise((resolve) => {
    const socket = createConnection({ path: binding.socket })
    const frames = new Frames()
    const maxWeeks = query.mode === 'active' ? Math.max(1, Math.min(26, query.maxWeeks ?? 26)) : 1
    let serial = 0
    let pending: { id: string; kind: 'hello' | 'report'; window?: ReportWindow } | undefined
    let canCancel = false
    let settled = false
    let searched = 0
    let target: ReportWindow = { ...query.window }
    let firstReading: ReportReading | undefined
    let deadline = setTimeout(() => finish({ kind: 'unavailable' }), 4000)

    function cleanup() {
      clearTimeout(deadline)
      signal.removeEventListener('abort', onAbort)
    }

    function closeGracefully() {
      if (socket.destroyed || socket.connecting || !socket.writable) return socket.destroy()
      if (pending && canCancel) {
        socket.write(frame({ jsonrpc: '2.0', method: 'monitor.cancel', params: { request_id: pending.id } }))
      }
      socket.end()
      const expiry = setTimeout(() => socket.destroy(), 250)
      socket.once('close', () => clearTimeout(expiry))
    }

    function finish(outcome: ReportOutcome, abrupt = false) {
      if (settled) return
      settled = true
      cleanup()
      if (abrupt) socket.destroy()
      else closeGracefully()
      resolve(outcome)
    }

    function onAbort() {
      finish({ kind: 'restart' })
    }
    signal.addEventListener('abort', onAbort, { once: true })

    function sendHello() {
      check(!pending)
      const id = String(++serial)
      pending = { id, kind: 'hello' }
      clearTimeout(deadline)
      deadline = setTimeout(() => finish({ kind: 'unavailable' }, true), 4000)
      socket.write(frame({ jsonrpc: '2.0', id, method: 'monitor.hello', params: offeredVersion }))
    }

    function sendReport(range: ReportWindow) {
      check(!pending)
      const id = String(++serial)
      pending = { id, kind: 'report', window: range }
      clearTimeout(deadline)
      deadline = setTimeout(() => finish({ kind: 'unavailable' }, true), 4000)
      socket.write(
        frame({
          jsonrpc: '2.0',
          id,
          method: 'monitor.report',
          params: { worktree_id: binding.worktree, as_of: query.asOf, window: range },
        }),
      )
    }

    function receive(message: Record<string, unknown>) {
      if (settled) return
      check(!('method' in message) && pending)
      const current = pending
      const reply = response(message, current.id, current.kind, binding.worktree)
      pending = undefined
      clearTimeout(deadline)
      if (reply.kind === 'error') {
        if (reply.code === -32001) return finish({ kind: 'incompatible' }, true)
        if (reply.code === -32002) return finish({ kind: 'revoked' }, true)
        if (reply.code === -32003)
          return finish({ kind: current.kind === 'hello' ? 'protocol' : 'expired' }, true)
        if (reply.code === -32004) return finish({ kind: 'restart' }, true)
        if (reply.code === -32601) return finish({ kind: 'unsupported' }, true)
        if (reply.code === -32602) return finish({ kind: 'invalid' }, true)
        if ([-32603, -32005, -32006].includes(reply.code)) return finish({ kind: 'unavailable' }, true)
        return finish({ kind: 'protocol' }, true)
      }
      if (reply.kind === 'hello') {
        if (!reply.capabilities.includes('report')) return finish({ kind: 'unsupported' })
        canCancel = reply.capabilities.includes('cancel')
        return sendReport(target)
      }
      check(reply.kind === 'report' && current.window)
      const reading = reply.reading
      check(sameWindow(reading.window, current.window) && sameInstant(reading.asOf, query.asOf))
      if (query.mode === 'window') {
        return finish({ kind: 'report', reading })
      }
      searched++
      if (!firstReading) firstReading = reading
      const events = reading.metrics.get('events')
      const earlier = earlierHistoryState(reading.metrics.get('history.before_start'))
      const hasEvents = events?.value != null && events.value > 0
      if (hasEvents) {
        return finish({ kind: 'report', reading, search: { searched, found: true, earlier } })
      }
      if (earlier === 'none') {
        return finish({
          kind: 'report',
          reading: firstReading,
          search: { searched, found: false, earlier: 'none' },
        })
      }
      const previousStart = shiftDate(target.start, -7)
      if (searched >= maxWeeks) {
        return finish({
          kind: 'report',
          reading: firstReading,
          search: { searched, found: false, earlier, continueStart: previousStart },
        })
      }
      target = {
        start: previousStart,
        end: shiftDate(target.end, -7),
        time_zone: target.time_zone,
      }
      sendReport(target)
    }

    socket.once('connect', () => {
      if (!settled) sendHello()
    })
    socket.on('error', () => finish({ kind: 'unavailable' }, true))
    socket.once('close', () => finish({ kind: frames.incomplete ? 'protocol' : 'unavailable' }, true))
    socket.on('data', (bytes) => {
      if (settled) return
      try {
        frames.push(bytes, receive)
      } catch {
        finish({ kind: 'protocol' }, true)
      }
    })
  })
}

export function inspectPlan(
  binding: Binding,
  cursor: string,
  selection: string,
  plan: Plan,
  signal: AbortSignal,
): Promise<Inspection | null> {
  if (signal.aborted) return Promise.resolve(null)
  return new Promise((resolve) => {
    const socket = createConnection({ path: binding.socket })
    const frames = new Frames()
    const deadline = setTimeout(cancel, 8500)
    let sent = false
    function cancel() {
      finish(null)
    }
    function finish(result: Inspection | null) {
      clearTimeout(deadline)
      signal.removeEventListener('abort', cancel)
      socket.destroy()
      resolve(result)
    }
    signal.addEventListener('abort', cancel, { once: true })
    socket.once('error', cancel)
    socket.once('close', cancel)
    socket.once('connect', () =>
      socket.write(frame({ jsonrpc: '2.0', id: 'hello', method: 'monitor.hello', params: offeredVersion })),
    )
    socket.on('data', (chunk) => {
      try {
        frames.push(chunk, (message) => {
          if (!sent) {
            const hello = response(message, 'hello', 'hello', binding.worktree)
            check(
              hello.kind === 'hello' &&
                hello.minor >= 1 &&
                hello.capabilities.includes('inspect') &&
                hello.capabilities.includes('plan_details'),
            )
            sent = true
            socket.write(
              frame({
                jsonrpc: '2.0',
                id: 'lookup',
                method: 'monitor.inspect',
                params: { worktree_id: binding.worktree, after: cursor, selection },
              }),
            )
            return
          }
          fields(message, ['jsonrpc', 'id', 'result'])
          check(message.jsonrpc === '2.0' && message.id === 'lookup')
          const out = message.result
          fields(out, ['kind', 'worktree_id', 'cursor', 'selection', 'view'])
          check(
            out.kind === 'inspection' &&
              out.worktree_id === binding.worktree &&
              out.cursor === cursor &&
              out.selection === selection,
          )
          finish(inspectResult(out.view, selection, plan, parseInstant))
        })
      } catch {
        cancel()
      }
    })
  })
}
