import { parseInstant, type Metric, type ReportReading, type ReportWindow } from './protocol.ts'
import type { Disclosure, EarlierHistory, ReportSection, WeeklyReport } from './view.ts'

export const REPORT_SCHEMA = 'monitor-weekly-report-v1' as const

export const REPORT_METRIC_KEYS = [
  'events', 'window.empty', 'window.incomplete', 'window.cut_short',
  'history.before_start', 'history.starts_late', 'history.outside_current', 'history.rejected', 'history.missing_versions',
  'activity.tasks', 'activity.delivered', 'activity.submissions', 'activity.blocked', 'activity.reopened', 'activity.reworked',
  'activity.replans', 'activity.restores', 'activity.unlinked_tasks', 'activity.unlinked_reopens',
  'audit.pending', 'audit.passed', 'audit.failed', 'qa.attempts', 'qa.passed', 'qa.failed', 'qa.skipped',
  'current.observed_ms', 'current.git_head_48', 'current.plan_revision', 'current.implemented', 'current.verified',
  'current.blocked', 'current.proof', 'current.released', 'current.criteria_bp', 'current.coverage_bp',
  'usage.measured_tokens', 'usage.estimated_tokens', 'usage.document_tokens', 'usage.requests', 'usage.turns',
  'usage.retries', 'usage.tasks', 'usage.receipts', 'usage.unassigned_tokens', 'usage.excluded',
  'usage.measured_tokens.plan', 'usage.measured_tokens.execute', 'usage.measured_tokens.test', 'usage.measured_tokens.audit',
  'usage.measured_tokens.advise', 'usage.measured_tokens.role.plan', 'usage.measured_tokens.role.execute',
  'usage.measured_tokens.role.check', 'usage.measured_tokens.role.advise',
  'usage.estimated_tokens.plan', 'usage.estimated_tokens.execute', 'usage.estimated_tokens.test', 'usage.estimated_tokens.audit',
  'usage.estimated_tokens.advise', 'usage.estimated_tokens.role.plan', 'usage.estimated_tokens.role.execute',
  'usage.estimated_tokens.role.check', 'usage.estimated_tokens.role.advise',
] as const

export type WeeklyReportDocument = {
  schema: typeof REPORT_SCHEMA
  window: ReportWindow
  start_utc: string
  end_utc: string
  as_of: string
  freshness: 'current' | 'stale' | 'unknown'
  empty: boolean
  incomplete: boolean
  status_observed_at: string | null
  observed_git_head: string | null
  metrics: Record<string, Metric>
}

export type ActiveSearchMeta = {
  searched: number
  found: boolean
  earlier: EarlierHistory
  continueStart?: string
}

export function earlierHistoryState(metric: Metric | undefined): EarlierHistory {
  if (!metric) return 'unknown'
  if (metric.state === 'known' && metric.value === 0) return 'none'
  if (metric.value !== null && metric.value > 0) return 'confirmed'
  return 'unknown'
}

const datePattern = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/
const zonePattern = /^[A-Za-z0-9_+-]+(\/[A-Za-z0-9_+-]+)*$/
const formatters = new Map<string, Intl.DateTimeFormat>()

function formatter(timeZone: string) {
  let cached = formatters.get(timeZone)
  if (!cached) {
    cached = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
    formatters.set(timeZone, cached)
  }
  return cached
}

export function validTimeZone(zone: unknown): zone is string {
  if (typeof zone !== 'string' || zone.length === 0 || zone.length > 96 ||
      zone === 'Local' || !zonePattern.test(zone)) return false
  try {
    formatter(zone)
    return true
  } catch {
    return false
  }
}

export function validDate(date: unknown): date is string {
  if (typeof date !== 'string') return false
  const match = datePattern.exec(date)
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const probe = new Date(Date.UTC(year, month - 1, day))
  return probe.getUTCFullYear() === year && probe.getUTCMonth() + 1 === month && probe.getUTCDate() === day
}

function pad2(n: number) {
  return String(n).padStart(2, '0')
}

