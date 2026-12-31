import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { chromium } from 'playwright'
import axe from 'axe-core'
import {
  buildWeeklyReport,
  defaultWeek,
  presentReport,
  renderWeeklyMarkdown,
  REPORT_METRIC_KEYS,
  validTimeZone,
  windowBounds,
} from '../dist/plugin/src/report.ts'
import { response } from '../dist/plugin/src/protocol.ts'
import { withLocale } from '../dist/plugin/src/i18n.ts'
import { sampleReportReading, simulated } from '../dev/sample.ts'
import { mount } from '../dev/host.mjs'
import { service } from './service.mjs'

const screenshots = process.env.SCREENSHOTS
if (screenshots) mkdirSync(screenshots, { recursive: true })

function wireMetrics(reading) {
  return Object.fromEntries([...reading.metrics].map(([k, m]) => [k, m.state === 'known' ? { state: m.state, value: m.value } : m]))
}

// Golden Markdown matching Monitor CLI testdata/weekly/week.expected.md byte-for-byte.
const goldenNewYorkMarkdown = [
  '# Weekly report',
  '',
  '2026-03-02 to 2026-03-09 (exclusive) in America/New_York. Cutoff 2026-03-09T05:00:00Z.',
  '',
  '## Interval activity',
  '',
  '| Measure | Count |',
  '| --- | ---: |',
  '| Observations | 19 |',
  '| Distinct tasks touched | 3 |',
  '| Distinct tasks delivered | 2 |',
  '| Implementation submissions | 3 |',
  '| Block events | 1 |',
  '| Reopens | 1 |',
  '| Distinct tasks reopened after submission | 1 |',
  '| Replans | 1 |',
  '| Restorations | 1 |',
  '| QA attempts | 2 |',
  '| Tests passed | 2 |',
  '| Tests failed | 1 |',
  '| Tests skipped | 1 |',
  '| Audits pending | 1 |',
  '| Audits passed | 1 |',
  '| Audits failed | 1 |',
  '',
  'Delivery counts distinct tasks submitted for implementation review. Each test attempt retains its own results.',
  '',
  '## Current status',
  '',
  'Observed 2026-03-09T04:05:00Z (current) at plan revision 2.',
  '',
  '- Implemented tasks 1',
  '- Verified tasks 0',
  '- Currently blocked nodes 1',
  '- Acceptance criteria in basis points 7500',
  '- Test coverage in basis points unknown (not collected)',
  '- Current proof unknown (not collected)',
  '- Release unknown (not collected)',
  '- Observed Git HEAD `000abc012def`. Historical audits do not establish approval for this commit.',
  '',
  '## Interval usage',
  '',
  '| Group | Measured tokens | Estimated tokens |',
  '| --- | ---: | ---: |',
  '| Total | 140 | 120 |',
  '| Stage plan | unknown (no evidence) | unknown (no evidence) |',
  '| Stage execute | unknown (no evidence) | unknown (no evidence) |',
  '| Stage test | 140 | 120 |',
  '| Stage audit | unknown (no evidence) | unknown (no evidence) |',
  '| Stage advise | unknown (no evidence) | unknown (no evidence) |',
  '| Role plan | unknown (no evidence) | unknown (no evidence) |',
  '| Role execute | unknown (no evidence) | unknown (no evidence) |',
  '| Role check | 140 | 120 |',
  '| Role advise | unknown (no evidence) | unknown (no evidence) |',
  '',
  'Stage and role group the same evidence. Keep estimates and document tokens separate from measurements.',
  '',
  '- Requests 2, turns 1, retries unknown (incomplete)',
  '- Unassigned measured tokens unknown (no evidence), document tokens unknown (no evidence)',
  '',
  '## Evidence limits',
  '',
  '- Observations before this interval 1',
  '- Interval workflow events outside the current history 1',
  '- Missing versions in the current history 0',
  '- Unlinked task events 0, reopens without an earlier submission 0',
  '- Rejected observations in saved history 0, excluded usage observations 0',
].join('\n') + '\n'

