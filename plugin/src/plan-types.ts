export type Task = { id: string; title: string }
export type PlanItem = Task & {
  owner?: string
  proof?: string
  health?: 'blocked' | 'at-risk'
  kind: string
  executable: boolean
  verification: string
  execution: string
  requires: string[]
  criteria: number
  evidence: number
}
export type Persona = 'plan' | 'execute' | 'check' | 'advise'
export type Activity = { type: string; at: string; node: string | null }
export type Monitor = {
  items: PlanItem[]
  progress: {
    implemented: number
    executable: number
    verified: number
    primary: number
    gates: number
    passed_gates: number
  }
  qa: {
    requirements: number
    traced: number
    missingLinks: { id: string; work: boolean; gate: boolean }[]
    firstPass: number
    judged: number
    pending: number
    passes: number
    failures: number
    reopens: number
    coverageGaps: string[]
  }
  roles: Record<Persona, { nodes: number; tasks: string[] }>
  activity: Activity[]
  workTime: { count: number; medianMs: number | null }
  audits: Activity[]
}
export type Inspection = {
  definition?: Detail
  step?: string
  conflicts?: Snapshot['conflicts']
  links?: { id: string; values: string[] }[]
}
export type Detail = {
  pending?: boolean
  id: string
  scopes: string[]
  criteria: string[]
  evidence: { title: string; action: string; audited: number }[]
}
export type Handoff = {
  node: string
  owner: string
  detail?: { title: string; mode: string; deadline: string | null; step: string }
}
export type Coverage = {
  scope: 'changed' | 'project'
  minimum: number
  status: 'pending' | 'passed' | 'failed' | 'stale' | 'not_applicable'
  reason: string
  covered: number | null
  total: number | null
  tests: 'unknown' | 'passed' | 'failed'
  testsPassed?: number
  testsTotal?: number
  uncovered: string[]
}
export type TestCounts = { passed: number; failed: number; skipped: number }
export type ReportRun = {
  id: string
  attempt: number
  at: string
  task?: string
  tests?: TestCounts & { format: 'junit' | 'vitest' }
  coverage?: {
    files: number
    scope: 'project' | 'changed'
    base?: string
    covered: number
    total: number
    uncovered?: string[]
  }
}
export type Measurements = {
  runs?: ReportRun[]
  history?: (TestCounts & { task: string; round: number })[]
  partial?: boolean
  issue?: 'invalid' | 'stale' | 'size'
}
export type Snapshot = {
  measurements?: Measurements
  usageNote: string
  kind: 'plan'
  planId: string
  commit?: string
  project: string
  title: string
  branch: string
  revision: number
  graph: number
  lifecycle: string
  checked: number
  live: boolean
  outcome: string | null
  gate: string | null
  suggested: Task[]
  otherGroups: Task[][]
  serial: (Task & { reasons: string[] })[]
  conflicts: { tasks: string[]; reasons: string[] }[]
  blocked: number
  locked?: (Task & { requires: string[] })[]
  paused: Handoff[]
  slots: number
  monitor: Monitor
  definitions: Detail[]
  events: Activity[]
  omitted: number
  moreProofs?: number
  evidenceNote: string
  coverageNote: string
  usage?: string
  attempts?: number
  coverage?: Coverage
}
