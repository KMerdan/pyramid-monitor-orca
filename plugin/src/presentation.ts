import type { Reading } from './protocol.ts'
import type { Snapshot } from './view.ts'

// Render only selected, already-scoped counts. Do not send service keys,
// cursors, host identifiers, paths or unrecognized metrics into the frame.
export function present({ metrics, asOf, freshness }: Reading): Snapshot {
  function count(name: string) {
    const data = metrics.get(name)
    if (!data || data.state === 'unavailable') return '未知'
    return data.state === 'partial' ? data.value + '（部分）' : String(data.value)
  }
  const status = { current: '最新快照', stale: '历史快照', unknown: '时效未知' }[freshness]
  const emphasis = freshness === 'current' ? 'normal' : 'attention'
  return {
    kind: 'snapshot',
    project: '当前工作区',
    branch: '本机工作树',
    observed: asOf.slice(0, 10) + ' ' + asOf.slice(11, 19) + ' UTC',
    pages: {
      monitor: {
        caption: status, headline: '任务进度', emphasis, section: '工作树汇总',
        note: '所有会话共享这份工作树快照。',
        rows: [
          { label: '已实现', value: count('implemented') },
          { label: '待处理', value: count('pending') },
          { label: '失败', value: count('failed') },
        ],
      },
      quality: {
        caption: status, headline: '检查结果', emphasis, section: '工作树汇总',
        note: '检查次数不能代表最终验收结果。',
        rows: [{ label: '通过', value: count('passed') }, { label: '失败', value: count('failed') }],
      },
      performance: {
        caption: status, headline: 'Token 用量', emphasis, section: '工作树汇总',
        note: '用量涵盖此工作树的所有会话。',
        rows: [{ label: '已计量', value: count('measured_tokens') }, { label: '估算', value: count('estimated_tokens') }],
      },
    },
  }
}
