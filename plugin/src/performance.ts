import type { Dimension, Series } from './insights.ts'
import type { Reading } from './protocol.ts'
import { number, workerUsage } from './outcome.ts'
import type { Bar, View } from './view.ts'

const phases: Record<string, string> = {
  plan: '规划',
  execute: '执行',
  test: '测试',
  audit: '审计',
  advise: '建议',
}
const roles: Record<string, string> = {
  plan: '规划',
  execute: '执行',
  check: '核查',
  advise: '建议',
  planner: '规划员',
  executor: '执行者',
  tester: '测试员',
  advisor: '顾问',
  auditor: '审计员',
}
const format = (x: number) => x.toLocaleString('en-US')
const headline = (x: number) =>
  x < 10_000_000
    ? format(x)
    : '约 ' + new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumSignificantDigits: 4 }).format(x)

// Metric keys are never rendered directly. Private endpoints, unexpected
// models and free text cannot become a chart label.
const providers = { codex: 'Codex', claude: 'Claude Code', opencode: 'OpenCode' }
const families = {
  'gpt-5-codex': 'GPT-5 Codex',
  'gpt-5': 'GPT-5',
  'gpt-4': 'GPT-4',
  'claude-opus': 'Opus',
  'claude-sonnet': 'Sonnet',
  'claude-haiku': 'Haiku',
  gemini: 'Gemini',
  deepseek: 'DeepSeek',
  qwen: 'Qwen',
  other: '其他',
  unknown: '未记录',
}

function measuredGroup(data: Reading, prefix: string, names: Record<string, string>) {
  const bars: Bar[] = []
  for (const [key, title] of Object.entries(names)) {
    const m = data.metrics.get(prefix + '.' + key)
    if (m?.value != null) bars.push({ title, measured: m.value, measuredPartial: m.state === 'partial' })
  }
  bars.sort((a, b) => b.measured! - a.measured!)
  return { bars, lead: bars[0]?.title }
}

function build(dimension: Dimension, data: Reading) {
  const { metrics: m, insights: facts } = data
  const rows = facts?.series?.filter((s) => s.dimension === dimension) ?? []
  const keys = Object.keys(dimension === 'phase' ? phases : roles)
  const named = rows.filter((r) => r.label !== 'unclassified')
  const labels =
    dimension === 'phase'
      ? keys
      : dimension === 'role'
        ? keys.filter((key) =>
            named.length
              ? named.some((s) => s.label === key)
              : ['plan', 'execute', 'check', 'advise'].includes(key),
          )
        : named.map((s) => s.label)
  function bar(label: string): Bar {
    const row: Partial<Series> = rows.find((s) => s.label === label) ?? {}
    const isUnknown = label === 'unclassified'
    const suffix = dimension === 'phase' ? '.' + label : '.role.' + label
    const measured = isUnknown || dimension === 'session' ? undefined : m.get('measured_tokens' + suffix)
    const estimated = isUnknown || dimension === 'session' ? undefined : m.get('estimated_tokens' + suffix)
    const outcome =
      row.samples && row.successes != null
        ? row.successes + ' / ' + row.samples + (row.partial ? '（部分）' : '')
        : undefined
    const title = isUnknown
      ? '未归因'
      : dimension === 'session'
        ? '会话 ' + label
        : (dimension === 'phase' ? phases : roles)[label]
    return {
      title,
      ...(dimension !== 'session' && !isUnknown
        ? {
            persona: (
              {
                plan: 'plan',
                planner: 'plan',
                execute: 'execute',
                executor: 'execute',
                check: 'check',
                tester: 'check',
                test: 'check',
                audit: 'check',
                auditor: 'check',
                advise: 'advise',
                advisor: 'advise',
              } as Record<string, Bar['persona']>
            )[label],
          }
        : {}),
      partial: row.partial,
      measured: row.measured ?? measured?.value ?? undefined,
      estimate: row.estimated ?? estimated?.value ?? undefined,
      measuredPartial: row.partial || measured?.state === 'partial',
      estimatePartial: row.estimatePartial || estimated?.state === 'partial',
      document: row.document,
      requests: row.requests,
      retries: row.retries,
      attempts: row.attempts,
      success: outcome,
      omitted: row.omitted,
    }
  }
  const bars = labels.map(bar)
  const unknown = rows.some((s) => s.label === 'unclassified') ? bar('unclassified') : undefined
  // Rank only like-for-like amounts. Never aggregate across evidence sources.
  const high = (k: 'measured' | 'estimate') =>
    bars.filter((b) => (b[k] ?? 0) > 0).sort((a, b) => b[k]! - a[k]!)[0]
  const lead = high('measured') ?? high('estimate')
  return { bars, unknown, lead: lead?.title }
}

