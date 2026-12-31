import { locale, t } from './i18n.ts'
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

function reasonLabel(reason?: string) {
  switch (reason) {
    case 'unsupported': return t('未対応', 'unsupported')
    case 'no_evidence': return t('記録なし', 'no records')
    case 'ambiguous': return t('特定できません', 'ambiguous')
    case 'incomplete': return t('データ不足', 'incomplete data')
    case 'conflict': return t('記録が一致しません', 'conflicting records')
    default: return t('未収集', 'not collected')
  }
}

function qualify(value: string, metric: Metric) {
  return metric.state === 'partial' ? t(`${value}（一部）`, `${value} (partial)`) : value
}

function displayMetric(doc: WeeklyReportDocument, key: string): string {
  const q = doc.metrics[key]
  if (!q || q.value === null) {
    const why = reasonLabel(q?.reason)
    return t(`不明（${why}）`, `Unknown (${why})`)
  }
  return qualify(q.value.toLocaleString(locale()), q)
}

function displayBasisPoints(doc: WeeklyReportDocument, key: string): string {
  const q = doc.metrics[key]
  if (!q || q.value === null) return displayMetric(doc, key)
  return qualify(Number((q.value / 100).toFixed(2)) + '%', q)
}

function yesNo(flag: boolean) {
  return flag ? t('はい', 'Yes') : t('いいえ', 'No')
}

function displayFlag(doc: WeeklyReportDocument, key: string): string {
  const q = doc.metrics[key]
  if (!q || q.value === null) return displayMetric(doc, key)
  return yesNo(q.value === 1)
}

function freshnessLabel(freshness: WeeklyReportDocument['freshness']) {
  if (freshness === 'current') return t('最新', 'Current')
  if (freshness === 'stale') return t('期限切れ', 'Out of date')
  return t('鮮度不明', 'Freshness unknown')
}

function searchMessage(search: ActiveSearchMeta) {
  const n = search.searched
  const weeks = `${n} ${n === 1 ? 'week' : 'weeks'}`
  if (search.found) {
    return t(`${n}週間を確認し、直近で活動があった週を表示しています。`,
      `Showing the latest active week after checking ${weeks}.`)
  }
  if (search.earlier === 'none') {
    return t(`${n}週間を確認しました。それより前の記録はありません。`,
      `Checked ${weeks}. There are no earlier records.`)
  }
  const earlier = search.earlier === 'confirmed'
    ? t('さらに前の記録があります。', 'Earlier records exist.')
    : t('さらに前の記録があるかは未確認です。', 'Earlier records may exist.')
  return t(`検索上限の${n}週間に活動はありません。${earlier}さらにさかのぼるか、開始日を指定してください。`,
    `No activity in the ${weeks} checked. ${earlier} Search further back or select a start date.`)
}

function reportHeadline(doc: WeeklyReportDocument) {
  const delivered = doc.metrics['activity.delivered']
  if (delivered.value !== null) {
    const n = delivered.value.toLocaleString(locale())
    return qualify(t(`${n}件のタスクを提出`, `${n} ${delivered.value === 1 ? 'task' : 'tasks'} delivered`), delivered)
  }
  const events = doc.metrics.events
  if (events.value === null) return t('イベント数は不明です', 'Event count unknown')
  const n = events.value.toLocaleString(locale())
  return qualify(t(`${n}件のイベントを記録`, `${n} ${events.value === 1 ? 'event' : 'events'} recorded`), events)
}

