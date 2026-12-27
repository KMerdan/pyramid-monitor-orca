import type { Dimension, Series } from './insights.ts'
import type { Reading } from './protocol.ts'
import { number } from './outcome.ts'
import type { Bar, View } from './view.ts'

const phases: Record<string, string> = {plan:'规划',execute:'执行',test:'测试',audit:'审计',advise:'建议'}
const roles: Record<string,string> = {
  plan:'规划', execute:'执行', check:'核查', advise:'建议',
  planner:'规划员', executor:'执行者', tester:'测试员', advisor:'顾问', auditor:'审计员',
}
const format = (x: number) => x.toLocaleString('en-US')
const headline = (x: number) => x < 10_000_000 ? format(x) :
  '约 ' + new Intl.NumberFormat('zh-CN', {notation:'compact',maximumSignificantDigits:4}).format(x)

function build(dimension: Dimension, data: Reading) {
  const { metrics: m, insights: facts } = data
  const rows = facts?.series?.filter(s=>s.dimension === dimension) ?? []
  const keys = Object.keys(dimension === 'phase' ? phases : roles)
  const named = rows.filter(r=>r.label !== 'unclassified')
  const labels = dimension === 'phase' ? keys : dimension === 'role' ?
    keys.filter(key=>named.length ? named.some(s=>s.label === key) : ['plan','execute','check','advise'].includes(key)) :
    named.map(s=>s.label)
  function bar(label: string): Bar {
    const row: Partial<Series> = rows.find(s=>s.label === label) ?? {}
    const isUnknown = label === 'unclassified'
    const suffix = dimension === 'phase' ? '.' + label : '.role.' + label
    const measured = isUnknown || dimension === 'session' ? undefined : m.get('measured_tokens'+suffix)
    const estimated = isUnknown || dimension === 'session' ? undefined : m.get('estimated_tokens'+suffix)
    const outcome = row.samples && row.successes != null ?
      row.successes + ' / ' + row.samples + (row.partial ? '（部分）' : '') : undefined
    const title = isUnknown ? '未归因' : dimension === 'session' ? '会话 ' + label :
      (dimension === 'phase' ? phases : roles)[label]
    return {
      title, partial:row.partial, measured:row.measured ?? measured?.value ?? undefined,
      estimate:row.estimated ?? estimated?.value ?? undefined,
      measuredPartial:row.partial || measured?.state === 'partial',
      estimatePartial:row.estimatePartial || estimated?.state === 'partial',
      document:row.document, requests:row.requests, retries:row.retries, attempts:row.attempts,
      success:outcome, omitted:row.omitted,
    }
  }
  const bars = labels.map(bar)
  const unknown = rows.some(s=>s.label === 'unclassified') ? bar('unclassified') : undefined
  // Rank only like-for-like amounts. Never aggregate across evidence sources.
  const high = (k: 'measured' | 'estimate') => bars.filter(b=>(b[k] ?? 0)>0).sort((a,b)=>b[k]! - a[k]!)[0]
  const lead = high('measured') ?? high('estimate')
  return { bars, unknown, lead:lead?.title }
}

export function performanceView(data: Reading): View | undefined {
  const { metrics: m, insights: facts, freshness } = data
  if (!facts && !m.has('measured_tokens.plan') && !m.has('requests')) return
  const phases = build('phase',data)
  const n = (k:string)=>number(m,k)
  const measured = m.get('measured_tokens')
  const estimate = m.get('estimated_tokens')
  const primary = measured?.value != null ? measured : estimate
  const mark = measured?.value != null ? '实测' : estimate?.value != null ? '估算' : '用量未知'
  const main = primary?.value
  const top = phases.bars.find(b=>b.title === phases.lead)
  const topValue = measured?.value != null ? top?.measured : top?.estimate
  const partial = primary?.state === 'partial'
  const attribution = n('unassigned_tokens')
  const lead = top && topValue != null && topValue > 0 ?
    top.title + mark + '最多 · ' + headline(topValue) : '暂无可比较的阶段'
  return {
    caption: freshness !== 'current' ? '历史用量 · ' + mark : main == null ? '未计量' :
      (measured?.value == null ? '估算用量' : '实测用量') + (partial ? ' · 部分' : ''),
    marker: m.get('requests')?.value == null ? undefined : n('requests') + ' 次请求',
    headline: main == null ? 'Token 未知' : headline(main) + ' Token',
    note: lead + (attribution === '未知' ? '' : ' · 未归因 ' + attribution),
    emphasis: 'normal', section:'用量分布', rows:[],
    performance: {
      phase:phases, role:build('role',data), session:build('session',data),
      hidden:facts?.hiddenSessions, estimated:n('estimated_tokens'), measured:n('measured_tokens'),
    },
    disclosures:[
      { key:'sources',title:'用量来源',hint:'分开计量',lines:[
        ['实测 Token', n('measured_tokens')],['估算 Token', n('estimated_tokens')],
        ['文档规模', n('document_tokens')],['未归因实测', attribution],
        ...(m.has('unassigned_tokens.shared_turn') ? [['共享轮次',n('unassigned_tokens.shared_turn')] as [string,string]] : []),
        ...(m.has('unassigned_tokens.foreign_plan') ? [['其他计划的关联',n('unassigned_tokens.foreign_plan')] as [string,string]] : []),
        ['计量范围','三种来源分别展示。未归因用量已包含在工作树实测中。'],
      ] },
      { key:'sampling',title:'效能与样本',hint:'重试 ' + n('retries'),lines:[
        ['请求',n('requests')],['对话轮次',n('turns')],['重试',n('retries')],['任务',n('usage_tasks')],['回执',n('receipts')],
        ['自动检查', n('automated_checks')],['独立验证', '仅展示明确的角色结果。自动检查不代表模型调用。'],
        ['模型用时（毫秒）',n('model_ms')],['任务用时（毫秒）',n('wall_ms')],
      ] },
    ],
  }
}
