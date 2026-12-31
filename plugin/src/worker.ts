import type { OrcaWorkerApi, PanelRequestContext } from 'orca/worker'
import { requestReport, inspectPlan, subscribe, type Update } from './monitor.ts'
import { present } from './presentation.ts'
import { parseInstant, type Reading } from './protocol.ts'
import { matchingBranch, focus, resolveBinding, sameBinding, type Binding } from './registration.ts'
import {
  currentWeek,
  defaultWeek,
  formatInstant,
  presentReport,
  shiftDate,
  validDate,
  validTimeZone,
  windowBounds,
} from './report.ts'
import type { PanelReply, ReportReply } from './view.ts'
import { fields, object } from './wire.ts'
import { withLocale, type Language } from './i18n.ts'

const restart = { kind: 'restart' } as const

// Orca accepts JSON values. Optional display fields can be undefined in
// TypeScript, so omit them at the worker boundary, after projecting the
// reading. Never send the raw Monitor response to the panel.
function panelJSON<T extends PanelReply | ReportReply>(reply: T): T {
  return JSON.parse(JSON.stringify(reply))
}

// The requesting frame holds a cancellable long poll. A bounded lease covers
// the short gap between replies and the next request (including retry delays).
class Watch {
  controller = new AbortController()
  binding?: Binding
  cursor?: string
  reading?: Reading
  inspection?: AbortController
  queued?: Update
  stream?: () => void
  lease?: ReturnType<typeof setTimeout>
  busy = false
  wake?: () => void

  offer = (update: Update) => {
    if (this.controller.signal.aborted) return
    this.inspection?.abort()
    this.reading = undefined
    if (update === 'resync') this.cursor = undefined
    else if (typeof update === 'string') this.stream = undefined
    this.queued = update
    this.wake?.()
  }

  async wait() {
    if (this.queued !== undefined || this.controller.signal.aborted) return
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, 10000)
      this.wake = () => {
        clearTimeout(timer)
        resolve()
      }
    })
    this.wake = undefined
  }

  close() {
    clearTimeout(this.lease)
    this.inspection?.abort()
    this.controller.abort()
    this.stream?.()
    this.wake?.()
  }
}

let dispose: (() => void) | undefined
export function deactivate() {
  dispose?.()
  dispose = undefined
}