export function shiftDate(date: string, days: number): string {
  if (!validDate(date)) throw new Error('Invalid calendar date')
  const [year, month, day] = date.split('-').map(Number)
  const shifted = new Date(Date.UTC(year, month - 1, day + days))
  return `${String(shifted.getUTCFullYear()).padStart(4, '0')}-${pad2(shifted.getUTCMonth() + 1)}-${pad2(shifted.getUTCDate())}`
}

function zonedParts(ms: number, timeZone: string) {
  const parts = formatter(timeZone).formatToParts(new Date(ms))
  const values: Record<string, number> = {}
  for (const part of parts) {
    if (part.type !== 'literal') values[part.type] = Number(part.value)
  }
  const hour = values.hour === 24 ? 0 : values.hour
  return {
    year: values.year,
    month: values.month,
    day: values.day,
    hour,
    minute: values.minute,
    second: values.second,
  }
}

function localAsUtcMs(ms: number, timeZone: string) {
  const p = zonedParts(ms, timeZone)
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second)
}

// Resolve local civil midnight in an explicit IANA zone to an exact UTC instant,
// matching Go's time.ParseInLocation across daylight saving transitions.
export function localMidnightUtcMs(date: string, timeZone: string): number | undefined {
  if (!validDate(date) || !validTimeZone(timeZone)) return
  const [year, month, day] = date.split('-').map(Number)
  const target = Date.UTC(year, month - 1, day, 0, 0, 0)
  let guess = target
  for (let i = 0; i < 4; i++) {
    const seen = localAsUtcMs(guess, timeZone)
    const diff = seen - target
    if (diff === 0) break
    guess -= diff
  }
  // If local midnight occurs twice (fall-back), prefer the earlier instant;
  // if midnight is skipped (spring-forward), keep the first valid instant of that date.
  const earlier = guess - 3600_000
  if (localAsUtcMs(earlier, timeZone) === target) return earlier
  const check = zonedParts(guess, timeZone)
  if (check.year === year && check.month === month && check.day === day) return guess
  const later = guess + 3600_000
  const after = zonedParts(later, timeZone)
  if (after.year === year && after.month === month && after.day === day) return later
  return guess
}

export function formatInstant(iso: string): string {
  const parsed = parseInstant(iso)
  if (!parsed) throw new Error('Invalid UTC instant')
  const base = new Date(parsed.seconds).toISOString().slice(0, 19)
  const frac = parsed.nanos.replace(/0+$/, '')
  return frac ? `${base}.${frac}Z` : `${base}Z`
}

export function formatUtcMs(ms: number): string {
  return formatInstant(new Date(ms).toISOString())
}

export function localDateAt(asOf: string | Date, timeZone: string): { date: string; weekday: number } {
  if (!validTimeZone(timeZone)) throw new Error('Invalid time zone')
  const ms = asOf instanceof Date ? asOf.getTime() : Date.parse(asOf)
  if (!Number.isFinite(ms)) throw new Error('Invalid cutoff instant')
  const p = zonedParts(ms, timeZone)
  const date = `${String(p.year).padStart(4, '0')}-${pad2(p.month)}-${pad2(p.day)}`
  const weekday = (new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay() + 6) % 7
  return { date, weekday }
}

// Default to the last complete local Monday-to-Monday week, matching monitor CLI.
export function defaultWeek(asOf: string | Date, timeZone: string): ReportWindow {
  const { date, weekday } = localDateAt(asOf, timeZone)
  const start = shiftDate(date, -weekday - 7)
  return { start, end: shiftDate(start, 7), time_zone: timeZone }
}

export function currentWeek(asOf: string | Date, timeZone: string): ReportWindow {
  const { date, weekday } = localDateAt(asOf, timeZone)
  const start = shiftDate(date, -weekday)
  return { start, end: shiftDate(start, 7), time_zone: timeZone }
}

export function windowBounds(window: ReportWindow): { startMs: number; endMs: number; startUtc: string; endUtc: string } | undefined {
  const startMs = localMidnightUtcMs(window.start, window.time_zone)
  const endMs = localMidnightUtcMs(window.end, window.time_zone)
  if (startMs === undefined || endMs === undefined || startMs >= endMs) return
  return { startMs, endMs, startUtc: formatUtcMs(startMs), endUtc: formatUtcMs(endMs) }
}

