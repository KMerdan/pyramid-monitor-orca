import assert from 'node:assert/strict'
import { test } from 'node:test'
import { frame, Frames, parseObject } from '../dist/plugin/src/wire.ts'
import { notification, response } from '../dist/plugin/src/protocol.ts'
import { packet } from './service.mjs'

test('stream framing handles combined messages, escaped keys, UTF-8 and every byte split', () => {
  const first = { value: '快照', 'word"': 'x', data: [{ a: 1 }, { a: 2 }] }
  const second = { next: { message: '["{}"]' } }
  assert.deepEqual(frame(first), packet(first))
  const bytes = Buffer.concat([packet(first), packet(second)])
  for (let size = 1; size <= bytes.length; size++) {
    const seen = []
    const frames = new Frames()
    for (let i = 0; i < bytes.length; i += size) frames.push(bytes.subarray(i, i + size), obj => seen.push(obj))
    assert.deepEqual(seen, [first, second])
    assert.equal(frames.incomplete, false)
  }
  const cut = new Frames()
  cut.push(bytes.subarray(0, -1), () => {})
  assert.equal(cut.incomplete, true)
})

test('bound length, depth and object grammar before handling any message', () => {
  for (const length of [0, 262145, 0xffffffff]) {
    const bytes = Buffer.alloc(4)
    bytes.writeUInt32BE(length)
    assert.throws(() => new Frames().push(bytes, () => {}))
  }
  const nested = n => '{"a":' + '['.repeat(n) + '0' + ']'.repeat(n) + '}'
  assert.ok(parseObject(Buffer.from(nested(31))))
  for (const invalid of [
    '', '[]', 'null', '\ufeff{}', '{}{}', '{"a":1,"a":2}', '{"a":{"b":1,"\\u0062":2}}',
    nested(32), '{"a":true,}', Buffer.from([123, 34, 0xff, 34, 58, 48, 125]),
  ]) assert.throws(() => parseObject(Buffer.from(invalid)))
  const max = { x: 'a'.repeat(262144 - 8) }
  assert.equal(frame(max).length, 262148)
  max.x += 'a'
  assert.throws(() => frame(max))
})

test('snapshot validation rejects invalid quantities, timestamps, flags and unsolicited data', () => {
  const valid = {
    kind: 'snapshot', worktree_id: 'wt_a', cursor: 'c1', freshness: 'stale',
    as_of: '2026-12-27T00:00:00Z', metrics: { future: { state: 'known', value: 0 } },
  }
  const parse = patch => response({ jsonrpc: '2.0', id: '1', result: { ...valid, ...patch } }, '1', 'snapshot', 'wt_a')
  assert.equal(parse({ extensions: { future: true } }).reading.freshness, 'stale')
  for (const invalid of [
    { cursor: 'bad/path' }, { kind: 'report' }, { freshness: 'fresh' }, { extensions: { a: 'private' } },
    { as_of: '2026-02-31T01:00:00Z' }, { as_of: '2026-01-01T01:00:00.0123456789Z' }, { metrics: {} },
    { metrics: { private: { state: 'known', value: -1 } } },
    { metrics: { private: { state: 'known', value: 9007199254740992 } } },
    { metrics: { private: { state: 'known', value: 1, reason: 'unsupported' } } },
    { metrics: { private: { state: 'partial', value: 1 } } },
    { metrics: { private: { state: 'unavailable', value: 0, reason: 'unsupported' } } },
    { evidence: '/private-location' },
  ]) assert.throws(() => parse(invalid))
  assert.throws(() => response({ jsonrpc: '2.0', id: '1', error: {
    code: -32002, message: 'private-error',
  } }, '1', 'snapshot', 'wt_a'))
})

test('only the acknowledged subscription can signal a change for this worktree', () => {
  const event = {
    jsonrpc: '2.0', method: 'monitor.changed',
    params: { worktree_id: 'wt_a', subscription_id: 's1', cursor: 'c1' },
  }
  assert.equal(notification(event, 'wt_a', 's1'), 'monitor.changed')
  assert.throws(() => notification(event, 'wt_b', 's1'))
  assert.throws(() => notification(event, 'wt_a', 's2'))
  assert.throws(() => notification({ ...event, id: 'id' }, 'wt_a', 's1'))
  assert.throws(() => notification({ ...event, method: 'monitor.resync' }, 'wt_a', 's1'))
})