export function performanceView(data: Reading): View | undefined {
  const { metrics: m, insights: facts, freshness } = data
  if (!facts && !m.has('measured_tokens.plan') && !m.has('requests') && !m.has('pyramid_tokens') && !m.has('worker.total_tokens')) return
  const phases = build('phase', data)
  const n = (k: string) => number(m, k)
  const host = m.get('measured_tokens')
  const worker = workerUsage(m)
  const fallback = host?.value == null && worker
  const measured = fallback ? fallback.total : host
  const tokens = (key: string) => n((fallback ? 'worker.' : '') + key)
  const estimate = m.get('estimated_tokens')
  const primary = measured?.value != null ? measured : estimate
  const mark = measured?.value != null ? '实测' : estimate?.value != null ? '估算' : '用量未知'
  const main = primary?.value
  const top = phases.bars.find((b) => b.title === phases.lead)
  const topValue = measured?.value != null ? top?.measured : top?.estimate
  const partial = primary?.state === 'partial'
  const attribution = n('unassigned_tokens')
  const total = host?.value
  const linked = m.get('pyramid_tokens')?.value
  const rest = m.get('unassigned_tokens')?.value
  // Only show a partition confirmed by the daemon. Older responses can
  // still carry measured amounts without the current-plan subtotal.
  const split =
    total != null && linked != null && rest != null && linked + rest === total
      ? { total, linked, rest }
      : undefined
  const provider = fallback
    ? { bars: [{ title: 'Codex', measured: fallback.total.value!, measuredPartial: partial }], lead: 'Codex' }
    : measuredGroup(data, 'provider', providers)
  const model = measuredGroup(data, 'model', families)
  const sources: [string, string][] = []
  const history = Object.entries(providers)
    .filter(([key]) => m.get('history.' + key)?.value === 1)
    .map(([, title]) => title)
  const hook = m.get('meter.codex')?.value === 1
  const receipts = m.get('meter.receipts')?.value === 1
  const incomplete = m.get('meter.incomplete')?.value === 1
  if (history.length || hook || receipts) {
    sources.push(
      ['会话历史', history.join(' · ') || '未启用'],
      ['请求计数', hook ? '已选取 Codex 计数' : '未启用'],
      ['计划回执', receipts ? '已启用' : '未启用'],
    )
    if (incomplete) sources.push(['部分记录未采用', '来源读取不完整或存在冲突'])
  }
  if (worker) {
    sources.push(['本计划 Codex 执行', n('worker.total_tokens') + ' Token · ' + n('worker.turns') + ' 轮'])
    sources.push(['范围说明', fallback ? '仅本计划已计量的执行轮次' : '可能与请求计数重叠，单列且不累加'])
  } else if (m.get('meter.worker')?.value === 1) {
    sources.push(['本计划 Codex 执行', '尚未收到执行用量'])
  }
  if (hook && host?.value == null && !history.length)
    sources.push(['普通会话', '在 Codex /hooks 核对 Pyramid Monitor 的信任状态，等待新请求'])
  const scope = fallback ? '本计划 Codex 执行实测' : history.length ? '工作树实测' : hook ? 'Codex 请求实测' : '工作树实测'
  const lead =
    top && topValue != null && topValue > 0
      ? top.title + mark + '最多 · ' + headline(topValue)
      : '暂无可比较的阶段'
  return {
    caption:
      freshness !== 'current'
        ? '历史用量 · ' + mark
        : main == null
          ? '未计量'
          : (measured?.value == null ? '估算用量' : scope) + (partial ? ' · 部分' : ''),
    marker: fallback ? n('worker.turns') + ' 轮执行' : m.get('requests')?.value == null ? undefined : n('requests') + ' 次请求',
    headline: main == null ? 'Token 未知' : headline(main) + ' Token',
    note: fallback
      ? '仅统计本计划已计量的执行轮次'
      : main == null && incomplete
        ? '来源读取不完整，查看用量来源'
        : split
          ? split.linked === 0 && split.total > 0
            ? sources.length && !receipts
              ? '未启用计划回执，暂不分配到阶段'
              : '已计量，尚未匹配到当前计划'
            : split.total === 0
              ? '已观测请求的用量为零'
              : lead
          : lead + (attribution === '未知' ? '' : ' · 未归因 ' + attribution),
    emphasis: 'normal',
    section: '用量分布',
    rows: [],
    performance: {
      provider,
      model,
      split,
      phase: phases,
      role: build('role', data),
      session: build('session', data),
      hidden: facts?.hiddenSessions,
      estimated: n('estimated_tokens'),
      measured: fallback ? n('worker.total_tokens') : n('measured_tokens'),
    },
    disclosures: [
      {
        key: 'sources',
        title: '用量来源',
        hint: '查看计量范围',
        lines: [
          ...sources,
          ...(split
            ? ([
                ['范围', '当前工作树中已观测到的请求'],
                ['Pyramid', '与当前计划唯一匹配的实测用量'],
                ['未归因', '普通会话或没有唯一匹配的请求'],
              ] as [string, string][])
            : []),
          [worker ? '请求实测 Token' : '实测 Token', n('measured_tokens')],
          ['估算 Token', n('estimated_tokens')],
          ['文档规模', n('document_tokens')],
          ['未归因实测', attribution],
          ...(m.has('unassigned_tokens.shared_turn')
            ? [['共享轮次', n('unassigned_tokens.shared_turn')] as [string, string]]
            : []),
          ...(m.has('unassigned_tokens.foreign_plan')
            ? [['其他计划的关联', n('unassigned_tokens.foreign_plan')] as [string, string]]
            : []),
          ['计量范围', '实测、估算与文档分别统计。未归因已包含在实测中。'],
        ],
      },
      {
        key: 'tokens',
        title: fallback ? '本计划执行的输入与输出' : '输入与输出',
        hint: '缓存与推理',
        lines: [
          ['输入', tokens('input_tokens')],
          ['其中缓存读取', tokens('cached_input_tokens')],
          ['输出', tokens('output_tokens')],
          ['其中推理', tokens('reasoning_output_tokens')],
          ['口径', '缓存读取计入输入，推理计入输出。未知表示缺少记录。'],
        ],
      },
      {
        key: 'sampling',
        title: '效能与样本',
        hint: '重试 ' + n('retries'),
        lines: [
          ['请求', n('requests')],
          ['对话轮次', n('turns')],
          ['重试', n('retries')],
          ['任务', n('usage_tasks')],
          ['回执', n('receipts')],
          ['自动检查', n('automated_checks')],
          ['独立验证', '仅展示明确的角色结果。自动检查不代表模型调用。'],
          ['模型用时（毫秒）', n('model_ms')],
          ['任务用时（毫秒）', n('wall_ms')],
        ],
      },
    ],
  }
}