export function buildWeeklyReport(reading: ReportReading): WeeklyReportDocument {
  const bounds = windowBounds(reading.window)
  const asOfParsed = parseInstant(reading.asOf)
  if (!bounds || !asOfParsed) throw new Error('Invalid report window or cutoff')
  const metrics: Record<string, Metric> = {}
  for (const name of REPORT_METRIC_KEYS) {
    const item = reading.metrics.get(name)
    if (!item) throw new Error('Missing weekly report metric ' + name)
    metrics[name] = item.state === 'known'
      ? { state: item.state, value: item.value }
      : { state: item.state, value: item.value, reason: item.reason }
  }
  // Older daemons omit these sources. Only accept a complete, fixed group
  // from a newer daemon. Unknown extensions never reach the clipboard.
  for (const prefix of ['core_qa', 'measured_qa']) {
    const fields = ['attempts', 'passed', 'failed', 'skipped']
    if (prefix === 'measured_qa') fields.unshift('runs')
    const names = fields.map((key) => prefix + '.' + key)
    if (names.every((key) => reading.metrics.has(key))) {
      for (const key of names) metrics[key] = reading.metrics.get(key)!
    }
  }
  const emptyMetric = metrics['window.empty']
  const incompleteMetric = metrics['window.incomplete']
  if (emptyMetric.state !== 'known' || (emptyMetric.value !== 0 && emptyMetric.value !== 1) ||
      incompleteMetric.state !== 'known' || (incompleteMetric.value !== 0 && incompleteMetric.value !== 1)) {
    throw new Error('Invalid report interval flags')
  }
  let observedAt: string | null = null
  const observedMetric = metrics['current.observed_ms']
  if (observedMetric.state === 'known' && observedMetric.value !== null) {
    const asOfWholeMs = asOfParsed.seconds + Math.floor(Number(asOfParsed.nanos) / 1_000_000)
    if (observedMetric.value > asOfWholeMs) throw new Error('Status observation exceeds cutoff')
    observedAt = formatUtcMs(observedMetric.value)
  }
  let gitHead: string | null = null
  const headMetric = metrics['current.git_head_48']
  if (headMetric.state === 'known' && headMetric.value !== null) {
    if (headMetric.value >= 281474976710656 || observedAt === null || reading.freshness !== 'current') {
      throw new Error('Invalid observed git head')
    }
    gitHead = headMetric.value.toString(16).padStart(12, '0')
  }
  return {
    schema: REPORT_SCHEMA,
    window: { ...reading.window },
    start_utc: bounds.startUtc,
    end_utc: bounds.endUtc,
    as_of: formatInstant(reading.asOf),
    freshness: reading.freshness,
    empty: emptyMetric.value === 1,
    incomplete: incompleteMetric.value === 1,
    status_observed_at: observedAt,
    observed_git_head: gitHead,
    metrics,
  }
}

function markdownValue(doc: WeeklyReportDocument, key: string): string {
  const q = doc.metrics[key]
  if (!q || q.value === null) {
    const reason = (q?.reason ?? 'not_collected').replaceAll('_', ' ')
    return `unknown (${reason})`
  }
  return q.state === 'partial' ? `${q.value} (partial)` : String(q.value)
}

