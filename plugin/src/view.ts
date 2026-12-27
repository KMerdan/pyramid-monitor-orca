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
export type View = {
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
