import type { Reading } from './protocol.ts'
import { number, ratio } from './outcome.ts'
import type { View } from './view.ts'

const gates = {
  disabled: '未启用覆盖率门槛', not_applicable: '本次不适用', unavailable: '覆盖率尚未确认',
  stale: '需要更新覆盖证据', failed: '覆盖率未达标', passed: '覆盖率检查通过',
}
const audits = { passed: '已通过', failed: '未通过', pending: '待复核', unavailable: '未确认' }
const joint = { absent: '未设置', waiting: '待前置项', failed: '未通过', passed: '已通过', unavailable: '未确认' }
const gaps = {
  failed: '检查受影响任务的未覆盖分支。',
  stale: '来源已变化，历史结果不能确认本次验收。',
  disabled: '当前计划未启用硬性覆盖要求。',
  not_applicable: '运行时已标记本次无需覆盖率检查。',
  unavailable: '当前快照没有可确认的覆盖率判定。',
  passed: '此结论仅适用于本次覆盖率检查。',
}
const percent = (bp: number) => Number((bp / 100).toFixed(2)) + '%'

export function quality({ metrics: m, insights: facts, freshness }: Reading): View | undefined {
  if (!facts && freshness === 'current' && !m.has('coverage_bp')) return
  const current = freshness === 'current'
  const d = current ? facts ?? {} : {}
  const gate = freshness === 'stale' ? 'stale' : d.gate ?? 'unavailable'
  const incompleteHistory = (m.get('missing_versions')?.value ?? 0) > 0
  const n = (key: string) => number(m, key)
  const bp = (key: string) => {
    const v = m.get(key)
    return v?.state === 'known' && v.value != null && v.value <= 10000 ? v.value : undefined
  }
  const extent = d.scope === 'changed_lines' ? '变更行' : d.scope === 'project_lines' ? '项目行' : '范围未知'
  const threshold = bp('threshold_bp')
  const observed = bp('coverage_bp')
  const proof = d.proof ?? '缺少引用'
  const state = d.joint ?? 'unavailable'
  const audit = audits[d.audit ?? 'unavailable']
  const target = threshold == null ? '未提供' : percent(threshold)
  const progress = (label: string, key: string) => {
    const value = bp(key)
    return { label, value: value == null ? '未知' : percent(value), percent: value == null ? undefined : value / 100 }
  }
  return {
    caption: gate === 'stale' ? '历史数据' : '行覆盖率 · ' + extent,
    headline: gates[gate], marker: d.affected,
    note: state === 'waiting' ? '前置项未完成，联合验收仍在等待。' :
      state === 'failed' ? '联合验收未通过，请核对当前证据。' : gaps[gate],
    emphasis: ['failed', 'stale', 'unavailable'].includes(gate) || ['failed','waiting'].includes(state) ? 'attention' : 'normal',
    quality: {
      gate, percent: observed == null ? '—' : percent(observed), bp: observed, target: threshold,
      threshold: gate === 'disabled' ? '未启用' : gate === 'not_applicable' ? '不适用' : target,
      lines: n('covered_lines') + ' / ' + n('total_lines'),
      tests: [['通过',n('qa_passed')],['失败',n('qa_failed')],['跳过',n('qa_skipped')]],
      steps: [
        ['结果返回', d.returned === 'received' ? '已返回' : d.returned === 'pending' ? '等待中' : '未确认'],
        ['已实现', n('implemented')], ['独立验证', audits[d.verification ?? 'unavailable']],
        ['联合验收', joint[state]],
      ],
    },
    section: '验收证据',
    rows: [ratio(m, '已声明验收条件', 'declared','executable','criteria_bp'),
      progress('需求追踪', 'tracing_bp'), progress('验收证据完整度','evidence_bp')],
    disclosures: [
      { key:'evidence', title:'当前候选与缺口', hint:proof, lines:[
        ['受影响任务',d.affected ?? '未提供'], ['证据引用',proof], ['当前 Git',d.commit ?? '未知'],
        ['证据时效', gate === 'stale' ? '已过期' : d.proof ? '见当前引用' : '未确认'],
        ['覆盖范围',extent], ['覆盖门槛',gate === 'disabled' ? '未启用' : target], ['检查提示',gaps[gate]],
      ] },
      { key:'audit', title:'历史审计', hint:(incompleteHistory ? '最近可见 · ' : '最近 · ') + audit, lines:[
        ['通过',n('passed')],['失败',n('failed')],['待复核',n('pending')],['重新打开',n('reopened')],
        ...(incompleteHistory ? [['缺失版本',n('missing_versions')] as [string,string]] : []),
        ['结论范围','仅限当次审计，不能代替本次联合验收。'],
      ] },
    ],
  }
}
