// Panel-facing presentation model. The source owns verdicts, ratios and attribution.
export type Page = 'monitor' | 'quality' | 'performance'
type DisplayRow = { label: string; value: string; percent?: number }
type View = {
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