// Match Monitor CLI Markdown output byte-for-byte for the same validated report.
export function renderWeeklyMarkdown(doc: WeeklyReportDocument): string {
  const v = (key: string) => markdownValue(doc, key)
  const out: string[] = []
  out.push(`# Weekly report\n\n${doc.window.start} to ${doc.window.end} (exclusive) in ${doc.window.time_zone}. Cutoff ${doc.as_of}.\n\n`)
  if (doc.empty) out.push('**Empty interval.** No occurrences were recorded.\n\n')
  if (doc.incomplete) out.push('**Incomplete interval.** Some evidence was unavailable or outside the cutoff.\n\n')
  if (v('window.cut_short') === '1') out.push('The cutoff precedes the end of the interval.\n\n')
  if (v('history.starts_late') === '1') out.push('The available history does not establish a baseline at the start of this interval.\n\n')
  out.push('## Interval activity\n\n')
  out.push('| Measure | Count |\n| --- | ---: |\n')
  const activityRows: [string, string][] = [
    ['Observations', 'events'], ['Distinct tasks touched', 'activity.tasks'], ['Distinct tasks delivered', 'activity.delivered'],
    ['Implementation submissions', 'activity.submissions'], ['Block events', 'activity.blocked'], ['Reopens', 'activity.reopened'],
    ['Distinct tasks reopened after submission', 'activity.reworked'], ['Replans', 'activity.replans'], ['Restorations', 'activity.restores'],
    ['QA attempts', 'qa.attempts'], ['Tests passed', 'qa.passed'], ['Tests failed', 'qa.failed'], ['Tests skipped', 'qa.skipped'],
    ['Audits pending', 'audit.pending'], ['Audits passed', 'audit.passed'], ['Audits failed', 'audit.failed'],
  ]
  for (const [label, key] of activityRows) {
    out.push(`| ${label} | ${v(key)} |\n`)
  }
  out.push('\nDelivery counts distinct tasks submitted for implementation review. Each test attempt retains its own results.\n\n')
  if (doc.metrics['core_qa.attempts']) {
    out.push('## Core test reports\n\nReports linked to the coverage gate at collection time. Each recorded attempt contributes its results.\n\n')
    out.push(`- Attempts ${v('core_qa.attempts')}, passed ${v('core_qa.passed')}, failed ${v('core_qa.failed')}, skipped ${v('core_qa.skipped')}\n\n`)
  }
  if (doc.metrics['measured_qa.attempts']) {
    out.push('## Independent test reports\n\nOnly the highest observed test attempt per run in this interval contributes results. These reports cannot satisfy a gate.\n\n')
    out.push(`- Runs ${v('measured_qa.runs')}, observed attempts ${v('measured_qa.attempts')}, passed ${v('measured_qa.passed')}, failed ${v('measured_qa.failed')}, skipped ${v('measured_qa.skipped')}\n\n`)
  }
  out.push('## Current status\n\n')
  if (doc.status_observed_at === null) {
    out.push('No status was observed by the cutoff.\n\n')
  } else {
    out.push(`Observed ${doc.status_observed_at} (${doc.freshness}) at plan revision ${v('current.plan_revision')}.\n\n`)
  }
  out.push(`- Implemented tasks ${v('current.implemented')}\n- Verified tasks ${v('current.verified')}\n- Currently blocked nodes ${v('current.blocked')}\n`)
  out.push(`- Acceptance criteria in basis points ${v('current.criteria_bp')}\n- Test coverage in basis points ${v('current.coverage_bp')}\n`)
  out.push(`- Current proof ${v('current.proof')}\n- Release ${v('current.released')}\n`)
  if (doc.observed_git_head !== null) {
    out.push(`- Observed Git HEAD \`${doc.observed_git_head}\`. Historical audits do not establish approval for this commit.\n`)
  } else {
    out.push('- Observed Git HEAD unknown\n')
  }
  out.push('\n## Interval usage\n\n')
  out.push('| Group | Measured tokens | Estimated tokens |\n| --- | ---: | ---: |\n')
  const usageGroups = ['', 'plan', 'execute', 'test', 'audit', 'advise', 'role.plan', 'role.execute', 'role.check', 'role.advise']
  for (const key of usageGroups) {
    let label = 'Total'
    let suffix = ''
    if (key !== '') {
      suffix = '.' + key
      label = key.startsWith('role.') ? 'Role ' + key.slice(5) : 'Stage ' + key
    }
    out.push(`| ${label} | ${v('usage.measured_tokens' + suffix)} | ${v('usage.estimated_tokens' + suffix)} |\n`)
  }
  out.push('\nStage and role group the same evidence. Keep estimates and document tokens separate from measurements.\n\n')
  out.push(`- Requests ${v('usage.requests')}, turns ${v('usage.turns')}, retries ${v('usage.retries')}\n`)
  out.push(`- Unassigned measured tokens ${v('usage.unassigned_tokens')}, document tokens ${v('usage.document_tokens')}\n`)
  out.push('\n## Evidence limits\n\n')
  out.push(`- Observations before this interval ${v('history.before_start')}\n`)
  out.push(`- Interval workflow events outside the current history ${v('history.outside_current')}\n`)
  out.push(`- Missing versions in the current history ${v('history.missing_versions')}\n`)
  out.push(`- Unlinked task events ${v('activity.unlinked_tasks')}, reopens without an earlier submission ${v('activity.unlinked_reopens')}\n`)
  out.push(`- Rejected observations in saved history ${v('history.rejected')}, excluded usage observations ${v('usage.excluded')}\n`)
  return out.join('')
}

