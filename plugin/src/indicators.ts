import { t } from './i18n.ts'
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
  if (ms < 60_000) return t('1分未満', '< 1 min')
  if (ms < 3_600_000) return Math.floor(ms / 60_000) + t('分', ' min')
  if (ms < 86_400_000) return Number((ms / 3_600_000).toFixed(1)) + t('時間', ' hr')
  const days = Number((ms / 86_400_000).toFixed(1))
  return days + t('日', days === 1 ? ' day' : ' days')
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
      label: t('検証失敗', 'Failed checks'),
      value: failed.length,
      unit: t('件', ''),
      note: t('要修正のタスクを確認', 'See tasks to fix'),
      tone: 'risk',
      route: 'quality:failed',
    }
  if (gaps.length)
    return {
      label: t('受け入れ要件', 'Acceptance gaps'),
      value: gaps.length,
      unit: t('件', ''),
      note: t('条件または証拠が不足', 'Missing criteria or evidence'),
      tone: 'attention',
      route: 'quality:gaps',
    }
  if (trace)
    return {
      label: t('要件の追跡', 'Requirements'),
      value: qa.traced,
      denominator: qa.requirements,
      note: t(`関連付け不足 ${trace}件`, `Missing links for ${trace}`),
      tone: 'attention',
      route: 'quality:trace',
    }
  if (pending.length && (!qualityHighlighted || failed.length))
    return {
      label: t('検証待ち', 'Awaiting checks'),
      value: pending.length,
      unit: t('件', ''),
      note: t('実装済み、受け入れ待ち', 'Ready for acceptance'),
      tone: 'neutral',
      route: 'quality:pending',
    }
  if (qa.judged)
    return {
      label: t('初回監査に合格', 'First-pass audits'),
      value: qa.firstPass,
      denominator: qa.judged,
      note: t('実装タスクが対象', 'Implementation tasks'),
      tone: qa.firstPass < qa.judged ? 'attention' : 'neutral',
      route: 'quality',
    }
  if (qa.requirements)
    return {
      label: t('要件の追跡', 'Requirements'),
      value: qa.traced,
      denominator: qa.requirements,
      note: t('タスクとゲートに関連付け済み', 'Linked to tasks and gates'),
      tone: 'neutral',
      route: 'quality',
    }
  return {
    label: t('受け入れゲート', 'Acceptance gates'),
    value: p.gates ? p.passed_gates : '—',
    denominator: p.gates,
    note: p.gates ? t('通過したゲート', 'Gates passed') : t('ゲートの設定なし', 'No gates configured'),
    tone: 'neutral',
    route: 'quality',
  }
}
