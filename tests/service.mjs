import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { bridge } from './bridge.mjs'

// Independent peer codec and explicit response sequencing. No account,
// user directory, checked-out project or installed service is involved.
export function packet(value) {
  const body = Buffer.from(JSON.stringify(value))
  const header = Buffer.alloc(4)
  header.writeUInt32BE(body.length)
  return Buffer.concat([header, body])
}

export async function service(t) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'pm-')))
  const old = process.env.HOME
  process.env.HOME = home
  t.after(() => {
    if (old === undefined) delete process.env.HOME
    else process.env.HOME = old
    rmSync(home, { recursive: true, force: true })
  })
  assert.equal(homedir(), home)
  const dir = join(home, '.pyramid-monitor')
  mkdirSync(dir, { mode: 0o700 })
  const file = join(dir, 'orca-v1.json')
  const endpoint = join(dir, 'monitord.sock')
  const rows = ['a', 'b'].map(id => {
    const path = join(home, id)
    mkdirSync(path)
    return { id: 'host-' + id, kind: 'worktree', hostId: 'local', name: 'private', branch: 'private', path }
  })
  const routes = rows.map(({ path: root }, i) => {
    const stat = statSync(root, { bigint: true })
    return { root, dev: String(stat.dev), ino: String(stat.ino), worktree_id: i ? 'wt_b' : 'wt_a' }
  })
  const publish = (entries = routes) => {
    writeFileSync(file, JSON.stringify({ version: 1, routes: entries }), { mode: 0o600 })
  }
  publish()
  let context
  const list = { workspaces: rows, truncated: false }
  const host = bridge(() => context, () => list)
  function focus(index, session = 'session-1') {
    context = { workspaceId: rows[index].id, branch: 'private', displayName: 'private', terminals: [{ id: session }] }
    host.change(context)
    return context
  }
  focus(0)
  const sockets = new Set()
  const queue = []
  const events = new EventEmitter()
  const subscriptions = new Map()
  const trace = []
  const server = createServer({ allowHalfOpen: true }, socket => {
    sockets.add(socket)
    socket.on('error', () => {})
    socket.on('close', () => { sockets.delete(socket); subscriptions.delete(socket) })
    socket.on('end', () => subscriptions.delete(socket))
    let bytes = Buffer.alloc(0)
    socket.on('data', incoming => {
      bytes = Buffer.concat([bytes, incoming])
      while (bytes.length >= 4 && bytes.length >= bytes.readUInt32BE() + 4) {
        const end = bytes.readUInt32BE() + 4
        const body = JSON.parse(bytes.subarray(4, end))
        bytes = bytes.subarray(end)
        assert.equal(body.jsonrpc, '2.0')
        const serialized = JSON.stringify(body)
        assert.doesNotMatch(serialized, /private|session-|host-/)
        if (body.method !== 'monitor.report') assert.doesNotMatch(serialized, /\//)
        else assert.doesNotMatch(serialized.replace(/"time_zone":"[^"]*"/, ''), /\//)
        if (body.method === 'monitor.unsubscribe') {
          assert.deepEqual(subscriptions.get(socket), body.params)
          subscriptions.delete(socket)
        }
        trace.push(body)
        queue.push({ socket, ...body })
        events.emit('request')
      }
    })
  })
  async function start() {
    server.listen(endpoint)
    await once(server, 'listening')
    chmodSync(endpoint, 0o600)
  }
  async function stop() {
    for (const socket of sockets) socket.destroy()
    if (server.listening) await new Promise(resolve => server.close(resolve))
    subscriptions.clear()
  }
  t.after(async () => { host.deactivate(); await stop() })
  await start()

  async function take(method, params, peer) {
    const signal = AbortSignal.timeout(2500)
    const matches = row => !peer || row.socket === peer
    while (!queue.some(matches)) await once(events, 'request', { signal })
    const [request] = queue.splice(queue.findIndex(matches), 1)
    assert.equal(request.method, 'monitor.' + method)
    if (params) assert.deepEqual(request.params, params)
    if (method === 'cancel') assert.equal(request.id, undefined)
    else assert.ok(request.id)
    return request
  }
  const reply = ({ socket, id }, result) => socket.write(packet({ jsonrpc: '2.0', id, result }))
  const fail = ({ socket, id }, code, message) => socket.write(packet({ jsonrpc: '2.0', id, error: { code, message } }))
  async function hello() {
    const request = await take('hello', { major: 1, minor: 1 })
    reply(request, { kind: 'hello', major: 1, minor: 0, capabilities: ['snapshot', 'subscribe', 'cancel', 'future'], extensions: { optional: true } })
    return request.socket
  }
  function snapshot(request, value, cursor = 'c' + value) {
    reply(request, {
      kind: 'snapshot', worktree_id: request.params.worktree_id, cursor,
      as_of: '2026-12-27T00:00:01.000000001Z', freshness: 'current',
      metrics: {
        implemented: { state: 'known', value },
        failed: { state: 'known', value: 0 },
        measured_tokens: { state: 'partial', value: 140, reason: 'incomplete' },
        estimated_tokens: { state: 'unavailable', value: null, reason: 'no_evidence' },
        'session-private': { state: 'known', value: 8412345 },
      },
    })
  }
  function acknowledge(request, subscription_id) {
    assert.ok(!subscriptions.has(request.socket))
    const scope = { worktree_id: request.params.worktree_id, subscription_id }
    subscriptions.set(request.socket, scope)
    reply(request, { kind: 'subscribed', ...scope })
    return request.socket
  }
  async function bind(worktree_id, value, id) {
    const socket = await hello()
    const read = await take('snapshot', { worktree_id })
    assert.equal(read.socket, socket)
    snapshot(read, value)
    const request = await take('subscribe', { worktree_id, after: 'c' + value })
    assert.equal(request.socket, socket)
    return acknowledge(request, id)
  }
  function hint(socket, ...cursors) {
    socket.write(Buffer.concat(cursors.map(cursor => packet({
      jsonrpc: '2.0', method: 'monitor.changed', params: { ...subscriptions.get(socket), cursor },
    }))))
  }
  function resync(socket, reason = 'reset') {
    socket.write(packet({ jsonrpc: '2.0', method: 'monitor.resync', params: { ...subscriptions.get(socket), reason } }))
    subscriptions.delete(socket)
  }
  const active = () => [...subscriptions.values()].map(s => s.worktree_id).sort()
  return { dir, endpoint, file, home, rows, list, routes, publish, host, focus, start, stop, trace, active,
    take, reply, fail, hello, snapshot, acknowledge, bind, hint, resync }
}