test('DST calendar boundaries, weekly report JSON semantics and Markdown match Monitor CLI', () => {
  assert.deepEqual(defaultWeek('2026-03-09T03:59:59Z', 'America/New_York'), {
    start: '2026-02-23', end: '2026-03-02', time_zone: 'America/New_York',
  })
  assert.deepEqual(defaultWeek('2026-03-09T04:00:00Z', 'America/New_York'), {
    start: '2026-03-02', end: '2026-03-09', time_zone: 'America/New_York',
  })
  assert.deepEqual(defaultWeek('2026-11-02T05:00:00Z', 'America/New_York'), {
    start: '2026-10-26', end: '2026-11-02', time_zone: 'America/New_York',
  })
  const spring = windowBounds({ start: '2026-03-02', end: '2026-03-09', time_zone: 'America/New_York' })
  assert.deepEqual({ startUtc: spring.startUtc, endUtc: spring.endUtc }, {
    startUtc: '2026-03-02T05:00:00Z', endUtc: '2026-03-09T04:00:00Z',
  })
  assert.equal((spring.endMs - spring.startMs) / 3600_000, 167)
  const autumn = windowBounds({ start: '2026-10-26', end: '2026-11-02', time_zone: 'America/New_York' })
  assert.deepEqual({ startUtc: autumn.startUtc, endUtc: autumn.endUtc }, {
    startUtc: '2026-10-26T04:00:00Z', endUtc: '2026-11-02T05:00:00Z',
  })
  assert.equal((autumn.endMs - autumn.startMs) / 3600_000, 169)
  assert.equal(validTimeZone('Local'), false)
  assert.equal(validTimeZone('Bad/Zone'), false)
  assert.equal(windowBounds({ start: '2026-02-31', end: '2026-03-07', time_zone: 'UTC' }), undefined)
  assert.equal(windowBounds({ start: '2026-03-09', end: '2026-03-09', time_zone: 'UTC' }), undefined)

  const reading = sampleReportReading({ asOf: '2026-03-09T05:00:00.000Z' })
  reading.metrics.set('future.private_metric', { state: 'known', value: 999 })
  const doc = buildWeeklyReport(reading)
  assert.equal(doc.schema, 'monitor-weekly-report-v1')
  assert.equal(Object.keys(doc.metrics).length, 64)
  assert.equal(REPORT_METRIC_KEYS.length, 64)
  assert.equal(doc.start_utc, '2026-03-02T05:00:00Z')
  assert.equal(doc.end_utc, '2026-03-09T04:00:00Z')
  assert.equal(doc.as_of, '2026-03-09T05:00:00Z')
  assert.equal(doc.status_observed_at, '2026-03-09T04:05:00Z')
  assert.equal(doc.observed_git_head, '000abc012def')
  assert.equal(doc.empty, false)
  assert.equal(doc.incomplete, false)
  assert.equal('future.private_metric' in doc.metrics, false)

  const md = renderWeeklyMarkdown(doc)
  assert.equal(md, goldenNewYorkMarkdown)
  assert.doesNotMatch(md, /worktree_id|cursor|\/Users\/|\/home\/|session-|PRIVATE/)

  const extended = sampleReportReading()
  for (const [key, value] of Object.entries({
    'core_qa.attempts': 2, 'core_qa.passed': 12, 'core_qa.failed': 1, 'core_qa.skipped': 1,
    'measured_qa.runs': 1, 'measured_qa.attempts': 3, 'measured_qa.passed': 14, 'measured_qa.failed': 0,
    'measured_qa.skipped': 0, 'measured_qa.private': 99123,
  })) extended.metrics.set(key, { state: 'known', value })
  const combined = presentReport(extended)
  assert.match(combined.markdown, /## Core test reports[\s\S]*Attempts 2, passed 12, failed 1, skipped 1\n\n## Independent test reports[\s\S]*Runs 1, observed attempts 3, passed 14, failed 0, skipped 0\n\n## Current status/)
  assert.doesNotMatch(combined.markdown, /99123/)
  assert.equal(combined.activity.find((s) => s.title === 'カバレッジゲートのテスト').rows[1][1], '12 / 1 / 1')
  assert.equal(combined.activity.find((s) => s.title === '独立テスト（受け入れ判定の対象外）').rows[1][1], '14 / 0 / 0')
  const english = withLocale('en', () => presentReport(extended, { searched: 1, found: true, earlier: 'none' }))
  assert.equal(english.caption, 'Weekly')
  assert.equal(english.headline, '2 tasks delivered')
  assert.match(english.searchNotice, /after checking 1 week\./)
  assert.equal(english.activity.find(s => s.title === 'Coverage gate tests').rows[1][1], '12 / 1 / 1')
  assert.equal(english.activity.find(s => s.title.startsWith('Independent tests')).rows[1][1], '14 / 0 / 0')
  assert.equal(english.status.freshness, 'Current')
  assert.equal(english.status.rows[4][1], 'Unknown (not collected)')
  assert.equal(english.markdown, combined.markdown)
  assert.equal(presentReport(extended).caption, '週報')
  for (const field of ['attempts', 'passed', 'failed', 'skipped'])
    extended.metrics.set('qa.' + field, { state: 'unavailable', value: null, reason: 'not_collected' })
  assert.ok(!presentReport(extended).activity.some((s) => s.title === 'CI テスト'))
  extended.metrics.delete('measured_qa.failed')
  assert.doesNotMatch(presentReport(extended).markdown, /Independent test reports/)

  // Quiet week + partial telemetry + unknown freshness projections.
  const quiet = presentReport(sampleReportReading(
    { freshness: 'unknown', asOf: '2026-03-16T05:00:00Z', window: { start: '2026-03-09', end: '2026-03-16', time_zone: 'America/New_York' } },
    {
      events: { state: 'known', value: 0 },
      'window.empty': { state: 'known', value: 1 },
      'window.incomplete': { state: 'known', value: 1 },
      'window.cut_short': { state: 'known', value: 1 },
      'history.starts_late': { state: 'known', value: 1 },
      'history.before_start': { state: 'known', value: 12 },
      'current.observed_ms': { state: 'unavailable', value: null, reason: 'not_collected' },
      'current.git_head_48': { state: 'unavailable', value: null, reason: 'not_collected' },
      'usage.measured_tokens': { state: 'partial', value: 40, reason: 'incomplete' },
    },
  ))
  assert.equal(quiet.empty, true)
  assert.equal(quiet.incomplete, true)
  assert.equal(quiet.earlierHistory, 'confirmed')
  assert.equal(quiet.status.gitHead, null)
  assert.equal(quiet.status.freshness, '鮮度不明')
  assert.equal(quiet.disclosures[0].hint, '40（一部）')
  const unknownEarlier = presentReport(sampleReportReading(
    { asOf: '2026-03-16T05:00:00Z', window: { start: '2026-03-09', end: '2026-03-16', time_zone: 'America/New_York' } },
    {
      events: { state: 'known', value: 0 },
      'window.empty': { state: 'known', value: 1 },
      'history.before_start': { state: 'unavailable', value: null, reason: 'incomplete' },
    },
  ), { searched: 26, found: false, earlier: 'unknown', continueStart: '2025-09-08' })
  assert.equal(unknownEarlier.earlierHistory, 'unknown')
  assert.equal(unknownEarlier.continueActiveStart, '2025-09-08')
  assert.match(unknownEarlier.searchNotice, /未確認/)
  const noEarlier = presentReport(sampleReportReading(
    { asOf: '2026-03-16T05:00:00Z', window: { start: '2026-03-09', end: '2026-03-16', time_zone: 'America/New_York' } },
    {
      events: { state: 'known', value: 0 },
      'window.empty': { state: 'known', value: 1 },
      'history.before_start': { state: 'known', value: 0 },
    },
  ), { searched: 1, found: false, earlier: 'none' })
  assert.equal(noEarlier.earlierHistory, 'none')
  assert.equal(noEarlier.continueActiveStart, undefined)
  assert.match(noEarlier.searchNotice, /それより前の記録はありません/)
  assert.match(quiet.markdown, /\*\*Empty interval\.\*\*/)
  assert.match(quiet.markdown, /\*\*Incomplete interval\.\*\*/)
  assert.match(quiet.markdown, /The cutoff precedes the end of the interval\./)
  assert.match(quiet.markdown, /does not establish a baseline/)
  assert.match(quiet.markdown, /No status was observed by the cutoff\./)
  assert.match(quiet.markdown, /40 \(partial\)/)

  // Protocol rejects report responses containing insights or missing fields.
  assert.throws(() => response({
    jsonrpc: '2.0', id: '1', result: {
      kind: 'report', worktree_id: 'wt_a', cursor: 'c1', as_of: '2026-03-09T05:00:00Z',
      freshness: 'current', window: { start: '2026-03-02', end: '2026-03-09', time_zone: 'America/New_York' },
      metrics: { events: { state: 'known', value: 0 } }, insights: { plan: 'PLAN-1' },
    },
  }, '1', 'report', 'wt_a'))
})

test('worker monitor.report handles active-week lookup, expired snapshots, unsupported peers and stale cancellation', async t => {
  const s = await service(t)
  const helloReport = async (caps = ['snapshot', 'subscribe', 'report', 'cancel']) => {
    const req = await s.take('hello', { major: 1, minor: 1 })
    s.reply(req, { kind: 'hello', major: 1, minor: 1, capabilities: caps })
    return req.socket
  }

  // 1. Standard window read with fractional .000Z normalized to Z by service.
  const first = s.host.request('readReport', {
    mode: 'window', timeZone: 'America/New_York', start: '2026-03-02', end: '2026-03-09', asOf: '2026-03-09T05:00:00.000Z',
  })
  await helloReport()
  const req1 = await s.take('report')
  assert.deepEqual(req1.params, {
    worktree_id: 'wt_a',
    as_of: '2026-03-09T05:00:00Z',
    window: { start: '2026-03-02', end: '2026-03-09', time_zone: 'America/New_York' },
  })
  const golden = sampleReportReading()
  s.reply(req1, {
    kind: 'report', worktree_id: 'wt_a', cursor: 'r1', as_of: '2026-03-09T05:00:00Z',
    freshness: 'current', window: req1.params.window, metrics: wireMetrics(golden),
  })
  const out1 = await first
  assert.equal(out1.kind, 'report')
  assert.equal(out1.report.markdown, goldenNewYorkMarkdown)
  assert.equal(out1.report.caption, '週報')
  assert.doesNotMatch(JSON.stringify(out1), /wt_a|host-a|session-|private|r1/)

  // 2. Active-week bounded search skips quiet weeks and stops on first active week.
  const activeReq = s.host.request('readReport', {
    mode: 'active', timeZone: 'America/New_York', start: '2026-03-16', end: '2026-03-23', asOf: '2026-03-23T05:00:00Z',
  })
  await helloReport()
  const week1 = await s.take('report')
  assert.equal(week1.params.window.start, '2026-03-16')
  const quiet1 = sampleReportReading({ asOf: '2026-03-23T05:00:00Z', window: week1.params.window }, {
    events: { state: 'known', value: 0 },
    'window.empty': { state: 'known', value: 1 },
    'history.before_start': { state: 'known', value: 19 },
  })
  s.reply(week1, {
    kind: 'report', worktree_id: 'wt_a', cursor: 'r2', as_of: '2026-03-23T05:00:00Z',
    freshness: 'current', window: week1.params.window, metrics: wireMetrics(quiet1),
  })
  const week2 = await s.take('report')
  assert.equal(week2.params.window.start, '2026-03-09')
  const quiet2 = sampleReportReading({ asOf: '2026-03-23T05:00:00Z', window: week2.params.window }, {
    events: { state: 'known', value: 0 },
    'window.empty': { state: 'known', value: 1 },
    'history.before_start': { state: 'known', value: 19 },
  })
  s.reply(week2, {
    kind: 'report', worktree_id: 'wt_a', cursor: 'r3', as_of: '2026-03-23T05:00:00Z',
    freshness: 'current', window: week2.params.window, metrics: wireMetrics(quiet2),
  })
  const week3 = await s.take('report')
  assert.equal(week3.params.window.start, '2026-03-02')
  const hit = sampleReportReading({ asOf: '2026-03-23T05:00:00Z', window: week3.params.window })
  s.reply(week3, {
    kind: 'report', worktree_id: 'wt_a', cursor: 'r4', as_of: '2026-03-23T05:00:00Z',
    freshness: 'current', window: week3.params.window, metrics: wireMetrics(hit),
  })
  const activeOut = await activeReq
  assert.equal(activeOut.kind, 'report')
  assert.equal(activeOut.report.start, '2026-03-02')
  assert.match(activeOut.report.searchNotice, /3週間を確認/)

  // 3. Active-week stops early when history.before_start is known 0.
  const emptyActive = s.host.request('readReport', {
    mode: 'active', timeZone: 'UTC', start: '2026-03-16', end: '2026-03-23', asOf: '2026-03-23T00:00:00Z',
  })
  await helloReport()
  const w0 = await s.take('report')
  const zeroBefore = sampleReportReading({ asOf: '2026-03-23T00:00:00Z', window: w0.params.window }, {
    events: { state: 'known', value: 0 },
    'window.empty': { state: 'known', value: 1 },
    'history.before_start': { state: 'known', value: 0 },
  })
  s.reply(w0, {
    kind: 'report', worktree_id: 'wt_a', cursor: 'r5', as_of: '2026-03-23T00:00:00Z',
    freshness: 'current', window: w0.params.window, metrics: wireMetrics(zeroBefore),
  })
  const emptyOut = await emptyActive
  assert.equal(emptyOut.kind, 'report')
  assert.equal(emptyOut.report.empty, true)
  assert.match(emptyOut.report.searchNotice, /1週間を確認/)

  // 4. Expired snapshot (-32003), unsupported peer (missing report capability), revoked scope (-32002).
  const expiredReq = s.host.request('readReport', {
    mode: 'window', timeZone: 'UTC', start: '2026-03-02', end: '2026-03-09', asOf: '2026-03-09T00:00:00Z',
  })
  await helloReport()
  s.fail(await s.take('report'), -32003, 'resync_required')
  assert.deepEqual(await expiredReq, { kind: 'expired' })

  const unsupportedReq = s.host.request('readReport', {
    mode: 'window', timeZone: 'UTC', start: '2026-03-02', end: '2026-03-09', asOf: '2026-03-09T00:00:00Z',
  })
  await helloReport(['snapshot', 'subscribe', 'cancel'])
  assert.deepEqual(await unsupportedReq, { kind: 'unsupported' })

  const revokedReq = s.host.request('readReport', {
    mode: 'window', timeZone: 'UTC', start: '2026-03-02', end: '2026-03-09', asOf: '2026-03-09T00:00:00Z',
  })
  await helloReport()
  s.fail(await s.take('report'), -32002, 'scope_denied')
  assert.deepEqual(await revokedReq, { kind: 'revoked' })

  // 5. Delayed report is cancelled on project switch; new project reads its own report.
  const delayedA = s.host.request('readReport', {
    mode: 'window', timeZone: 'UTC', start: '2026-03-02', end: '2026-03-09', asOf: '2026-03-09T00:00:00Z',
  })
  const peerA = await helloReport()
  const inflightA = await s.take('report', undefined, peerA)
  s.focus(1)
  assert.deepEqual(await delayedA, { kind: 'restart' })
  await s.take('cancel', { request_id: inflightA.id }, peerA)

  const reportB = s.host.request('readReport', {
    mode: 'window', timeZone: 'UTC', start: '2026-03-02', end: '2026-03-09', asOf: '2026-03-09T00:00:00Z',
  })
  const peerB = await helloReport()
  const inflightB = await s.take('report', undefined, peerB)
  assert.equal(inflightB.params.worktree_id, 'wt_b')
  // Late reply from A cannot contaminate B.
  s.reply(inflightA, {
    kind: 'report', worktree_id: 'wt_a', cursor: 'late', as_of: '2026-03-09T00:00:00Z',
    freshness: 'current', window: inflightA.params.window, metrics: wireMetrics(golden),
  })
  const bData = sampleReportReading({ asOf: '2026-03-09T00:00:00Z', window: inflightB.params.window }, {
    events: { state: 'known', value: 42 },
    'activity.delivered': { state: 'known', value: 7 },
    'current.observed_ms': { state: 'known', value: Date.parse('2026-03-08T23:55:00Z') },
  })
  s.reply(inflightB, {
    kind: 'report', worktree_id: 'wt_b', cursor: 'rb1', as_of: '2026-03-09T00:00:00Z',
    freshness: 'current', window: inflightB.params.window, metrics: wireMetrics(bData),
  })
  const outB = await reportB
  assert.equal(outB.kind, 'report')
  assert.match(outB.report.markdown, /\| Observations \| 42 \|/)
  assert.match(outB.report.markdown, /\| Distinct tasks delivered \| 7 \|/)

  // Language affects only the projection. The same request and exported Markdown
  // are used for either language, even after a workspace switch.
  const englishRequest = s.host.request('readReport', {
    mode: 'window', language: 'en', timeZone: 'UTC', start: '2026-03-02', end: '2026-03-09', asOf: '2026-03-09T00:00:00Z',
  })
  await helloReport()
  const englishQuery = await s.take('report')
  assert.deepEqual(englishQuery.params, inflightB.params)
  s.reply(englishQuery, {
    kind: 'report', worktree_id: 'wt_b', cursor: 'rb1', as_of: '2026-03-09T00:00:00Z',
    freshness: 'current', window: englishQuery.params.window, metrics: wireMetrics(bData),
  })
  const englishReply = await englishRequest
  assert.equal(englishReply.kind, 'report')
  assert.equal(englishReply.report.headline, '7 tasks delivered')
  assert.equal(englishReply.report.markdown, outB.report.markdown)

  // 6. Malformed report where observed_ms exceeds as_of fails closed as protocol error.
  const badObserved = s.host.request('readReport', {
    mode: 'window', timeZone: 'UTC', start: '2026-03-02', end: '2026-03-09', asOf: '2026-03-09T00:00:00Z',
  })
  await helloReport()
  const badReq = await s.take('report')
  s.reply(badReq, {
    kind: 'report', worktree_id: 'wt_b', cursor: 'rb2', as_of: '2026-03-09T00:00:00Z',
    freshness: 'current', window: badReq.params.window, metrics: wireMetrics(golden),
  })
  assert.deepEqual(await badObserved, { kind: 'protocol' })
})

test('browser weekly report: stale-response rejection, clipboard copy, manual fallback, narrow widths and keyboard', async t => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 320, height: 760 }, reducedMotion: 'reduce', colorScheme: 'dark' })
  page.setDefaultTimeout(5500)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))

  const reportA = presentReport(sampleReportReading())
  const readingB = sampleReportReading(
    { asOf: '2026-03-09T05:00:00Z', window: { start: '2026-03-02', end: '2026-03-09', time_zone: 'America/New_York' } },
    { events: { state: 'known', value: 77 }, 'activity.delivered': { state: 'known', value: 9 } },
  )
  const reportB = presentReport(readingB)
  const englishB = withLocale('en', () => presentReport(readingB))
  const reportQuiet = presentReport(sampleReportReading(
    { asOf: '2026-03-16T05:00:00Z', window: { start: '2026-03-09', end: '2026-03-16', time_zone: 'America/New_York' } },
    {
      events: { state: 'known', value: 0 },
      'window.empty': { state: 'known', value: 1 },
      'window.incomplete': { state: 'known', value: 0 },
      'history.before_start': { state: 'known', value: 19 },
    },
  ), { searched: 26, found: false, earlier: 'confirmed', continueStart: '2025-09-08' })
  const reportPartial = presentReport(sampleReportReading(
    { freshness: 'stale', asOf: '2026-03-05T05:00:00Z', window: { start: '2026-03-02', end: '2026-03-09', time_zone: 'America/New_York' } },
    {
      'window.incomplete': { state: 'known', value: 1 },
      'window.cut_short': { state: 'known', value: 1 },
      'current.observed_ms': { state: 'known', value: Date.parse('2026-03-05T04:00:00Z') },
      'current.git_head_48': { state: 'unavailable', value: null, reason: 'not_collected' },
      'usage.measured_tokens': { state: 'partial', value: 90, reason: 'incomplete' },
    },
  ))

  let currentProject = 'A'
  let reportMode = 'normal'
  let resolveDelayedA
  let resolveSlowWeek
  const reportCalls = []

  await page.addInitScript(() => {
    window.__copied = []
    window.__clipboardFail = false
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText(text) {
          if (window.__clipboardFail) return Promise.reject(new Error('Clipboard unavailable'))
          window.__copied.push(text)
          return Promise.resolve()
        },
      },
    })
  })

  await mount(page, (name, input, signal) => {
    if (name === 'readPanel') {
      return currentProject === 'A'
        ? { ...simulated, project: 'PLAN-A' }
        : { ...simulated, project: 'PLAN-B' }
    }
    if (name === 'followPanel') {
      return new Promise(resolve => signal.addEventListener('abort', () => resolve({ kind: 'restart' }), { once: true }))
    }
    if (name === 'readReport') {
      reportCalls.push({ project: currentProject, input })
      if (reportMode === 'slowWeek') {
        return new Promise(resolve => { resolveSlowWeek = resolve })
      }
      if (reportMode === 'delayA' && currentProject === 'A') {
        return new Promise(resolve => { resolveDelayedA = resolve })
      }
      if (reportMode === 'expired') {
        reportMode = 'normal'
        return { kind: 'expired' }
      }
      if (reportMode === 'quiet') return { kind: 'report', report: reportQuiet }
      if (reportMode === 'partial') return { kind: 'report', report: reportPartial }
      return { kind: 'report', report: currentProject === 'A' ? reportA : input.language === 'en' ? englishB : reportB }
    }
    throw new Error('Unexpected request ' + name)
  })
  await page.addScriptTag({ content: axe.source })

  const checkAccessibility = async (name, width) => {
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
    const violations = await page.evaluate(async () => {
      const r = await window.axe.run(document)
      return r.violations.map(v => [v.id, v.nodes.map(n => n.failureSummary)])
    })
    assert.deepEqual(violations, [])
    if (screenshots) await page.screenshot({ path: join(screenshots, name + '.png'), fullPage: true })
  }

  // Open Weekly report tab via keyboard navigation and verify separation from live view.
  await page.locator('button[data-page="report"]').focus()
  await page.keyboard.press('Enter')
  await page.getByRole('heading', { name: '2件のタスクを提出' }).waitFor()
  assert.equal(await page.locator('#live-view').isHidden(), true)
  assert.equal(await page.locator('#report-view').isVisible(), true)
  await page.getByRole('group', { name: '対象週の選択' }).waitFor()
  assert.equal(await page.getByLabel('週の開始日').getAttribute('lang'), 'ja')
  assert.equal(await page.getByLabel('タイムゾーン').inputValue(), 'America/New_York')
  const reportText = await page.locator('#report-view').innerText()
  assert.match(reportText, /週報は現在の状態と分けて表示します/)
  assert.match(reportText, /2026-03-02 〜 2026-03-09/)
  assert.match(reportText, /000abc012def/)
  assert.match(reportText, /過去の監査記録だけでは、この Git HEAD の承認を確認できません/)

  // Verify narrow widths (280, 320, 420) and both light/dark themes.
  for (const [width, theme] of [[280, 'dark'], [320, 'light'], [420, 'dark']]) {
    await page.setViewportSize({ width, height: 760 })
    await page.emulateMedia({ colorScheme: theme })
    await page.locator('html.' + theme).waitFor()
    await checkAccessibility(`report-${width}-${theme}`, width)
  }

  // Keyboard expand disclosure and trigger active week search.
  const firstSummary = page.locator('#report-view details summary').first()
  await firstSummary.focus()
  await page.keyboard.press('Enter')
  assert.equal(await firstSummary.evaluate(el => el.parentElement.open), true)

  // Fast week switch within the same project rejects the delayed earlier week response.
  reportMode = 'slowWeek'
  await page.locator('[data-action="prev-week"]').click()
  await page.getByRole('heading', { name: '週報を読み込んでいます…' }).waitFor()
  assert.ok(resolveSlowWeek)
  reportMode = 'quiet'
  await page.locator('[data-action="next-week"]').click()
  await page.getByRole('heading', { name: 'この週の記録はありません' }).waitFor()
  resolveSlowWeek({ kind: 'report', report: reportA })
  await new Promise(r => setTimeout(r, 40))
  assert.equal(await page.locator('#report-view h1').textContent(), 'この週の記録はありません')

  // Delay an old request on A, switch project to B, resolve A's stale response, then copy B's report.
  reportMode = 'delayA'
  await page.locator('[data-action="prev-week"]').click()
  await page.getByRole('heading', { name: '週報を読み込んでいます…' }).waitFor()
  assert.ok(resolveDelayedA)

  currentProject = 'B'
  reportMode = 'normal'
  await page.evaluate(() => window.changeWorkspace({ context: { workspaceId: 'ws-b', branch: 'main' } }))
  await page.locator('#project').getByText('PLAN-B', { exact: true }).waitFor()
  await page.locator('button[data-page="report"]').click()
  await page.getByRole('heading', { name: '9件のタスクを提出' }).waitFor()

  // Inject the stale response from project A; UI must stay on project B.
  resolveDelayedA({ kind: 'report', report: reportA })
  await new Promise(r => setTimeout(r, 40))
  assert.equal(await page.locator('#report-view h1').textContent(), '9件のタスクを提出')

  // User-initiated clipboard copy copies ONLY project B's sanitized Markdown.
  await page.locator('[data-action="copy-markdown"]').click()
  await page.locator('.report-copy-status').getByText('匿名化済み Markdown をコピーしました', { exact: false }).waitFor()
  const copied = await page.evaluate(() => window.__copied)
  assert.equal(copied.length, 1)
  assert.equal(copied[0], reportB.markdown)
  assert.match(copied[0], /\| Observations \| 77 \|/)
  assert.doesNotMatch(copied[0], /PLAN-A|PLAN-B|wt_|\/Users\/|session-/)

  // Unavailable clipboard triggers manual-selection fallback with readonly textarea.
  await page.evaluate(() => { window.__clipboardFail = true })
  await page.locator('[data-action="copy-markdown"]').click()
  const textarea = page.locator('#report-markdown')
  await textarea.waitFor()
  assert.equal(await textarea.inputValue(), reportB.markdown)
  assert.equal(await textarea.getAttribute('lang'), 'en')
  assert.equal(await textarea.evaluate(el => el.readOnly && el === document.activeElement), true)
  assert.equal(await textarea.evaluate(el => el.selectionStart === 0 && el.selectionEnd === el.value.length), true)
  await checkAccessibility('report-fallback-420-dark', 420)

  // Switching week or zone clears the manual-copy fallback and previous copy status.
  reportMode = 'quiet'
  await page.locator('[data-action="next-week"]').click()
  await page.getByRole('heading', { name: 'この週の記録はありません' }).waitFor()
  assert.equal(await page.locator('#report-markdown').count(), 0)
  assert.equal(await page.locator('.report-copy-status').count(), 0)
  assert.match(await page.locator('#report-view').innerText(), /この期間より前の記録があります/)
  await page.locator('[data-action="continue-active"]').click()
  assert.equal(reportCalls.at(-1).input.mode, 'active')
  assert.equal(reportCalls.at(-1).input.start, '2025-09-08')

  reportMode = 'partial'
  await page.locator('[data-action="prev-week"]').click()
  await page.getByText('週報 · 一部のデータのみ').waitFor()
  assert.match(await page.locator('#report-view').innerText(), /集計時点で対象期間が終了していません/)

  reportMode = 'expired'
  await page.locator('[data-action="active-week"]').click()
  await page.getByRole('heading', { name: 'スナップショットの有効期限が切れました' }).waitFor()
  await page.locator('[data-action="retry-report"]').click()
  await page.getByRole('heading', { name: '9件のタスクを提出' }).waitFor()

  // Change the language in place. The selected week stays put and error
  // messages are evaluated again in the new language.
  await page.locator('[data-language]').click()
  await page.getByRole('heading', { name: '9 tasks delivered' }).waitFor()
  await page.getByRole('group', { name: 'Choose a week' }).waitFor()
  assert.equal(reportCalls.at(-1).input.language, 'en')
  assert.equal(await page.getByLabel('Week start').inputValue(), '2026-03-02')
  assert.equal(await page.getByLabel('Week start').getAttribute('lang'), 'en')
  assert.equal(await page.getByLabel('Time zone').inputValue(), 'America/New_York')
  const englishText = await page.locator('#report-view').innerText()
  assert.match(englishText, /Status at the cutoff/)
  assert.match(englishText, /2026-03-02 to 2026-03-09 \(exclusive\)/)
  assert.match(englishText, /Usage by stage and role/)
  assert.doesNotMatch(englishText, /[ぁ-んァ-ヶ一-龯]/)
  await page.setViewportSize({ width: 280, height: 760 })
  await checkAccessibility('report-280-dark-en', 280)
  reportMode = 'expired'
  await page.getByRole('button', { name: 'Last active week' }).click()
  await page.getByRole('heading', { name: 'Snapshot expired' }).waitFor()
  await page.getByRole('button', { name: 'Reload', exact: true }).click()
  await page.getByRole('heading', { name: '9 tasks delivered' }).waitFor()
  await page.locator('[data-language]').click()
  await page.getByRole('heading', { name: '9件のタスクを提出' }).waitFor()

  // Switching back to Monitor restores live readout and removes report controls from DOM.
  await page.locator('button[data-page="monitor"]').click()
  assert.equal(await page.locator('#live-view').isVisible(), true)
  assert.equal(await page.locator('#report-view').isHidden(), true)
  assert.equal(await page.locator('#report-markdown').count(), 0)
  assert.deepEqual(errors, [])
})
