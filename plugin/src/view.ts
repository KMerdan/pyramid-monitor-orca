// Panel-facing presentation model. The source owns verdicts, ratios and attribution.
export type Page = 'monitor' | 'quality' | 'performance'
export type DisplayRow = { label: string; value: string; percent?: number }
export type Disclosure = { key: string; title: string; hint: string; lines: [string, string][] }
export type Quality = {
  gate: string
  percent: string
  bp?: number
  target?: number
  lines: string
  threshold: string
  tests: [string,string][]
  steps: [string,string][]
}
export type Bar = {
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
  estimated: string
  measured: string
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
  kind: 'snapshot'
  project: string
  branch: string
  freshness?: string
  observed: string
  pages: Record<Page, View>
}
export type PanelReply = Snapshot | {
  kind: 'workspace' | 'unavailable' | 'denied' | 'error' | 'remote' | 'unregistered' |
    'incompatible' | 'revoked' | 'protocol' | 'restart' | 'resync' | 'steady'
}

declare module 'orca' {
  interface PluginRequests {
    readPanel: { input: null; output: PanelReply }
    followPanel: { input: null; output: PanelReply }
  }
}
