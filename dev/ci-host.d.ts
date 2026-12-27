// Minimal, hand-written surface for building without the desktop app.
// npm run test:orca instead checks the artifact with Orca's generated types.
declare module 'orca' {
  interface PluginRequests {}
}
type FocusContext = { workspaceId?: string; branch: string } | null
type Listener = { dispose(): void }
type Requests = import('orca').PluginRequests
type HandlerName = keyof Requests
declare module 'orca/worker' {
  export interface PanelRequestContext {
    signal: AbortSignal
    panel: { id: string; surface: 'panel' | 'editor'; contributionId: string }
  }
  export interface OrcaWorkerApi {
    host: {
      call(method: 'workspace.readContext', input: undefined, options: { signal: AbortSignal }): Promise<FocusContext>
      call(method: 'workspace.list', input: undefined, options: { signal: AbortSignal }): Promise<{
        truncated: boolean
        workspaces: { id: string; kind: 'worktree' | 'folder'; path: string; hostId: string | null; branch: string | null }[]
      }>
    }
    events: {
      on(event: 'workspace.changed', callback: (event: { context: FocusContext }) => void): Listener
    }
    panels: {
      handle<K extends HandlerName>(
        name: K,
        handler: (input: Requests[K]['input'], context: PanelRequestContext) =>
          Promise<Requests[K]['output']>
      ): Listener
    }
  }
}
declare const orca: {
  on(event: 'workspace.changed', callback: (event: { context: FocusContext }) => void): Listener
  plugin: {
    request<K extends HandlerName>(method: K, input: Requests[K]['input'], options: { signal: AbortSignal; timeoutMs: number }):
      Promise<Requests[K]['output']>
  }
}
