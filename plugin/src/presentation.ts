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
    if (!data || data.state === 'unavailable') return '未知'
    return data.state === 'partial' ? data.value + '（部分）' : String(data.value)
  }
  const status = { current: '最新快照', stale: '历史快照', unknown: '时效未知' }[freshness]
  const emphasis = freshness === 'current' ? 'normal' : 'attention'
  const branch = branchName ?? (facts?.branch ? '分支 ' + facts.branch.slice(0, 7) : '本机工作树')
  const plan = data.plan && presentPlan(data, data.plan, branch)
  return {
    ...(plan && { plan }),
    ...(facts?.plan &&
      !plan && {
        omission:
          data.omission === 'size'
            ? '任务详情超过本机传输上限，当前仅显示摘要。'
            : data.omission
              ? '当前计划缺少可核对的任务详情，仅显示摘要。'
              : '当前服务只提供摘要，任务详情需要支持计划详情的 Monitor。',
      }),
    kind: 'snapshot',
    project: facts?.plan ?? '当前工作区',
    freshness: status,
    branch,
    observed: asOf.slice(0, 10) + ' ' + asOf.slice(11, 19) + ' UTC',
    pages: {
      monitor: outcome(data) ?? {
        caption: status,
        headline: freshness === 'current' ? '任务进度' : '等待确认当前进度',
        emphasis,
        section: '工作树汇总',
        note:
          freshness === 'current' ? '当前数据未提供运行时建议。' : '仅显示上次读取的记录，当前建议尚未确认。',
        rows: [
          { label: '已实现', value: count('implemented') },
          { label: '已验证', value: count('verified') },
          { label: '历史审计待复核', value: count('pending') },
          { label: '历史审计失败', value: count('failed') },
        ],
      },
      quality: quality(data) ?? {
        caption: status,
        headline: '历史审计',
        emphasis,
        section: '工作树汇总',
        note: '检查次数不能代表最终验收结果。',
        rows: [
          { label: '通过', value: count('passed') },
          { label: '失败', value: count('failed') },
        ],
      },
      performance: performanceView(data) ?? {
        caption: status,
        headline: 'Token 用量',
        emphasis,
        section: '工作树汇总',
        note: '用量涵盖此工作树的所有会话。',
        rows: [
          { label: '已计量', value: count('measured_tokens') },
          { label: '估算', value: count('estimated_tokens') },
        ],
      },
    },
  }
}
