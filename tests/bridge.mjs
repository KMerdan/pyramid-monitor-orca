import activate, { deactivate } from '../dist/plugin/src/worker.ts'
import assert from 'node:assert/strict'

// Stand-in for Orca's two read methods, each caller's own cancellation
// signal and the exact worker lifecycle. All handlers come from dist.
export function bridge(readContext, list = () => ({ workspaces: [], truncated: false })) {
  const handlers = new Map()
  const calls = []
  const listeners = new Set()
  function start() {
    activate({
      events: { on(name, callback) {
        assert.equal(name, 'workspace.changed')
        listeners.add(callback)
        return { dispose() { listeners.delete(callback) } }
      } },
      panels: { handle(name, fn) {
        assert.ok(['readPanel', 'followPanel', 'readReport', 'inspectPlan'].includes(name))
        assert.ok(!handlers.has(name))
        handlers.set(name, fn)
        return { dispose() { handlers.delete(name) } }
      } },
      host: { async call(method, input, { signal }) {
        calls.push(method)
        assert.equal(input, undefined)
        assert.ok(signal instanceof AbortSignal)
        if (method === 'workspace.readContext') return readContext()
        assert.equal(method, 'workspace.list')
        return list()
      } },
    })
  }
  start()
  return {
    calls, start, listeners, handlers, deactivate,
    change(context) { for (const listener of listeners) listener({ context }) },
    async request(name, input, id = 'left', signal = new AbortController().signal) {
      const panel = { id, contributionId: 'plan', surface: 'panel' }
      const reply = await handlers.get(name)(input, { panel, signal })
      // Check the reply before any browser or test transport can drop fields.
      assert.deepEqual(reply, JSON.parse(JSON.stringify(reply)), 'Panel replies must contain only JSON values')
      return reply
    },
  }
}