export function presentReport(reading: ReportReading, search?: ActiveSearchMeta): WeeklyReport {
  const doc = buildWeeklyReport(reading)
  const markdown = renderWeeklyMarkdown(doc)
  const d = (key: string) => displayMetric(doc, key)
  const cutShort = doc.metrics['window.cut_short'].state === 'known' && doc.metrics['window.cut_short'].value === 1
  const startsLate = doc.metrics['history.starts_late'].state === 'known' && doc.metrics['history.starts_late'].value === 1
  const earlierHistory = earlierHistoryState(doc.metrics['history.before_start'])
  const blocked = doc.metrics['activity.blocked'].value ?? 0
  const reworked = doc.metrics['activity.reworked'].value ?? 0
  const tests: ReportSection[] = []
  const failures: string[] = []
  for (const [prefix, name] of [
    ['qa', t('CI テスト', 'CI tests')],
    ['core_qa', t('カバレッジゲートのテスト', 'Coverage gate tests')],
    ['measured_qa', t('独立テスト', 'Independent tests')],
  ]) {
    const result = (key: string) => d(prefix + '.' + key)
    if (doc.metrics[prefix + '.attempts']?.value == null && doc.metrics[prefix + '.failed']?.value == null) continue
    const independent = prefix === 'measured_qa'
    const rows: [string, string][] = []
    if (independent) rows.push([t('実行数 / 記録された試行数', 'Runs / observed attempts'), result('runs') + ' / ' + result('attempts')])
    else rows.push([t('試行回数', 'Test attempts'), result('attempts')])
    rows.push([independent
      ? t('各実行の最終結果（成功 / 失敗 / スキップ）', 'Last attempt per run (passed / failed / skipped)')
      : t('成功 / 失敗 / スキップ', 'Passed / failed / skipped'),
      ['passed', 'failed', 'skipped'].map(result).join(' / ')])
    tests.push({ title: independent ? t('独立テスト（受け入れ判定の対象外）', 'Independent tests · Excluded from acceptance') : name, rows })
    if ((doc.metrics[prefix + '.failed'].value ?? 0) > 0) {
      failures.push(t(`${name}の失敗 ${result('failed')}`, `${name} failed ${result('failed')}`))
    }
  }
  const auditFailed = doc.metrics['audit.failed'].value ?? 0

  const searchNotice = search && searchMessage(search)
  const continueActiveStart = search && !search.found && search.earlier !== 'none' ? search.continueStart : undefined

  let caption = t('週報', 'Weekly')
  let headline = reportHeadline(doc)
  let note = t('選択したタイムゾーンの日付で集計しています。現在の状態とは別に表示します。',
    'Activity follows the selected time zone. Live status is shown separately.')
  let emphasis: 'normal' | 'attention' = 'normal'

  if (doc.empty) {
    caption = t('週報 · 記録なし', 'Weekly · No records')
    headline = t('この週の記録はありません', 'No records this week')
    note = earlierHistory === 'confirmed'
      ? t('この期間より前の記録があります。「直近の活動週」で確認できます。',
        'Earlier records are available. Select “Last active week” to find them.')
      : earlierHistory === 'none'
        ? t('この期間より前の記録もありません。', 'There are no earlier records either.')
        : t('この期間より前の記録があるかは未確認です。', 'Earlier records may exist.')
  } else if (doc.incomplete) {
    caption = t('週報 · 一部のデータのみ', 'Weekly · Partial data')
    const reasons: string[] = []
    if (cutShort) reasons.push(t('集計時点で対象期間が終了していません。', 'The cutoff falls before the end of the period.'))
    if (startsLate) reasons.push(t('記録は期間の途中からです。', 'Records start partway through the period.'))
    if (doc.freshness !== 'current') reasons.push(t('最新の状態は未確認です。', 'Current status is unconfirmed.'))
    if (doc.metrics['usage.measured_tokens'].state !== 'known') reasons.push(t('使用量の記録が不完全です。', 'Usage records are incomplete.'))
    note = reasons.length ? reasons.join(t('', ' ')) : t('一部の記録が不足しています。各項目の注記をご確認ください。',
      'Some records are missing. See the notes in each section.')
    emphasis = 'attention'
  } else if (blocked > 0 || reworked > 0 || failures.length || auditFailed > 0) {
    emphasis = 'attention'
    note = [
      t('ブロック', 'Blocks') + ' ' + d('activity.blocked'),
      t('手戻り', 'Rework') + ' ' + d('activity.reworked'),
      ...failures,
      t('監査の失敗', 'Failed audits') + ' ' + d('audit.failed'),
    ].join(' · ')
  }

  const activity: ReportSection[] = [
    {
      title: t('提出と活動', 'Delivery and activity'),
      rows: [
        [t('全ソースのイベント', 'Events from all sources'), d('events')],
        [t('作業したタスク（重複なし）', 'Distinct tasks touched'), d('activity.tasks')],
        [t('提出したタスク（重複なし）', 'Distinct tasks delivered'), d('activity.delivered')],
        [t('実装の提出回数', 'Implementation submissions'), d('activity.submissions')],
      ],
    },
    {
      title: t('リスクと手戻り', 'Risk and rework'),
      rows: [
        [t('ブロックの発生回数', 'Block events'), d('activity.blocked')],
        [t('再オープン回数', 'Reopens'), d('activity.reopened')],
        [t('提出後に手戻りが発生したタスク', 'Tasks reworked after submission'), d('activity.reworked')],
        [t('再計画 / 復元', 'Replans / restores'), `${d('activity.replans')} / ${d('activity.restores')}`],
      ],
    },
    ...tests,
    {
      title: t('QA と監査履歴', 'QA and audit history'),
      rows: [
        ...(!tests.length ? [[t('テストレポート', 'Test reports'), t('この週は未収集', 'None collected this week')] as [string, string]] : []),
        [t('監査の合格 / 不合格 / 保留', 'Audits passed / failed / pending'), `${d('audit.passed')} / ${d('audit.failed')} / ${d('audit.pending')}`],
      ],
    },
    {
      title: t('期間中のトークン使用量', 'Token usage for the period'),
      rows: [
        [t('実測トークン', 'Measured tokens'), d('usage.measured_tokens')],
        [t('推定トークン', 'Estimated tokens'), d('usage.estimated_tokens')],
        [t('文書のトークン', 'Document tokens'), d('usage.document_tokens')],
        [t('割り当て先が不明な実測トークン', 'Unassigned measured tokens'), d('usage.unassigned_tokens')],
        [t('リクエスト / ターン / 再試行', 'Requests / turns / retries'), `${d('usage.requests')} / ${d('usage.turns')} / ${d('usage.retries')}`],
      ],
    },
  ]

  const usageLine = (name: string, key: string): [string, string] => [
    name + t('（実測 / 推定）', ' (measured / estimated)'),
    `${d('usage.measured_tokens.' + key)} / ${d('usage.estimated_tokens.' + key)}`,
  ]
  const stageLines: [string, string][] = [
    usageLine(t('計画', 'Planning'), 'plan'),
    usageLine(t('実行', 'Execution'), 'execute'),
    usageLine(t('テスト', 'Testing'), 'test'),
    usageLine(t('監査', 'Audit'), 'audit'),
    usageLine(t('助言', 'Advice'), 'advise'),
  ]
  const roleLines: [string, string][] = [
    usageLine(t('計画担当', 'Planner'), 'role.plan'),
    usageLine(t('実行担当', 'Executor'), 'role.execute'),
    usageLine(t('確認担当', 'Reviewer'), 'role.check'),
    usageLine(t('助言担当', 'Advisor'), 'role.advise'),
    [t('タスク / 受領記録', 'Tasks / receipts'), `${d('usage.tasks')} / ${d('usage.receipts')}`],
  ]
  const limitLines: [string, string][] = [
    [t('期間開始前の記録', 'Records before this period'), d('history.before_start')],
    [t('現在の履歴に含まれないイベント', 'Workflow events outside current history'), d('history.outside_current')],
    [t('現在の履歴で欠けているバージョン', 'Missing versions in current history'), d('history.missing_versions')],
    [t('未関連のタスク / 再オープン', 'Unlinked tasks / reopens'), `${d('activity.unlinked_tasks')} / ${d('activity.unlinked_reopens')}`],
    [t('除外した履歴 / 使用量の記録', 'Rejected records / excluded usage'), `${d('history.rejected')} / ${d('usage.excluded')}`],
    [t('期間終了前に集計', 'Cutoff before period end'), yesNo(cutShort)],
    [t('期間の途中から記録', 'History starts late'), yesNo(startsLate)],
  ]

  const disclosures: Disclosure[] = [
    { key: 'stages', title: t('段階別・役割別の使用量', 'Usage by stage and role'), hint: d('usage.measured_tokens'), lines: [...stageLines, ...roleLines] },
    { key: 'limits', title: t('記録の範囲と欠落', 'Coverage and gaps in records'),
      hint: doc.incomplete ? t('一部欠落', 'Gaps') : t('欠落なし', 'Complete'), lines: limitLines },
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
      observed: doc.status_observed_at ?? t('集計時点までの記録なし', 'No status recorded by the cutoff'),
      freshness: freshnessLabel(doc.freshness),
      revision,
      gitHead: doc.observed_git_head,
      rows: [
        [t('計画のリビジョン', 'Plan revision'), revision],
        [t('実装済み / 検証済み', 'Implemented / verified'), `${d('current.implemented')} / ${d('current.verified')}`],
        [t('ブロック中のノード', 'Blocked nodes'), d('current.blocked')],
        [t('受け入れ条件の設定率', 'Acceptance criteria coverage'), displayBasisPoints(doc, 'current.criteria_bp')],
        [t('行カバレッジ', 'Line coverage'), displayBasisPoints(doc, 'current.coverage_bp')],
        [t('現在の証拠 / リリース', 'Current proof / release'), `${displayFlag(doc, 'current.proof')} / ${displayFlag(doc, 'current.released')}`],
      ],
    },
    disclosures,
    markdown,
  }
}
