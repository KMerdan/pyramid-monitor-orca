import type { Activity, Snapshot } from './plan-types.ts'
import { glyph, hint, html, time } from './markup.ts'

const events: Record<string, string> = {
  'plan.created': '创建计划',
  'plan.replanned': '修订计划',
  'task.expanded': '展开任务',
  'task.taken': '领取任务',
  'task.paused': '暂停任务',
  'task.resumed': '继续任务',
  'task.implemented': '登记实现',
  'task.reopened': '重新打开',
  'task.blocked': '任务受阻',
  'task.at-risk': '标记风险',
  'task.clear': '解除风险',
  'assurance.impact-updated': '更新影响分析',
  'assurance.baseline-assessed': '完成基线评估',
  'audit.pass': '审计通过',
  'audit.fail': '审计未通过',
  'audit.pending': '审计暂缓',
  'plan.completed': '计划完成',
  'plan.archived': '计划归档',
  'task.amended': '调整任务',
  'task.reclaimed-expired': '重新领取到期任务',
  'plan.models-reselected': '更新模型选择',
  'plan.restored': '恢复计划',
  'coverage.collected': '记录覆盖率',
  'task.release': '释放任务',
}
export function timeline(view: Snapshot, activity: Activity[]) {
  if (!activity.length) return hint('最近没有关联动态。')
  return html`<div class="timeline">
    ${activity.slice(0, 6).map((event, i) => {
      const node = view.monitor.items.find((n) => n.id === event.node)
      const style = event.type === 'audit.fail' ? 'risk' : event.type === 'audit.pass' ? 'success' : ''
      const contents = html`<span class="pulse ${style}"></span
        ><span>${events[event.type] ?? '更新计划'} ${node ? html`<small>${node.title}</small>` : ''}</span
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
      ${preview ? '近期动态' : '项目动态'}
      ${preview
        ? html`<span class="tiny"
            >${events[latest.type] ?? '更新计划'} ·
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