export default function activate(api: OrcaWorkerApi) {
  const watches = new Map<string, Watch>()
  const reports = new Map<string, AbortController>()
  function retire(panel: string, watch: Watch) {
    if (watches.get(panel) !== watch) return
    watches.delete(panel)
    watch.close()
  }
  function cancelReport(panel: string, controller?: AbortController) {
    const active = reports.get(panel)
    if (!active || (controller && active !== controller)) return
    reports.delete(panel)
    active.abort()
  }

  let currentFocus: string | undefined
  async function next(watch: Watch, language: Language): Promise<PanelReply> {
    const { signal } = watch.controller
    if (!watch.stream && watch.queued === undefined) {
      const binding = await resolveBinding(api, signal, currentFocus)
      if (signal.aborted) return restart
      if (typeof binding === 'string') return { kind: binding }
      if (currentFocus !== undefined && currentFocus !== binding.focus) return restart
      if (watch.binding && !sameBinding(binding, watch.binding)) return restart
      watch.binding = binding
      watch.stream = subscribe(binding, watch.cursor, watch.offer)
    }
    await watch.wait()
    if (signal.aborted) return restart
    // Check again before delivery and at every heartbeat, including a
    // replaced checkout or a route revoked while the socket was quiet.
    if (typeof watch.queued !== 'string') {
      const current = await resolveBinding(api, signal, currentFocus)
      if (signal.aborted) return restart
      if (typeof current === 'string') {
        watch.stream?.()
        watch.stream = undefined
        watch.queued = undefined
        return { kind: current }
      }
      if (!watch.binding || !sameBinding(current, watch.binding)) return restart
    }
    const update = watch.queued
    watch.queued = undefined
    if (update === undefined) return { kind: 'steady' }
    if (typeof update === 'string') return { kind: update }
    watch.cursor = update.cursor
    watch.reading = update
    const branch = matchingBranch(watch.binding, update.insights?.branch)
    return panelJSON(withLocale(language, () => present(update, branch)))
  }

  async function handle(
    fresh: boolean,
    input: unknown,
    { panel, signal }: PanelRequestContext,
  ): Promise<PanelReply> {
    // A null request from an older frame uses the default. Never forward
    // the panel language to Monitor or retain it in a shared subscription.
    const language = input === null ? 'ja'
      : object(input) && Object.keys(input).length === 1 && Object.hasOwn(input, 'language') ? input.language : undefined
    if ((language !== 'ja' && language !== 'en') || panel.surface !== 'panel' || panel.contributionId !== 'plan' || !panel.id) {
      return { kind: 'error' }
    }
    if (signal.aborted) return restart
    const prior = watches.get(panel.id)
    if (fresh && prior) retire(panel.id, prior)
    if (!fresh && !prior) return restart
    const watch = fresh ? new Watch() : prior!
    if (watch.busy) return { kind: 'error' }
    watches.set(panel.id, watch)
    const cancel = () => retire(panel.id, watch)
    signal.addEventListener('abort', cancel, { once: true })
    clearTimeout(watch.lease)
    watch.busy = true
    let reply: PanelReply = { kind: 'error' }
    try {
      reply = await next(watch, language)
      return watch.controller.signal.aborted ? restart : reply
    } catch {
      return { kind: 'error' }
    } finally {
      watch.busy = false
      signal.removeEventListener('abort', cancel)
      if (!watch.controller.signal.aborted) {
        if (['snapshot', 'steady', 'unavailable', 'resync'].includes(reply.kind)) {
          watch.lease = setTimeout(cancel, 6000)
        } else cancel()
      }
    }
  }

  async function inspect(input: unknown, { panel, signal }: PanelRequestContext) {
    const watch = watches.get(panel.id)
    const initial = watch?.reading
    if (
      panel.surface !== 'panel' ||
      panel.contributionId !== 'plan' ||
      !watch?.binding ||
      !initial?.plan ||
      signal.aborted
    )
      return null
    const operation = new AbortController()
    const abort = () => operation.abort()
    try {
      fields(input, ['selection', 'graph'])
      const target = input.selection
      if (typeof target !== 'string' || input.graph !== initial.insights?.version) return null
      if (
        target !== 'locked' &&
        target !== 'frontier' &&
        !initial.plan.nodes.some(
          (n) => target === 'node:' + n.id || (n.pause && target === 'handoff:' + n.id),
        )
      )
        return null
      watch.inspection?.abort()
      watch.inspection = operation
      signal.addEventListener('abort', abort, { once: true })
      const current = await resolveBinding(api, operation.signal, currentFocus)
      if (typeof current === 'string' || !sameBinding(current, watch.binding) || watch.reading !== initial)
        return null
      const result = await inspectPlan(current, initial.cursor, target, initial.plan, operation.signal)
      if (operation.signal.aborted || !result) return null
      const latest = await resolveBinding(api, operation.signal, currentFocus)
      if (
        operation.signal.aborted ||
        typeof latest === 'string' ||
        !sameBinding(current, latest) ||
        watch.reading !== initial ||
        watches.get(panel.id) !== watch
      )
        return null
      return result
    } catch {
      return null
    } finally {
      signal.removeEventListener('abort', abort)
      if (watch.inspection === operation) watch.inspection = undefined
    }
  }

  function parseReportInput(input: unknown) {
    try {
      fields(input, ['mode', 'timeZone'], ['start', 'end', 'asOf', 'language'])
    } catch {
      return
    }
    const { mode, timeZone, start, end, asOf, language = 'ja' } = input
    if (language !== 'ja' && language !== 'en') return
    if ((mode !== 'window' && mode !== 'active') || !validTimeZone(timeZone)) return
    if (start === undefined && end !== undefined) return
    let cutoff: string
    if (asOf === undefined) {
      cutoff = formatInstant(new Date().toISOString())
    } else {
      if (typeof asOf !== 'string' || !parseInstant(asOf)) return
      cutoff = formatInstant(asOf)
    }
    let range
    if (start === undefined) {
      range = mode === 'active' ? currentWeek(cutoff, timeZone) : defaultWeek(cutoff, timeZone)
    } else {
      if (!validDate(start)) return
      const finish = end === undefined ? shiftDate(start, 7) : end
      if (!validDate(finish)) return
      range = { start, end: finish, time_zone: timeZone }
    }
    if (!windowBounds(range)) return
    return { language, mode, asOf: cutoff, window: range } as const
  }

  async function handleReport(input: unknown, { panel, signal }: PanelRequestContext): Promise<ReportReply> {
    if (panel.surface !== 'panel' || panel.contributionId !== 'plan' || !panel.id) {
      return { kind: 'error' }
    }
    const observed = watches.get(panel.id)
    const parsed = parseReportInput(input)
    if (!parsed) return { kind: 'invalid' }
    const { language, ...query } = parsed
    if (signal.aborted) return restart
    cancelReport(panel.id)
    const controller = new AbortController()
    reports.set(panel.id, controller)
    const abort = () => cancelReport(panel.id, controller)
    signal.addEventListener('abort', abort, { once: true })
    try {
      const binding = await resolveBinding(api, controller.signal, currentFocus)
      if (controller.signal.aborted) return restart
      if (typeof binding === 'string') return { kind: binding }
      if (currentFocus !== undefined && currentFocus !== binding.focus) return restart
      if (observed?.binding && !sameBinding(observed.binding, binding)) return restart
      const outcome = await requestReport(binding, query, controller.signal)
      if (controller.signal.aborted) return restart
      if (outcome.kind !== 'report') return outcome
      // Re-verify scope binding before returning a historical report.
      const current = await resolveBinding(api, controller.signal, currentFocus)
      if (controller.signal.aborted) return restart
      if (typeof current === 'string') return { kind: current }
      if (!sameBinding(current, binding) || observed !== watches.get(panel.id)) return restart
      try {
        return panelJSON({ kind: 'report', report: withLocale(language, () => presentReport(outcome.reading, outcome.search)) })
      } catch {
        return { kind: 'protocol' }
      }
    } catch {
      return { kind: 'error' }
    } finally {
      signal.removeEventListener('abort', abort)
      if (reports.get(panel.id) === controller) reports.delete(panel.id)
    }
  }

  const listeners = [
    api.events.on('workspace.changed', ({ context }) => {
      const changed = focus(context)
      if (changed === currentFocus) return
      currentFocus = changed
      for (const [id, watch] of watches) {
        if (watch.binding?.focus !== changed) retire(id, watch)
      }
      for (const id of [...reports.keys()]) cancelReport(id)
    }),
    api.panels.handle('readPanel', (input, ctx) => handle(true, input, ctx)),
    api.panels.handle('followPanel', (input, ctx) => handle(false, input, ctx)),
    api.panels.handle('inspectPlan', inspect),
    api.panels.handle('readReport', (input, ctx) => handleReport(input, ctx)),
  ]
  dispose = () => {
    for (const watch of watches.values()) watch.close()
    watches.clear()
    for (const controller of reports.values()) controller.abort()
    reports.clear()
    for (const listener of listeners) listener.dispose()
  }
}
