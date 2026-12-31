import type { Details } from './insights.ts'
import type { Metric, Reading } from './protocol.ts'
import type { Disclosure, DisplayRow, View } from './view.ts'

type Metrics = Map<string, Metric>
// A worker subtotal has no request identifiers. Keep it separate even if
// the host happened to observe every one of those same turns.
export function workerUsage(m: Metrics) {
  const total = m.get('worker.total_tokens')
  const n = (key: string) => m.get('worker.' + key)?.value
  const turns = n('turns')
  const input = n('input_tokens')
  const output = n('output_tokens')
  const cached = n('cached_input_tokens')
  const reasoning = n('reasoning_output_tokens')
  if (total?.value == null || turns == null || turns < 1 || turns > 4096 ||
      input == null || output == null || input + output !== total.value ||
      cached == null || cached > input || reasoning == null || reasoning > output) return
  return { total, turns, input, output, cached, reasoning }
}

export function number(m: Metrics, key: string) {
  const v = m.get(key)
  return v?.value == null ? '未知' : v.value.toLocaleString('en-US') + (v.state === 'partial' ? '（部分）' : '')
}
export function ratio(m: Metrics, label: string, done: string, total: string, rate?: string): DisplayRow {
  const denom = m.get(total)?.value
  const n = m.get(done)?.value
  const bp = rate ? m.get(rate)?.value : undefined
  return { label, value: n == null ? '未知' : denom == null ? number(m, done) : number(m, done) + ' / ' + number(m, total),
    percent: n != null && denom && n <= denom ? (bp == null ? 100 * n / denom : bp / 100) : undefined }
}
const events: Record<string, string> = {
  'plan.created': '建立计划', 'plan.replanned': '重新规划', 'plan.restored': '恢复计划',
  'plan.completed': '完成计划', 'plan.archived': '归档', 'task.implemented': '提交实现',
  'task.taken': '开始执行', 'task.paused': '暂停', 'task.resumed': '恢复执行', 'task.reopened': '重新打开',
  'task.blocked': '出现阻塞', 'audit.pending': '审计待定', 'audit.pass': '审计通过', 'audit.fail': '审计失败',
}
const actions = {
  batch: ['并行就绪', '可并行执行', '执行'], serial: ['下一步', '按顺序执行', '执行'],
  working: ['正在执行', '等待任务返回', '执行'], resolve: ['需要处理', '解除任务阻塞', '执行'],
  paused: ['已暂停', '先核实交接条件', '执行'], resume: ['来源已确认', '查看恢复建议', '执行'], review: ['可复核', '检查提交证据', '复核'],
  close: ['收尾', '确认交付条件', '验收'], complete: ['已完成', '计划已完成', '完成'],
  archived: ['已归档', '查看归档记录', '归档'], waiting: ['等待就绪', '检查前置条件', '等待'],
} as const
const blockers = {
  conflict: '写入范围冲突，请按推荐批次分开执行。',
  prerequisite: '前置任务尚未满足，先核对依赖。',
  capacity: '并发名额已满，等待工作线程释放。',
  blocked: '请在开发会话中核对该任务的阻塞原因。',
  unknown: '阻塞原因尚未确认。',
}
const source = { current: '已核对', stale: '来源已变化', unknown: '尚未核对' }
const savedNext = { resume: '继续执行', verify: '核对证据', resolve: '处理阻塞', review: '复核' }
const owners = { planner: '规划者', executor: '执行者', tester: '测试者', advisor: '顾问', auditor: '审计者' }
function history(d: Details, missing: number): Disclosure {
  const lines: [string, string][] = (d.events ?? []).map(e =>
    [e.at.slice(5, 10) + ' ' + e.at.slice(11, 16), [events[e.kind], e.task].filter(Boolean).join(' · ')])
  return { key: 'history', title: missing ? '最近可见事件' : '最近事件', hint: lines.length ? lines.length + ' 条 · UTC' : '无记录',
    lines: lines.length ? lines : [['事件', '没有可显示的记录']] }
}

