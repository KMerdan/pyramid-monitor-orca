import type { Activity, Monitor, Snapshot } from './plan-types.ts'

// Observed wall time, never model time. Discard interrupted attempts and do
// not pair events across revisions. The graph order is authoritative.
export function workTime(events: Activity[], implementation: Set<string>) {
  const started = new Map<string, number>()
  const elapsed: number[] = []
  for (const { node, type, at } of events) {
    if (['plan.replanned', 'task.expanded', 'plan.archived', 'plan.restored'].includes(type)) started.clear()
    if (!node || !implementation.has(node)) continue
    const when = Date.parse(at)
    if (type === 'task.taken') started.set(node, when)
    if (type === 'task.implemented') {
      const start = started.get(node)
      if (start !== undefined && Number.isFinite(when - start) && when >= start) elapsed.push(when - start)
      started.delete(node)
    }
    if (
      [
        'task.reclaimed-expired',
        'task.paused',
        'task.resumed',
        'task.reopened',
        'task.release',
        'audit.fail',
      ].includes(type)
    )
      started.delete(node)
  }
  elapsed.sort((a, b) => a - b)
  const count = elapsed.length
  const medianMs = count ? (elapsed[Math.floor(count / 2)] + elapsed[Math.floor((count - 1) / 2)]) / 2 : null
  return { count, medianMs }
}

export function duration(ms: number) {
  if (ms < 60_000) return '< 1 分钟'
  if (ms < 3_600_000) return Math.floor(ms / 60_000) + ' 分钟'
  if (ms < 86_400_000) return Number((ms / 3_600_000).toFixed(1)) + ' 小时'
  return Number((ms / 86_400_000).toFixed(1)) + ' 天'
}

export function issues({ items, qa }: Monitor) {
  const gaps = new Set(qa.coverageGaps)
  return {
    failed: items.filter((n) => n.verification === 'failed'),
    pending: items.filter(
      (n) => n.execution === 'implemented' && !['passed', 'failed'].includes(n.verification),
    ),
    gaps: items.filter((n) => gaps.has(n.id)),
  }
}

export function qualitySignal(view: Snapshot, qualityHighlighted = false) {
  const { qa, progress: p } = view.monitor
  const { failed, pending, gaps } = issues(view.monitor)
  const trace = qa.requirements - qa.traced
  if (failed.length && !qualityHighlighted)
    return {
      label: '验证未通过',
      value: failed.length,
      unit: '项',
      note: '查看待修复任务',
      tone: 'risk',
      route: 'quality:failed',
    }
  if (gaps.length)
    return {
      label: '验收定义',
      value: gaps.length,
      unit: '项',
      note: '缺少条件或证据',
      tone: 'attention',
      route: 'quality:gaps',
    }
  if (trace)
    return {
      label: '需求追踪',
      value: qa.traced,
      denominator: qa.requirements,
      note: trace + ' 项关联不全',
      tone: 'attention',
      route: 'quality:trace',
    }
  if (pending.length && (!qualityHighlighted || failed.length))
    return {
      label: '待验证',
      value: pending.length,
      unit: '项',
      note: '已实现，待验收',
      tone: 'neutral',
      route: 'quality:pending',
    }
  if (qa.judged)
    return {
      label: '首次审计通过',
      value: qa.firstPass,
      denominator: qa.judged,
      note: '按实施任务统计',
      tone: qa.firstPass < qa.judged ? 'attention' : 'neutral',
      route: 'quality',
    }
  if (qa.requirements)
    return {
      label: '需求追踪',
      value: qa.traced,
      denominator: qa.requirements,
      note: '已关联任务和关卡',
      tone: 'neutral',
      route: 'quality',
    }
  return {
    label: '验收关卡',
    value: p.gates ? p.passed_gates : '—',
    denominator: p.gates,
    note: p.gates ? '通过关卡数' : '本计划未设置',
    tone: 'neutral',
    route: 'quality',
  }
}
