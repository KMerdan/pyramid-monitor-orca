import { assert, hostError, mockHost, mountWorker, test } from 'orca/testing'
import * as main from '../dist/src/worker.ts'

test('the packaged worker reports missing service without leaking host context', async () => {
  const host = mockHost({ capabilities: ['workspace:read'] })
  const worker = await mountWorker(main, { host })
  host.respond('workspace.readContext', null)
  assert.deepEqual(await worker.request('readPanel', null), { kind: 'workspace' })
  host.respond('workspace.readContext', {
    workspaceId: 'private-id',
    displayName: 'private-name',
    branch: 'private-branch',
    terminals: [{ id: 'private-terminal' }],
  })
  assert.deepEqual(await worker.request('readPanel', null), { kind: 'unavailable' })
  assert.deepEqual(host.calls.map(entry => entry.method), ['workspace.readContext', 'workspace.readContext'])
  assert.deepEqual(worker.logs, [])
  await worker.deactivate()
})

test('permission errors return a static recovery state', async () => {
  const host = mockHost({ results: {
    'workspace.readContext': () => { throw hostError('capability_denied', 'private-error') },
  } })
  const worker = await mountWorker(main, { host })
  assert.deepEqual(await worker.request('readPanel', null), { kind: 'denied' })
  assert.deepEqual(worker.logs, [])
  await worker.deactivate()
})
