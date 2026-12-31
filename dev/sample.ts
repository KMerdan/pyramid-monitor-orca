import { withLocale } from '../plugin/src/i18n.ts'
import { present } from '../plugin/src/presentation.ts'
import { presentReport, REPORT_METRIC_KEYS } from '../plugin/src/report.ts'
import type { Reading, Metric, ReportReading } from '../plugin/src/protocol.ts'
import type { Details } from '../plugin/src/insights.ts'

// Reuse the real presentation path with synthetic, hand-counted evidence.
export function sample(overrides: Details = {}, amounts: Record<string, number | null> = {}): Reading {
  const counts = {
    ready: 2, working: 0, blocked: 1, conflicts: 0, paused: 0,
    implemented: 7, executable: 8, verified: 6, primary: 8, gates: 2, recorded_passes: 1,
    passed: 5, failed: 1, pending: 1, reopened: 1, declared: 8, criteria_bp: 10000,
    coverage_bp: 8800, threshold_bp: 9000, covered_lines: 44, total_lines: 50,
    qa_passed: 36, qa_failed: 1, qa_skipped: 2, evidence_bp: 7500, tracing_bp: 8750,
    measured_tokens: 150, estimated_tokens: 120, document_tokens: 23,
    unassigned_tokens: 25, 'unassigned_tokens.shared_turn': 14, 'unassigned_tokens.foreign_plan': 11, receipts: 3, requests: 7, turns: 6, usage_tasks: 5,
    ...amounts,
  }
  const metrics = new Map<string, Metric>()
  for (const [key, value] of Object.entries(counts)) {
    metrics.set(key, { value, state: value == null ? 'unavailable' : 'known' })
  }
  if (metrics.get('unassigned_tokens')?.value === 25) metrics.set('unassigned_tokens', { value:25, state:'partial' })
  if (metrics.get('measured_tokens')?.value === 150) metrics.set('measured_tokens', { value: 150, state: 'partial' })
  return {
    cursor: 'local', asOf: '2026-12-27T14:32:00Z', freshness: 'current', metrics,
    insights: {
      plan: 'PLAN-042', outcome: 'OUTCOME-010', revision: 3, version: 28, commit: '13dc8e701e0b', lifecycle: 'active',
      action: 'resolve', task: 'CHECK-203', blocker: 'prerequisite', related: 'API-202',
      savedTask: 'API-202', checkpoint: 1, handoff: 1, sourceCheck: 'unknown',
      savedNext: 'verify', owner: 'executor', deadline: '2026-12-28T12:00:00Z',
      gate: 'failed', scope: 'changed_lines', verification: 'pending', returned: 'received',
      joint: 'waiting', affected: 'API-202', proof: 'QA-016', audit: 'passed',
      events: [
        { kind: 'task.blocked', task: 'CHECK-203', at: '2026-12-27T14:32:00Z' },
        { kind: 'task.implemented', task: 'API-202', at: '2026-12-27T14:20:00Z' },
        { kind: 'audit.pass', task: 'CORE-104', at: '2026-12-27T13:47:00Z' },
      ],
      series: [
        { dimension: 'phase', label: 'plan', measured: 100, requests: 1 },
        { dimension: 'phase', label: 'execute', estimated: 120, document: 23 },
        { dimension: 'phase', label: 'test', measured: 15, requests: 1 },
        { dimension: 'phase', label: 'advise', measured: 10, requests: 1 },
        { dimension: 'phase', label: 'unclassified', measured: 25, partial: true, requests: 4 },
        // Phases, personas and sessions intentionally disagree. A separate
        // tester outcome sample exercises the denominator and omission UI.
        { dimension: 'role', label: 'executor', measured: 100, requests: 1 },
        { dimension: 'role', label: 'planner', estimated: 120, document: 23 },
        { dimension: 'role', label: 'tester', measured: 15, requests: 1, attempts: 3, successes: 1, samples: 2, omitted: 1 },
        { dimension: 'role', label: 'advisor', measured: 10, requests: 1 },
        { dimension: 'role', label: 'auditor' },
        { dimension: 'role', label: 'unclassified', measured: 25, partial: true, requests: 4 },
        { dimension: 'session', label: '1', measured: 115, partial: true, requests: 4 },
        { dimension: 'session', label: '2', measured: 35, partial: true, requests: 3, estimated: 120, document: 23 },
      ],
      ...overrides,
    },
  }
}