const reasonLabels: Record<string, string> = {
  unsupported: '不支持',
  not_collected: '未采集',
  no_evidence: '无记录',
  ambiguous: '存在歧义',
  incomplete: '不完整',
  conflict: '存在冲突',
}

function displayMetric(doc: WeeklyReportDocument, key: string): string {
  const q = doc.metrics[key]
  if (!q || q.value === null) {
    const why = q?.reason ? reasonLabels[q.reason] ?? q.reason : '未采集'
    return `未知（${why}）`
  }
  const formatted = q.value.toLocaleString('en-US')
  return q.state === 'partial' ? `${formatted}（部分）` : formatted
}

function displayBasisPoints(doc: WeeklyReportDocument, key: string): string {
  const q = doc.metrics[key]
  if (!q || q.value === null) return displayMetric(doc, key)
  const pct = Number((q.value / 100).toFixed(2)) + '%'
  return q.state === 'partial' ? `${pct}（部分）` : pct
}

function displayFlag(doc: WeeklyReportDocument, key: string): string {
  const q = doc.metrics[key]
  if (!q || q.value === null) return displayMetric(doc, key)
  return q.value === 1 ? '是' : '否'
}

const freshnessLabels = { current: '当前观测', stale: '过期观测', unknown: '时效未知' } as const

