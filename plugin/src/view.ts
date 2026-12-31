import type { Snapshot as PlanSnapshot, Inspection } from './plan-types.ts'
// Panel-facing presentation model. The source owns verdicts, ratios and attribution.
type ReadingFreshness = 'current' | 'stale' | 'unknown'
type LanguageSelection = { language: 'ja' | 'en' }
export type Page = 'monitor' | 'quality' | 'performance' | 'report'
export type DisplayRow = { label: string; value: string; percent?: number }
export type Disclosure = { key: string; title: string; hint: string; lines: [string, string][] }
export type Quality = {
  gate: string
  percent: string
  bp?: number
  target?: number
  lines: string
  threshold: string
  knownTests?: [string, string][]
  knownSteps?: [string, string][]
  tests: [string, string][]
  steps: [string, string][]
}
export type Bar = {
  key: string
  persona?: 'plan' | 'execute' | 'check' | 'advise'
  title: string
  measured?: number
  estimate?: number
  partial?: boolean
  measuredPartial?: boolean
  estimatePartial?: boolean
  requests?: number
  document?: number
  retries?: number
  success?: string
  attempts?: number
  omitted?: number
}
type Group = { bars: Bar[]; unknown?: Bar; lead?: string }
export type Performance = {
  phase: Group
  role: Group
  session: Group
  provider: Group
  model: Group
  split?: { total: number; linked: number; rest: number }
  hidden?: number
  estimated?: string
  measured?: string
}
export type View = {
  performance?: Performance
  quality?: Quality
  disclosures?: Disclosure[]
  workflow?: { current: string; summary: string }
  marker?: string
  caption: string
  headline: string
  note: string
  emphasis: 'normal' | 'attention'
  section: string
  rows: DisplayRow[]
}
export type Snapshot = {
  plan?: PlanSnapshot
  omission?: string
  kind: 'snapshot'
  project: string
  branch: string
  freshnessState?: ReadingFreshness
  freshness?: string
  observed: string
  pages: Record<'monitor' | 'quality' | 'performance', View>
}
export type ReportRequest = {
  language?: LanguageSelection['language']
  mode: 'window' | 'active'
  timeZone: string
  start?: string
  end?: string
  asOf?: string
}
export type ReportSection = {
  title: string
  rows: [string, string][]
}
export type EarlierHistory = 'confirmed' | 'none' | 'unknown'
export type WeeklyReport = {
  start: string
  end: string
  timeZone: string
  startUtc: string
  endUtc: string
  asOf: string
  freshness: 'current' | 'stale' | 'unknown'
  empty: boolean
  incomplete: boolean
  cutShort: boolean
  startsLate: boolean
  earlierHistory: EarlierHistory
  continueActiveStart?: string
  searchNotice?: string
  caption: string
  headline: string
  note: string
  emphasis: 'normal' | 'attention'
  activity: ReportSection[]
  status: {
    observed: string
    freshness: string
    revision: string
    gitHead: string | null
    rows: [string, string][]
  }
  disclosures: Disclosure[]
  markdown: string
}
export type PanelReply =
  | Snapshot
  | {
      kind:
        | 'workspace'
        | 'unavailable'
        | 'denied'
        | 'error'
        | 'remote'
        | 'unregistered'
        | 'incompatible'
        | 'revoked'
        | 'protocol'
        | 'restart'
        | 'resync'
        | 'steady'
    }
export type ReportReply =
  | { kind: 'report'; report: WeeklyReport }
  | {
      kind:
        | 'workspace'
        | 'unavailable'
        | 'denied'
        | 'error'
        | 'remote'
        | 'unregistered'
        | 'incompatible'
        | 'unsupported'
        | 'revoked'
        | 'protocol'
        | 'expired'
        | 'invalid'
        | 'restart'
    }

declare module 'orca' {
  interface PluginRequests {
    readPanel: { input: null | LanguageSelection; output: PanelReply }
    followPanel: { input: null | LanguageSelection; output: PanelReply }
    inspectPlan: { input: { selection: string; graph: number }; output: Inspection | null }
    readReport: { input: ReportRequest; output: ReportReply }
  }
}
