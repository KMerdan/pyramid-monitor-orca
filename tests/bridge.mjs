import activate from '../dist/src/worker.ts'
import assert from 'node:assert/strict'

// Smallest possible host for a black-box call into the built worker.
export function bridge(readContext) {
  let handler
  const calls = []
  activate({
    panels: { handle(name, fn) {
      assert.equal(name, 'readPanel')
      handler = fn
    } },
    host: { async call(method) {
      calls.push(method)
      assert.equal(method, 'workspace.readContext')
      return readContext()
    } },
  })
  return {
    calls,
    request(name, input) {
      assert.equal(name, 'readPanel')
      return handler(input, { signal: new AbortController().signal })
    },
  }
}