export function presentReport(reading: ReportReading, search?: ActiveSearchMeta): WeeklyReport {
  const doc = buildWeeklyReport(reading)
  const markdown = renderWeeklyMarkdown(doc)
  const d = (key: string) => displayMetric(doc, key)
  const cutShort = doc.metrics['window.cut_short'].state === 'known' && doc.metrics['window.cut_short'].value === 1
  const startsLate = doc.metrics['history.starts_late'].state === 'known' && doc.metrics['history.starts_late'].value === 1
  const earlierHistory = earlierHistoryState(doc.metrics['history.before_start'])
  const eventsCount = doc.metrics.events.value ?? 0
  const delivered = doc.metrics['activity.delivered'].value
  const blocked = doc.metrics['activity.blocked'].value ?? 0
  const reworked = doc.metrics['activity.reworked'].value ?? 0
  const tests: ReportSection[] = []
  const failures: string[] = []
  for (const [prefix, name] of [['qa', 'CI 测试'], ['core_qa', '门槛关联测试'], ['measured_qa', '独立测试']]) {
    const result = (key: string) => d(prefix + '.' + key)
    if (doc.metrics[prefix + '.attempts']?.value == null && doc.metrics[prefix + '.failed']?.value == null) continue
    const independent = prefix === 'measured_qa'
    const rows: [string, string][] = []
    if (independent) rows.push(['运行 / 观测到的尝试', result('runs') + ' / ' + result('attempts')])
    else rows.push(['测试尝试', result('attempts')])
    rows.push([independent ? '各运行末次通过 / 失败 / 跳过' : '通过 / 失败 / 跳过',
      ['passed', 'failed', 'skipped'].map(result).join(' / ')])
    tests.push({ title: independent ? '独立测试 · 不计入验收' : name, rows })
    if ((doc.metrics[prefix + '.failed'].value ?? 0) > 0) failures.push(name + '失败 ' + result('failed'))
  }
  const auditFailed = doc.metrics['audit.failed'].value ?? 0

  let searchNotice: string | undefined
  let continueActiveStart: string | undefined
  if (search) {
    if (search.found) {
      searchNotice = `已定位到最近活跃周（共检查 ${search.searched} 周）`
    } else if (search.earlier === 'none') {
      searchNotice = `已确认更早无已记录事件（已检查 ${search.searched} 周）`
    } else if (search.earlier === 'confirmed') {
      searchNotice = `已达单次回查上限（${search.searched} 周无活动），已确认更早仍有历史记录，可继续向前查找或手动选择日期`
      continueActiveStart = search.continueStart
    } else {
      searchNotice = `已达单次回查上限（${search.searched} 周无活动），更早历史是否存在尚未确认，可继续向前查找或手动选择日期`
      continueActiveStart = search.continueStart
    }
  }

  let caption = '历史周报'
  let headline = `已记录 ${eventsCount.toLocaleString('en-US')} 条事件`
  let note = '按所选时区自然日统计区间活动，与实时状态独立。'
  let emphasis: 'normal' | 'attention' = 'normal'

  if (doc.empty) {
    caption = '历史周报 · 空周'
    headline = '本周无历史记录'
    note = earlierHistory === 'confirmed'
      ? '该区间没有观测记录，已确认区间之前存在历史数据，可点击「最近活跃周」定位。'
      : earlierHistory === 'none'
        ? '该区间没有观测记录，且已确认更早无已记录事件。'
        : '该区间没有观测记录，更早是否存在历史记录尚未确认。'
    emphasis = 'normal'
  } else if (doc.incomplete) {
    caption = '历史周报 · 部分数据'
    headline = delivered == null ? `区间观测 ${eventsCount.toLocaleString('en-US')} 条` : `交付 ${d('activity.delivered')} 项任务`
    const reasons: string[] = []
    if (cutShort) reasons.push('截止时刻早于区间结束')
    if (startsLate) reasons.push('可用历史晚于区间起点')
    if (doc.freshness !== 'current') reasons.push('状态观测非当前')
    if (doc.metrics['usage.measured_tokens'].state !== 'known') reasons.push('用量记录不完整')
    note = reasons.length ? `部分证据缺失：${reasons.join('；')}。` : '部分证据未采集或存在缺口，数值按服务端状态标注。'
    emphasis = 'attention'
  } else {
    headline = delivered == null ? `区间观测 ${eventsCount.toLocaleString('en-US')} 条` : `交付 ${d('activity.delivered')} 项任务`
    if (blocked > 0 || reworked > 0 || failures.length || auditFailed > 0) {
      emphasis = 'attention'
      note = [`阻塞 ${d('activity.blocked')}`, `返工 ${d('activity.reworked')}`, ...failures, `审计失败 ${d('audit.failed')}`].join(' · ')
    }
  }

  const activity: ReportSection[] = [
    {
      title: '交付与活动',
      rows: [
        ['全部来源的区间事件', d('events')],
        ['触及任务（去重）', d('activity.tasks')],
        ['已交付任务（去重）', d('activity.delivered')],
        ['实现提交次数', d('activity.submissions')],
      ],
    },
    {
      title: '风险与返工',
      rows: [
        ['阻塞事件', d('activity.blocked')],
        ['重新打开次数', d('activity.reopened')],
        ['提交后返工任务', d('activity.reworked')],
        ['重新规划 / 恢复', `${d('activity.replans')} / ${d('activity.restores')}`],
      ],
    },
    ...tests,
    {
      title: 'QA 与历史审计',
      rows: [
        ...(!tests.length ? [['测试报告', '本周未采集'] as [string, string]] : []),
        ['审计通过 / 失败 / 待定', `${d('audit.passed')} / ${d('audit.failed')} / ${d('audit.pending')}`],
      ],
    },
    {
      title: 'Token 完整度与区间用量',
      rows: [
        ['实测 Token', d('usage.measured_tokens')],
        ['估算 Token', d('usage.estimated_tokens')],
        ['文档 Token', d('usage.document_tokens')],
        ['未归因实测 Token', d('usage.unassigned_tokens')],
        ['请求 / 轮次 / 重试', `${d('usage.requests')} / ${d('usage.turns')} / ${d('usage.retries')}`],
      ],
    },
  ]

  const stageLines: [string, string][] = [
    ['规划（实测 / 估算）', `${d('usage.measured_tokens.plan')} / ${d('usage.estimated_tokens.plan')}`],
    ['执行（实测 / 估算）', `${d('usage.measured_tokens.execute')} / ${d('usage.estimated_tokens.execute')}`],
    ['测试（实测 / 估算）', `${d('usage.measured_tokens.test')} / ${d('usage.estimated_tokens.test')}`],
    ['审计（实测 / 估算）', `${d('usage.measured_tokens.audit')} / ${d('usage.estimated_tokens.audit')}`],
    ['建议（实测 / 估算）', `${d('usage.measured_tokens.advise')} / ${d('usage.estimated_tokens.advise')}`],
  ]
  const roleLines: [string, string][] = [
    ['规划角色（实测 / 估算）', `${d('usage.measured_tokens.role.plan')} / ${d('usage.estimated_tokens.role.plan')}`],
    ['执行角色（实测 / 估算）', `${d('usage.measured_tokens.role.execute')} / ${d('usage.estimated_tokens.role.execute')}`],
    ['核查角色（实测 / 估算）', `${d('usage.measured_tokens.role.check')} / ${d('usage.estimated_tokens.role.check')}`],
    ['建议角色（实测 / 估算）', `${d('usage.measured_tokens.role.advise')} / ${d('usage.estimated_tokens.role.advise')}`],
    ['任务 / 回执', `${d('usage.tasks')} / ${d('usage.receipts')}`],
  ]
  const limitLines: [string, string][] = [
    ['区间前观测数', d('history.before_start')],
    ['当前链外工作流事件', d('history.outside_current')],
    ['当前历史缺失版本', d('history.missing_versions')],
    ['未关联任务 / 未关联重开', `${d('activity.unlinked_tasks')} / ${d('activity.unlinked_reopens')}`],
    ['历史被拒记录 / 排除用量', `${d('history.rejected')} / ${d('usage.excluded')}`],
    ['截止早于区间结束', cutShort ? '是' : '否'],
    ['历史起点晚于区间开始', startsLate ? '是' : '否'],
  ]

  const disclosures: Disclosure[] = [
    { key: 'stages', title: '按阶段与角色用量', hint: d('usage.measured_tokens'), lines: [...stageLines, ...roleLines] },
    { key: 'limits', title: '证据边界与缺口', hint: doc.incomplete ? '存在缺口' : '完整', lines: limitLines },
  ]

  const revisionMetric = doc.metrics['current.plan_revision']
  const revision = revisionMetric.value == null ? displayMetric(doc, 'current.plan_revision') : 'R' + revisionMetric.value

  return {
    start: doc.window.start,
    end: doc.window.end,
    timeZone: doc.window.time_zone,
    startUtc: doc.start_utc,
    endUtc: doc.end_utc,
    asOf: doc.as_of,
    freshness: doc.freshness,
    empty: doc.empty,
    incomplete: doc.incomplete,
    cutShort,
    startsLate,
    earlierHistory,
    continueActiveStart,
    searchNotice,
    caption,
    headline,
    note,
    emphasis,
    activity,
    status: {
      observed: doc.status_observed_at ?? '截至截点无状态观测',
      freshness: freshnessLabels[doc.freshness],
      revision,
      gitHead: doc.observed_git_head,
      rows: [
        ['计划修订', revision],
        ['已实现 / 已验证', `${d('current.implemented')} / ${d('current.verified')}`],
        ['当时阻塞节点', d('current.blocked')],
        ['验收条件覆盖', displayBasisPoints(doc, 'current.criteria_bp')],
        ['测试行覆盖率', displayBasisPoints(doc, 'current.coverage_bp')],
        ['当前证明 / 发布', `${displayFlag(doc, 'current.proof')} / ${displayFlag(doc, 'current.released')}`],
      ],
    },
    disclosures,
    markdown,
  }
}
