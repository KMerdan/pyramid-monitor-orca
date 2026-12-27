import type { OrcaWorkerApi } from 'orca/worker'
import type { PanelReply } from './view.ts'

export default function activate(api: OrcaWorkerApi) {
  api.panels.handle('readPanel', async (input, { signal }): Promise<PanelReply> => {
    // Never accept paths, task commands or panel-supplied project data.
    if (input !== null) return { kind: 'error' }
    try {
      const context = await api.host.call('workspace.readContext', undefined, { signal })
      if (!context?.workspaceId) return { kind: 'workspace' }
      // O02 will bind the focused worktree to a scoped Monitor subscription.
      return { kind: 'unavailable' }
    } catch (error) {
      const code = (error as { code?: string } | null)?.code
      return { kind: code === 'capability_denied' || code === 'not_permitted' ? 'denied' : 'error' }
    }
  })
}
