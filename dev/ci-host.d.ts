// Minimal, hand-written surface for building without the desktop app.
// npm run test:orca instead checks the artifact with Orca's generated types.
declare module 'orca' {
  interface PluginRequests {}
}
declare module 'orca/worker' {
  export interface OrcaWorkerApi {
    host: {
      call(method: 'workspace.readContext', input: undefined, options: { signal: AbortSignal }):
        Promise<{ workspaceId?: string } | null>
    }
    panels: {
      handle(
        name: 'readPanel',
        handler: (input: null, context: { signal: AbortSignal }) =>
          Promise<import('orca').PluginRequests['readPanel']['output']>
      ): void
    }
  }
}
declare const orca: {
  on(event: 'workspace.changed', callback: (event: {
    context: null | { workspaceId?: string; branch: string }
  }) => void): void
  plugin: {
    request(method: 'readPanel', input: null, options: { signal: AbortSignal; timeoutMs: number }):
      Promise<import('orca').PluginRequests['readPanel']['output']>
  }
}
