import { createHash } from 'node:crypto'
import { Buffer } from 'node:buffer'
import { constants } from 'node:fs'
import { lstat, open, realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { getuid } from 'node:process'
import type { OrcaWorkerApi } from 'orca/worker'
import { check, fields, key, parseObject } from './wire.ts'

export type Binding = { branchName?: string; focus: string; worktree: string; socket: string; identity: string }
type Failure = 'workspace' | 'remote' | 'unregistered' | 'denied' | 'unavailable' | 'error'

export function focus(context: { workspaceId?: string; branch: string } | null) {
  return JSON.stringify([context?.workspaceId, context?.branch])
}

function privateEntry(entry: { uid: number; mode: number }, mode: number) {
  check(getuid && entry.uid === getuid() && (entry.mode & 0o777) === mode)
}

// A Monitor-published route only selects a scope. The service authorizes
// each read and stream. Neither the panel nor the checkout supplies a route.
async function route(directory: string, root: string) {
  check(isAbsolute(directory) && isAbsolute(root) && root !== '/' && directory !== root)
  check(!directory.startsWith(root + '/') && !root.startsWith(directory + '/'))
  const parent = await lstat(directory)
  privateEntry(parent, 0o700)
  check(parent.isDirectory() && await realpath(directory) === directory)
  const file = await open(join(directory, 'orca-v1.json'),
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const info = await file.stat()
    privateEntry(info, 0o600)
    check(info.isFile() && info.nlink === 1 && info.size > 0 && info.size <= 262144)
    const bytes = Buffer.alloc(info.size + 1)
    const { bytesRead } = await file.read(bytes)
    check(bytesRead === info.size)
    const doc = parseObject(bytes.subarray(0, bytesRead))
    fields(doc, ['version', 'routes'])
    check(doc.version === 1 && Array.isArray(doc.routes))
    // A clean stop publishes an empty list before the local socket disappears.
    // Malformed or mismatched routes still fail closed.
    if (doc.routes.length === 0) return null
    const roots = new Set<string>()
    const ids = new Set<string>()
    let match: { worktree: string; identity: string } | undefined
    for (const row of doc.routes) {
      fields(row, ['root', 'dev', 'ino', 'worktree_id'])
      const { root: path, dev, ino, worktree_id: worktree } = row
      check(typeof path === 'string' && isAbsolute(path) && !/[\0\r\n]/.test(path))
      check(typeof dev === 'string' && /^\d+$/.test(dev) && typeof ino === 'string' && /^\d+$/.test(ino))
      check(key(worktree) && !roots.has(path) && !ids.has(worktree))
      roots.add(path)
      ids.add(worktree)
      if (path === root) match = { worktree, identity: JSON.stringify([root, dev, ino]) }
    }
    check(match && await realpath(root) === root)
    const stat = await lstat(root, { bigint: true })
    check(stat.isDirectory() && match.identity === JSON.stringify([root, String(stat.dev), String(stat.ino)]))
    return match
  } finally {
    await file.close()
  }
}

export async function resolveBinding(
  api: OrcaWorkerApi,
  signal: AbortSignal,
  expectedFocus?: string,
): Promise<Binding | Failure> {
  try {
    const context = await api.host.call('workspace.readContext', undefined, { signal })
    if (!context?.workspaceId) return 'workspace'
    // A change event can precede the context update. Never diagnose or
    // open the previous checkout on behalf of the newly selected workspace.
    if (expectedFocus !== undefined && expectedFocus !== focus(context)) return 'workspace'
    signal.throwIfAborted()
    const list = await api.host.call('workspace.list', undefined, { signal })
    signal.throwIfAborted()
    const rows = list.workspaces.filter(row => row.id === context.workspaceId)
    if (list.truncated !== false || rows.length !== 1) return 'workspace'
    const row = rows[0]
    if (row.hostId !== 'local' || row.kind !== 'worktree' || !getuid) return 'remote'
    if (row.branch && context.branch && row.branch !== context.branch) return 'workspace'
    const directory = join(homedir(), '.pyramid-monitor')
    const match = await route(directory, row.path).catch(() => undefined)
    if (match === undefined) return 'unregistered'
    signal.throwIfAborted()
    const socket = join(directory, 'monitord.sock')
    // Avoid silently truncated Unix-domain addresses on either supported OS.
    if (Buffer.byteLength(socket) > 103) return 'unavailable'
    const endpoint = await lstat(socket).catch(() => undefined)
    if (!endpoint) return 'unavailable'
    privateEntry(endpoint, 0o600)
    if (!endpoint.isSocket()) return 'denied'
    if (match === null) return 'unregistered'
    return { ...match, focus: focus(context), socket, branchName: context.branch }
  } catch (error) {
    const code = (error as { code?: string } | null)?.code
    return code === 'capability_denied' || code === 'not_permitted' ? 'denied' : 'error'
  }
}

export function sameBinding(a: Binding, b: Binding) {
  return a.worktree === b.worktree && a.focus === b.focus && a.socket === b.socket && a.identity === b.identity
}

// Only an already visible branch with a matching symbolic HEAD may be
// displayed. No host branch or path is sent to the service.
export function matchingBranch(binding: Binding | undefined, fingerprint?: string) {
  const name = binding?.branchName
  if (!fingerprint || !name || !/^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,119}$/.test(name) ||
      name.includes('..') || name.includes('//')) return
  const digest = createHash('sha256').update('ref: refs/heads/' + name).digest('hex')
  if (digest.slice(0, 12) === fingerprint) return name
}
