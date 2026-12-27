import { check, fields } from './wire.ts'

// Version 1.1 is opt-in. Validate before translating any labels for the panel.
const enums = {
  lifecycle: ['active', 'paused', 'archived', 'completed'],
  action: ['batch', 'serial', 'working', 'resolve', 'paused', 'resume', 'review', 'close', 'waiting', 'complete', 'archived'],
  blocker: ['conflict', 'prerequisite', 'capacity', 'blocked', 'unknown'],
  review: ['ready', 'waiting', 'unknown'],
  sourceCheck: ['unknown', 'current', 'stale'],
  savedNext: ['resume', 'verify', 'resolve', 'review'],
  owner: ['planner', 'executor', 'tester', 'advisor', 'auditor'],
  gate: ['disabled', 'not_applicable', 'unavailable', 'stale', 'failed', 'passed'],
  scope: ['changed_lines', 'project_lines'],
  joint: ['absent', 'waiting', 'failed', 'passed', 'unavailable'],
  verification: ['pending', 'passed', 'failed', 'unavailable'],
  returned: ['received', 'pending', 'unavailable'],
  audit: ['pending', 'passed', 'failed', 'unavailable'],
} as const
const labels = {
  phase: ['plan', 'execute', 'test', 'audit', 'advise', 'unclassified'],
  role: ['plan', 'execute', 'check', 'advise', 'planner', 'executor', 'tester', 'advisor', 'auditor', 'unclassified'],
  session: ['unclassified', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13', '14', '15', '16'],
} as const
const eventKinds = ['plan.created', 'plan.replanned', 'plan.restored', 'plan.archived', 'plan.completed', 'task.implemented', 'task.taken', 'task.paused', 'task.resumed', 'task.reopened', 'task.blocked', 'audit.pending', 'audit.pass', 'audit.fail'] as const
const refs = ['plan', 'outcome', 'task', 'related', 'savedTask', 'affected', 'proof'] as const
const hashes = ['commit', 'branch'] as const
const counts = ['revision', 'version', 'checkpoint', 'handoff', 'hiddenSessions'] as const
const amounts = ['measured', 'estimated', 'document', 'requests', 'retries', 'attempts', 'successes', 'samples', 'omitted'] as const

export type Dimension = keyof typeof labels
export type Series = {
  dimension: Dimension
  label: string
  partial?: boolean
  estimatePartial?: boolean
} & Partial<Record<typeof amounts[number], number>>

export type Details = {
  [K in keyof typeof enums]?: typeof enums[K][number]
} & Partial<Record<typeof refs[number] | typeof hashes[number], string>>
  & Partial<Record<typeof counts[number], number>> & {
    deadline?: string
    series?: Series[]
    events?: { kind: typeof eventKinds[number]; at: string; task?: string }[]
  }

function ref(x: unknown) {
  return typeof x === 'string' && /^[A-Z][A-Z0-9]{0,23}-[A-Z0-9]{1,24}$/.test(x)
}
function instant(x: unknown) {
  return typeof x === 'string' && /^\d{4}-\d\d-\d\dT\d{2}:\d{2}:\d\d(\.\d{1,9})?Z$/.test(x) &&
    new Date(x).toISOString().slice(0, 19) === x.slice(0, 19)
}
function quantity(x: unknown): x is number {
  return typeof x === 'number' && Number.isSafeInteger(x) && x >= 0
}
function choice(values: readonly string[], value: unknown) {
  return typeof value === 'string' && values.includes(value)
}

export function details(x: unknown): Details {
  fields(x, [], [...Object.keys(enums), ...refs, ...hashes, ...counts, 'deadline', 'events', 'series'])
  for (const [name, values] of Object.entries(enums)) {
    if (name in x) check(choice(values, x[name]))
  }
  for (const k of counts) if (k in x) check(quantity(x[k]))
  for (const k of refs) if (k in x) check(ref(x[k]))
  for (const k of hashes) if (k in x) check(typeof x[k] === 'string' && /^[0-9a-f]{12}$/.test(x[k]))
  if ('deadline' in x) check(instant(x.deadline))
  if (x.action === 'resume') check(x.savedTask && x.task === x.savedTask && x.sourceCheck === 'current' && Number(x.handoff) > 0)
  if ('events' in x) {
    check(Array.isArray(x.events) && x.events.length <= 5)
    for (const e of x.events) {
      fields(e, ['kind', 'at'], ['task'])
      check(choice(eventKinds, e.kind) && instant(e.at) && (!('task' in e) || ref(e.task)))
    }
  }
  if ('series' in x) {
    check(Array.isArray(x.series) && x.series.length <= 33)
    const seen = new Set<string>()
    for (const row of x.series) {
      fields(row, ['dimension', 'label'], [...amounts, 'partial', 'estimatePartial'])
      check(choice(Object.keys(labels), row.dimension))
      check(choice(labels[row.dimension as Dimension], row.label))
      const pair = row.dimension + '.' + row.label
      check(!seen.has(pair))
      seen.add(pair)
      for (const k of amounts) if (k in row) check(quantity(row[k]))
      for (const k of ['partial', 'estimatePartial']) if (k in row) check(typeof row[k] === 'boolean')
      if ('retries' in row && 'requests' in row) check(Number(row.retries) <= Number(row.requests))
      if (['successes', 'samples', 'attempts', 'omitted'].some(k => k in row)) {
        check(row.dimension === 'role' && row.label !== 'unclassified')
        if ('attempts' in row) check(Number(row.samples ?? 0) + Number(row.omitted ?? 0) <= Number(row.attempts))
      }
      if ('successes' in row || 'samples' in row) {
        check(row.dimension === 'role' && quantity(row.successes) && quantity(row.samples) && row.samples > 0 && row.successes <= row.samples &&
          row.label !== 'unclassified' && (row.attempts == null || Number(row.attempts) >= row.samples))
      }
    }
  }
  return x as Details
}
