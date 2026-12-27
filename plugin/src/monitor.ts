import { createConnection } from 'node:net'
import { notification, offeredVersion, response, type Reading } from './protocol.ts'
import type { Binding } from './registration.ts'
import { check, frame, Frames } from './wire.ts'

type Failure = 'restart' | 'revoked' | 'incompatible' | 'protocol' | 'unavailable'
export type Update = Reading | Failure | 'resync'
type Expected = 'hello' | 'snapshot' | 'subscribed'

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
      socket.write(frame({
        jsonrpc: '2.0', id: String(++serial), method: 'monitor.unsubscribe',
        params: { ...scope, subscription_id: subscription },
      }))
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
    const params = kind === 'hello' ? offeredVersion : after ? { ...scope, after } : scope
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
    // A resync invalidates even the read already in flight.
    if (resetting) {
      resetting = false
      return request('snapshot')
    }
    if (reply.kind === 'hello') {
      const { capabilities } = reply
      if (!capabilities.includes('snapshot') || !capabilities.includes('subscribe')) return fail('incompatible')
      negotiated = reply.minor >= 1 && capabilities.includes('insights')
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

  socket.once('connect', () => { if (!retired) request('hello') })
  socket.on('error', () => fail('unavailable'))
  socket.once('close', () => fail(frames.incomplete ? 'protocol' : 'unavailable'))
  socket.on('data', bytes => {
    if (retired) return
    try {
      frames.push(bytes, receive)
    } catch {
      fail('protocol')
    }
  })
  return stop
}
