import { details, type Details } from './insights.ts'
import { check, fields, key, object } from './wire.ts'

export const offeredVersion = { major: 1, minor: 1 } as const

const errors = new Map([
  [-32700, 'parse_error'], [-32600, 'invalid_request'], [-32601, 'unknown_method'],
  [-32602, 'invalid_params'], [-32603, 'internal_error'], [-32001, 'unsupported_version'],
  [-32002, 'scope_denied'], [-32003, 'resync_required'], [-32004, 'cancelled'],
  [-32005, 'duplicate_id'], [-32006, 'unavailable'],
])

const reasons = ['unsupported', 'not_collected', 'no_evidence', 'ambiguous', 'incomplete', 'conflict']
export type Metric = { state: 'known' | 'partial' | 'unavailable'; value: number | null }
export type Reading = {
  insights?: Details
  cursor: string
  asOf: string
  freshness: 'current' | 'stale' | 'unknown'
  metrics: Map<string, Metric>
}

function reading(result: Record<string, unknown>): Reading {
  fields(result, ['kind', 'worktree_id', 'cursor', 'as_of', 'freshness', 'metrics'], ['extensions', 'insights'])
  const { cursor, as_of: asOf, freshness, metrics } = result
  check(key(cursor) && (freshness === 'current' || freshness === 'stale' || freshness === 'unknown'))
  check(typeof asOf === 'string' && /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,9})?Z$/.test(asOf))
  check(new Date(asOf).toISOString().slice(0, 19) === asOf.slice(0, 19))
  check(object(metrics) && Object.keys(metrics).length >= 1 && Object.keys(metrics).length <= 128)
  const counts = new Map<string, Metric>()
  for (const [name, metric] of Object.entries(metrics)) {
    check(key(name))
    fields(metric, ['state', 'value'], ['reason'])
    const { state, value, reason } = metric
    check(state === 'known' || state === 'partial' || state === 'unavailable')
    if (state === 'known') check(reason === undefined)
    else check(typeof reason === 'string' && reasons.includes(reason))
    if (state === 'unavailable') check(value === null)
    else check(typeof value === 'number' && Number.isSafeInteger(value) && value >= 0)
    counts.set(name, { state, value })
  }
  const extra = result.insights === undefined ? undefined : details(result.insights)
  check(!extra || freshness === 'current')
  return { cursor, asOf, freshness, metrics: counts, insights: extra }
}

type Reply =
  | { kind: 'error'; code: number }
  | { kind: 'hello'; minor: number; capabilities: string[] }
  | { kind: 'snapshot'; reading: Reading }
  | { kind: 'subscribed'; subscription: string }

export function response(message: Record<string, unknown>, id: string, expected: string, worktree: string): Reply {
  check(message.jsonrpc === '2.0' && message.id === id)
  if ('error' in message) {
    fields(message, ['jsonrpc', 'id', 'error'])
    fields(message.error, ['code', 'message'])
    const { code, message: label } = message.error
    check(typeof code === 'number' && errors.has(code) && label === errors.get(code))
    return { kind: 'error', code }
  }
  fields(message, ['jsonrpc', 'id', 'result'])
  const { result } = message
  check(object(result) && result.kind === expected)
  const flags = result.extensions
  if (flags !== undefined) {
    check(object(flags) && Object.keys(flags).length <= 16)
    check(Object.entries(flags).every(([k, v]) => key(k) && typeof v === 'boolean'))
  }
  if (expected === 'hello') {
    fields(result, ['kind', 'major', 'minor', 'capabilities'], ['extensions'])
    const { major, minor, capabilities } = result
    check(major === offeredVersion.major && typeof minor === 'number' && Number.isInteger(minor) &&
      minor >= 0 && minor <= offeredVersion.minor)
    check(Array.isArray(capabilities) && capabilities.length <= 64 && capabilities.every(key))
    check(new Set(capabilities).size === capabilities.length)
    return { kind: 'hello', minor, capabilities }
  }
  check(result.worktree_id === worktree)
  if (expected === 'snapshot') return { kind: 'snapshot', reading: reading(result) }
  fields(result, ['kind', 'worktree_id', 'subscription_id'], ['extensions'])
  check(expected === 'subscribed' && key(result.subscription_id))
  return { kind: 'subscribed', subscription: result.subscription_id }
}

export function notification(message: Record<string, unknown>, worktree: string, subscription: string) {
  fields(message, ['jsonrpc', 'method', 'params'])
  const { method, params } = message
  check(message.jsonrpc === '2.0' && (method === 'monitor.changed' || method === 'monitor.resync'))
  const changed = method === 'monitor.changed'
  fields(params, ['worktree_id', 'subscription_id', changed ? 'cursor' : 'reason'])
  check(params.worktree_id === worktree && params.subscription_id === subscription)
  if (changed) check(key(params.cursor))
  else check(params.reason === 'expired' || params.reason === 'overflow' || params.reason === 'reset')
  return method
}