export function observed() {
  const reading=sample({},{
    'history.codex':1,'history.claude':1,'history.opencode':1,'meter.codex':1,'meter.receipts':1,
    pyramid_tokens:125, input_tokens:110, output_tokens:40, cached_input_tokens:60,
    reasoning_output_tokens:6, 'provider.codex':115,'provider.claude':20,'provider.opencode':15,
    'model.gpt-5-codex':115,'model.claude-opus':20,'model.other':15,
  })
  return reading
}

export function sampleReportReading(overrides: Partial<ReportReading> = {}, metricOverrides: Record<string, Metric> = {}): ReportReading {
  const metrics = new Map<string, Metric>()
  for (const key of REPORT_METRIC_KEYS) {
    metrics.set(key, { state: 'unavailable', value: null, reason: 'no_evidence' })
  }
  const defaults: Record<string, Metric> = {
    events: { state: 'known', value: 19 },
    'window.empty': { state: 'known', value: 0 },
    'window.incomplete': { state: 'known', value: 0 },
    'window.cut_short': { state: 'known', value: 0 },
    'history.before_start': { state: 'known', value: 1 },
    'history.starts_late': { state: 'known', value: 0 },
    'history.outside_current': { state: 'known', value: 1 },
    'history.rejected': { state: 'known', value: 0 },
    'history.missing_versions': { state: 'known', value: 0 },
    'activity.tasks': { state: 'known', value: 3 },
    'activity.delivered': { state: 'known', value: 2 },
    'activity.submissions': { state: 'known', value: 3 },
    'activity.blocked': { state: 'known', value: 1 },
    'activity.reopened': { state: 'known', value: 1 },
    'activity.reworked': { state: 'known', value: 1 },
    'activity.replans': { state: 'known', value: 1 },
    'activity.restores': { state: 'known', value: 1 },
    'activity.unlinked_tasks': { state: 'known', value: 0 },
    'activity.unlinked_reopens': { state: 'known', value: 0 },
    'audit.pending': { state: 'known', value: 1 },
    'audit.passed': { state: 'known', value: 1 },
    'audit.failed': { state: 'known', value: 1 },
    'qa.attempts': { state: 'known', value: 2 },
    'qa.passed': { state: 'known', value: 2 },
    'qa.failed': { state: 'known', value: 1 },
    'qa.skipped': { state: 'known', value: 1 },
    'current.observed_ms': { state: 'known', value: 1773029100000 },
    'current.git_head_48': { state: 'known', value: 46103866863 },
    'current.plan_revision': { state: 'known', value: 2 },
    'current.implemented': { state: 'known', value: 1 },
    'current.verified': { state: 'known', value: 0 },
    'current.blocked': { state: 'known', value: 1 },
    'current.proof': { state: 'unavailable', value: null, reason: 'not_collected' },
    'current.released': { state: 'unavailable', value: null, reason: 'not_collected' },
    'current.criteria_bp': { state: 'known', value: 7500 },
    'current.coverage_bp': { state: 'unavailable', value: null, reason: 'not_collected' },
    'usage.measured_tokens': { state: 'known', value: 140 },
    'usage.estimated_tokens': { state: 'known', value: 120 },
    'usage.requests': { state: 'known', value: 2 },
    'usage.turns': { state: 'known', value: 1 },
    'usage.retries': { state: 'unavailable', value: null, reason: 'incomplete' },
    'usage.tasks': { state: 'known', value: 1 },
    'usage.excluded': { state: 'known', value: 0 },
    'usage.measured_tokens.test': { state: 'known', value: 140 },
    'usage.measured_tokens.role.check': { state: 'known', value: 140 },
    'usage.estimated_tokens.test': { state: 'known', value: 120 },
    'usage.estimated_tokens.role.check': { state: 'known', value: 120 },
  }
  for (const [key, value] of Object.entries({ ...defaults, ...metricOverrides })) {
    metrics.set(key, value)
  }
  return {
    cursor: 'local',
    asOf: '2026-03-09T05:00:00Z',
    freshness: 'current',
    window: { start: '2026-03-02', end: '2026-03-09', time_zone: 'America/New_York' },
    metrics,
    ...overrides,
  }
}

export const simulated = present(observed(), 'feature/refunds')
export const simulatedReport = { kind: 'report' as const, report: presentReport(sampleReportReading()) }

export function previewReply(name: string, input: { language?: string } | null) {
  return withLocale(input?.language === 'en' ? 'en' : 'ja', () =>
    name === 'readReport'
      ? { kind: 'report' as const, report: presentReport(sampleReportReading()) }
      : present(observed(), 'feature/refunds'))
}
