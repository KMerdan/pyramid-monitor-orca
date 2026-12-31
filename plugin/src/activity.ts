import { t } from './i18n.ts'
import type { Activity, Snapshot } from './plan-types.ts'
import { glyph, hint, html, time } from './markup.ts'

const events: Record<string, [string, string]> = {
  'plan.created': ['計画を作成', 'Plan created'],
  'plan.replanned': ['計画を改訂', 'Plan revised'],
  'task.expanded': ['タスクを分割', 'Task expanded'],
  'task.taken': ['担当を決定', 'Task claimed'],
  'task.paused': ['タスクを一時停止', 'Task paused'],
  'task.resumed': ['タスクを再開', 'Task resumed'],
  'task.implemented': ['実装を登録', 'Implementation recorded'],
  'task.reopened': ['タスクを再オープン', 'Task reopened'],
  'task.blocked': ['タスクが進行不能', 'Task blocked'],
  'task.at-risk': ['リスクを登録', 'Risk flagged'],
  'task.clear': ['リスクを解除', 'Risk cleared'],
  'assurance.impact-updated': ['影響分析を更新', 'Impact analysis updated'],
  'assurance.baseline-assessed': ['ベースラインを評価', 'Baseline assessed'],
  'audit.pass': ['監査に合格', 'Audit passed'],
  'audit.fail': ['監査に不合格', 'Audit failed'],
  'audit.pending': ['監査は保留', 'Audit deferred'],
  'plan.completed': ['計画を完了', 'Plan completed'],
  'plan.archived': ['計画をアーカイブ', 'Plan archived'],
  'task.amended': ['タスクを変更', 'Task revised'],
  'task.reclaimed-expired': ['期限切れのタスクを再取得', 'Expired task reclaimed'],
  'plan.models-reselected': ['モデルの選択を変更', 'Model selection updated'],
  'plan.restored': ['計画を復元', 'Plan restored'],
  'coverage.collected': ['カバレッジを記録', 'Coverage recorded'],
  'task.release': ['タスクの担当を解除', 'Task released'],
}
function eventLabel(type: string) {
  const labels = events[type]
  return Array.isArray(labels) ? t(...labels) : t('計画を更新', 'Plan updated')
}

export function timeline(view: Snapshot, activity: Activity[]) {
  if (!activity.length) return hint(t('最近の関連イベントはありません。', 'No recent activity for this selection.'))
  return html`<div class="timeline">
    ${activity.slice(0, 6).map((event, i) => {
      const node = view.monitor.items.find((n) => n.id === event.node)
      const style = event.type === 'audit.fail' ? 'risk' : event.type === 'audit.pass' ? 'success' : ''
      const contents = html`<span class="pulse ${style}"></span
        ><span>${eventLabel(event.type)} ${node ? html`<small>${node.title}</small>` : ''}</span
        ><time>${time(event.at, true)}</time>`
      return node
        ? html`<button data-event="${i}-${node.id}" data-nav="node:${node.id}">${contents}</button>`
        : html`<div>${contents}</div>`
    })}
  </div>`
}

export function projectEvents(view: Snapshot, preview = false) {
  const { activity } = view.monitor
  const latest = activity[0]
  if (preview && !latest) return ''
  return html`<details class="project-events">
    <summary>
      ${preview ? t('最近の動き', 'Recent activity') : t('プロジェクトの履歴', 'Project activity')}
      ${preview
        ? html`<span class="tiny"
            >${eventLabel(latest.type)} ·
            ${time(
              latest.at,
              new Date(latest.at).toDateString() !== new Date(view.checked).toDateString(),
            )}</span
          >`
        : ''}
      ${glyph('next')}
    </summary>
    ${timeline(view, activity)}
  </details>`
}
