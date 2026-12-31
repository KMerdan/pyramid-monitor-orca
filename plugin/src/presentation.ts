import { t } from './i18n.ts'
import { presentPlan } from './plan.ts'
import { quality } from './quality.ts'
import { performanceView } from './performance.ts'
import { outcome } from './outcome.ts'
import type { Reading } from './protocol.ts'
import type { Snapshot } from './view.ts'

// Render only selected, already-scoped counts. Do not send service keys,
// cursors, host identifiers, paths or unrecognized metrics into the frame.
export function present(data: Reading, branchName?: string): Snapshot {
  const { metrics, asOf, freshness, insights: facts } = data
  function count(name: string) {
    const data = metrics.get(name)
    if (!data || data.state === 'unavailable') return t('不明', 'Unknown')
    return data.state === 'partial' ? data.value + t('（一部）', ' (partial)') : String(data.value)
  }
  const status = { current: t('最新のスナップショット', 'Latest snapshot'), stale: t('過去のスナップショット', 'Last known snapshot'), unknown: t('更新時点が不明', 'Freshness unknown') }[freshness]
  const emphasis = freshness === 'current' ? 'normal' : 'attention'
  const branch = branchName ?? (facts?.branch ? t('ブランチ ', 'Branch ') + facts.branch.slice(0, 7) : t('ローカル作業ツリー', 'Local worktree'))
  const plan = data.plan && presentPlan(data, data.plan, branch)
  return {
    ...(plan && { plan }),
    ...(facts?.plan &&
      !plan && {
        omission:
          data.omission === 'size'
            ? t('タスクの詳細が転送上限を超えたため、概要のみ表示しています。', 'Task details exceed the transfer limit. Showing a summary.')
            : data.omission
              ? t('この計画のタスク詳細を確認できないため、概要のみ表示しています。', 'Task details are unavailable for this plan. Showing a summary.')
              : t('タスクの詳細を表示するには、計画の詳細に対応した Monitor が必要です。', 'This service provides a summary. Task details require a compatible Monitor.'),
      }),
    kind: 'snapshot',
    project: facts?.plan ?? t('現在のワークスペース', 'Current workspace'),
    freshnessState: freshness,
    freshness: status,
    branch,
    observed: asOf.slice(0, 10) + ' ' + asOf.slice(11, 19) + ' UTC',
    pages: {
      monitor: outcome(data) ?? {
        caption: status,
        headline: freshness === 'current' ? t('タスクの進捗', 'Task progress') : t('進捗を確認中', 'Checking progress'),
        emphasis,
        section: t('作業ツリーの概要', 'Worktree summary'),
        note:
          freshness === 'current' ? t('次の作業はまだ提示されていません。', 'No next step was provided.') : t('前回の記録を表示中です。最新の提案は未確認です。', 'Showing the previous reading. Current recommendations are unconfirmed.'),
        rows: [
          { label: t('実装済み', 'Implemented'), value: count('implemented') },
          { label: t('検証済み', 'Verified'), value: count('verified') },
          { label: t('再確認待ちの監査', 'Audits pending review'), value: count('pending') },
          { label: t('不合格の監査', 'Failed audits'), value: count('failed') },
        ],
      },
      quality: quality(data) ?? {
        caption: status,
        headline: t('監査履歴', 'Audit history'),
        emphasis,
        section: t('作業ツリーの概要', 'Worktree summary'),
        note: t('確認回数だけでは、最終的な合否は判断できません。', 'Check counts alone cannot confirm acceptance.'),
        rows: [
          { label: t('合格', 'Passed'), value: count('passed') },
          { label: t('不合格', 'Failed'), value: count('failed') },
        ],
      },
      performance: performanceView(data) ?? {
        caption: status,
        headline: t('トークン使用量', 'Token usage'),
        emphasis,
        section: t('作業ツリーの概要', 'Worktree summary'),
        note: t('この作業ツリーで観測したセッションの集計です。', 'Totals cover observed sessions in this worktree.'),
        rows: [
          { label: t('実測', 'Measured'), value: count('measured_tokens') },
          { label: t('推定', 'Estimated'), value: count('estimated_tokens') },
        ],
      },
    },
  }
}
