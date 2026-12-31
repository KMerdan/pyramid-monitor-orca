import { assert, hostError, mockHost, mountWorker, test } from 'orca/testing'
import * as main from '../dist/plugin/src/worker.ts'

const caller = { panel: 'plan' }

test('only the current local worktree can reach registration lookup', async () => {
  const host = mockHost({ capabilities: ['workspace:read'] })
  const worker = await mountWorker(main, { host, events: ['workspace.changed'] })
  host.respond('workspace.readContext', null)
  assert.deepEqual(await worker.request('readPanel', null, caller), { kind: 'workspace' })
  const context = {
    workspaceId: 'private-id',
    displayName: 'private-name',
    branch: 'private-branch',
    terminals: [{ id: 'private-terminal' }],
  }
  host.respond('workspace.readContext', context)
  host.respond('workspace.list', { truncated: false, workspaces: [
    { id: context.workspaceId, name: 'private', branch: context.branch, hostId: 'ssh:private', kind: 'worktree', path: '/private-location' },
  ] })
  await worker.emit('workspace.changed', { context })
  const seen = await worker.request('readPanel', null, caller)
  assert.deepEqual(seen, { kind: 'remote' })
  assert.deepEqual(host.calls.map(e => e.method), ['workspace.readContext', 'workspace.readContext', 'workspace.readContext', 'workspace.list'])
  assert.deepEqual(worker.logs, [])
  assert.deepEqual(worker.posts, [])
  assert.deepEqual(worker.refusals, [])
  await worker.deactivate()
})

test('permission errors return a static recovery state', async () => {
  const host = mockHost({ results: {
    'workspace.readContext': () => { throw hostError('capability_denied', 'private-error') },
  } })
  const worker = await mountWorker(main, { host, events: ['workspace.changed'] })
  assert.deepEqual(await worker.request('readPanel', null, caller), { kind: 'denied' })
  assert.deepEqual(worker.logs, [])
  await worker.deactivate()
})

test('an evicted worker has no cached state, permissions or panel data to restore', async () => {
  const host = mockHost({ capabilities: ['workspace:read'] })
  const worker = await mountWorker(main, { host, events: ['workspace.changed'] })
  assert.deepEqual(await worker.request('followPanel', null, caller), { kind: 'restart' })
  assert.deepEqual(await worker.request('readPanel', null, { panel: 'other' }), { kind: 'error' })
  assert.deepEqual(await worker.request('readReport', { mode: 'window', timeZone: 'Local' }, caller), { kind: 'invalid' })
  assert.deepEqual(await worker.request('readReport', { mode: 'window', timeZone: 'UTC', extra: true } as never, caller), { kind: 'invalid' })
  assert.deepEqual(await worker.request('readReport', { mode: 'window', timeZone: 'UTC' }, { panel: 'other' }), { kind: 'error' })
  assert.deepEqual(host.calls.map(e => e.method), ['workspace.readContext'])
  assert.deepEqual(host.data(), { storage: {}, settings: {}, secrets: {} })
  await worker.deactivate()
})