export function outcome({ insights: d, metrics: m, freshness }: Reading): View | undefined {
  if (!d?.plan || freshness !== 'current') return
  const action = d.action ?? 'waiting'
  const [caption, headline, current] = actions[action]
  const n = (k: string) => number(m,k)
  const missing = m.get('missing_versions')?.value ?? 0
  const target = d.task ?? '未指定任务'
  const blocker = d.blocker ? blockers[d.blocker] : undefined
  const reason = blocker ?? ({
    batch: '当前批次有 ' + n('batch_size') + ' 项可并行。',
    serial: '按运行时推荐顺序逐项推进。', resume: '已核对当前来源，请查看运行时建议。', paused: '交接记录仅供参考，继续前需核实当前来源。',
    review: '运行时已确认可开始审计。', working: '执行中 ' + n('working') + ' 项，等待新结果。',
    complete: '完成状态由运行时确认。', archived: '归档状态下没有待执行任务。',
    close: '运行时已允许进入收尾阶段。', waiting: '当前没有可确认的推荐任务。',
    resolve: '请在开发会话中核对阻塞原因。',
  })[action]
  const disclosures: Disclosure[] = [{
    key: 'frontier', title: '依赖与调度', hint: d.blocker ? '需要处理' : '就绪 ' + n('ready'),
    lines: [['推荐任务', target], ['就绪 / 暂停', n('ready') + ' / ' + n('paused')],
      ['阻塞 / 冲突', n('blocked') + ' / ' + n('conflicts')],
      ...(m.has('holds') ? [['明确挂起', n('holds')] as [string, string]] : []), ['相关任务', d.related ?? '未提供'],
      ['运行时提示', reason]],
  }]
  if (d.savedTask || d.handoff || d.checkpoint || action === 'resume' || action === 'paused') {
    const lines: [string,string][] = [
      ['历史任务', d.savedTask ?? '未知'], ['检查点 / 交接', (d.checkpoint ?? '未知') + ' / ' + (d.handoff ?? '未知')],
      ['保存的下一步', d.savedNext ? savedNext[d.savedNext] : '未提供'],
    ]
    if (d.owner) lines.push(['授权角色', owners[d.owner]])
    if (d.deadline) lines.push(['期限 · UTC', d.deadline.slice(0,16).replace('T',' ')])
    lines.push(['当前来源', source[d.sourceCheck ?? 'unknown']])
    disclosures.push({ key: 'saved', title: '历史交接', hint: source[d.sourceCheck ?? 'unknown'], lines })
  }
  disclosures.push({
    key: 'revision', title: '版本与审计', hint: d.commit?.slice(0,8) ?? '提交未知',
    lines: [['计划修订', d.revision ? 'R' + d.revision : '未知'], ['图版本', String(d.version ?? '未知')],
      ['Git HEAD', d.commit ?? '未知'], ['本次复核', d.review === 'ready' ? '可以开始' : d.review === 'waiting' ? '等待条件' : '未确认'],
      ...(missing ? [['缺失版本', n('missing_versions')] as [string, string]] : []),
      ['历史通过 / 失败', n('passed') + ' / ' + n('failed')], ['联合验收', d.joint === 'waiting' ? '等待前置任务' : d.joint === 'passed' ? '已通过' : d.joint === 'failed' ? '未通过' : d.joint === 'absent' ? '未设置' : '未确认']],
  }, history(d, missing))
  return {
    caption, headline: action === 'resolve' && d.blocker === 'prerequisite' && d.related
      ? '先完成 ' + d.related : action === 'resolve' && d.blocker === 'prerequisite' ? '检查前置条件' : headline, note: reason, marker: d.task,
    emphasis: d.blocker || ['resume', 'paused', 'resolve'].includes(action) ? 'attention' : 'normal',
    section: d.outcome ? '目标 ' + d.outcome : '交付进度', rows: [
      ratio(m, '关卡记录', 'recorded_passes', 'gates'),
      ratio(m, '已验证', 'verified', 'primary', 'verification_bp'),
      ratio(m, '已实现', 'implemented', 'executable', 'implementation_bp'),
    ],
    workflow: { current, summary: d.revision ? 'R' + d.revision : '修订未知' },
    disclosures,
  }
}
