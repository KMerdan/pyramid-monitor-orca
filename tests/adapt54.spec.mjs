import assert from 'node:assert/strict'
import { mkdirSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { chromium } from 'playwright'
import axe from 'axe-core'
import { mount } from '../dev/host.mjs'
import { sample, sampleReportReading } from '../dev/sample.ts'
import { present } from '../dist/plugin/src/presentation.ts'
import { service } from './service.mjs'

const screenshots = process.env.SCREENSHOTS
if (screenshots) mkdirSync(screenshots, { recursive: true })

function wireMetrics(reading) {
  return Object.fromEntries([...reading.metrics].map(([k, m]) => {
    if (m.state === 'known') return [k, { state: 'known', value: m.value }]
    return [k, { state: m.state, value: m.value, reason: m.reason ?? 'incomplete' }]
  }))
}

function snapshotTree(dir) {
  const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))
  return entries.map(entry => {
    const full = join(dir, entry.name)
    const info = statSync(full)
    return { name: entry.name, size: info.size, mtimeMs: Math.trunc(info.mtimeMs) }
  })
}

async function replyHello(s, { minor = 1, capabilities = ['snapshot', 'subscribe', 'insights', 'report', 'cancel'], extensions } = {}) {
  const req = await s.take('hello', { major: 1, minor: 1 })
  s.reply(req, {
    kind: 'hello',
    major: 1,
    minor,
    capabilities,
    ...(extensions ? { extensions } : {}),
  })
  return req.socket
}

async function bindInsights(s, worktreeId, reading, subscriptionId, cursor = 'c1', helloOpts) {
  const peer = await replyHello(s, helloOpts)
  const req = await s.take('snapshot', { worktree_id: worktreeId }, peer)
  s.reply(req, {
    kind: 'snapshot',
    worktree_id: worktreeId,
    cursor,
    as_of: reading.asOf,
    freshness: reading.freshness,
    metrics: wireMetrics(reading),
    ...(reading.insights ? { insights: reading.insights } : {}),
  })
  const sub = await s.take('subscribe', { worktree_id: worktreeId, after: cursor }, peer)
  return s.acknowledge(sub, subscriptionId)
}

async function assertAccessible(page, width, captureName) {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
  const violations = await page.evaluate(async () => {
    const result = await window.axe.run(document)
    return result.violations.map(v => [v.id, v.nodes.map(n => n.failureSummary)])
  })
  assert.deepEqual(violations, [])
  if (screenshots && captureName) {
    await page.screenshot({ path: join(screenshots, captureName + '.png'), fullPage: true })
  }
}

test('duplicate plan/task IDs across worktrees, unregistered folder, delayed A -> B -> A, resync and revocation', async t => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 320, height: 640 }, colorScheme: 'dark', reducedMotion: 'reduce' })
  page.setDefaultTimeout(5500)
  const errors = []
  page.on('pageerror', err => errors.push(err.message))

  const s = await service(t)
  // Add a third local worktree that is NOT registered in orca-v1.json.
  const unregisteredPath = join(s.home, 'c')
  mkdirSync(unregisteredPath)
  s.rows.push({ id: 'host-c', kind: 'worktree', hostId: 'local', name: 'private', branch: 'private', path: unregisteredPath })

  const beforeTrees = s.rows.map(r => snapshotTree(r.path))

  const readingA1 = sample({
    plan: 'PLAN-001',
    outcome: 'OUTCOME-001',
    action: 'serial',
    task: 'RESEARCH-101',
    blocker: undefined,
    related: undefined,
    savedTask: undefined,
    checkpoint: undefined,
    handoff: undefined,
    sourceCheck: 'unknown',
    gate: 'unavailable',
  }, { ready: 1, working: 0, blocked: 0, paused: 0, implemented: 1, executable: 4, verified: 1, primary: 4, measured_tokens: 100 })

  const readingB = sample({
    plan: 'PLAN-001',
    outcome: 'OUTCOME-001',
    action: 'paused',
    task: 'RESEARCH-101',
    blocker: 'conflict',
    related: 'CORE-102',
    savedTask: 'RESEARCH-101',
    checkpoint: 2,
    handoff: 2,
    sourceCheck: 'stale',
    gate: 'failed',
  }, { ready: 0, working: 0, blocked: 1, conflicts: 1, paused: 1, implemented: 4, executable: 4, verified: 2, primary: 4, measured_tokens: 440 })

  const readingA2 = sample({
    plan: 'PLAN-001',
    outcome: 'OUTCOME-001',
    action: 'working',
    task: 'RESEARCH-101',
    blocker: undefined,
    related: undefined,
    savedTask: undefined,
    checkpoint: undefined,
    handoff: undefined,
    sourceCheck: 'unknown',
    gate: 'unavailable',
  }, { ready: 0, working: 1, blocked: 0, paused: 0, implemented: 2, executable: 4, verified: 1, primary: 4, measured_tokens: 180 })

  const readingA3 = sample({
    plan: 'PLAN-001',
    outcome: 'OUTCOME-001',
    action: 'paused',
    task: 'RESEARCH-101',
    blocker: undefined,
    related: undefined,
    savedTask: 'RESEARCH-101',
    checkpoint: 3,
    handoff: 3,
    sourceCheck: 'unknown',
    gate: 'unavailable',
  }, { ready: 0, working: 0, blocked: 0, paused: 1, implemented: 3, executable: 4, verified: 2, primary: 4, measured_tokens: 240 })

  const mountStart = performance.now()
  const mounted = mount(page, (name, input, signal) => s.host.request(name, input, 'adapt54-panel', signal))
  const peerA1 = await bindInsights(s, 'wt_a', readingA1, 's-a1', 'ca1')
  await mounted
  const coldStartMs = performance.now() - mountStart
  assert.ok(coldStartMs >= 0 && coldStartMs < 5000)

  await page.addScriptTag({ content: axe.source })
  await page.getByRole('heading', { name: '順番に実行' }).waitFor()
  assert.equal(await page.locator('#project').textContent(), 'PLAN-001')
  assert.equal(await page.locator('#marker').textContent(), 'RESEARCH-101')
  assert.deepEqual(s.active(), ['wt_a'])

  // Trigger a delayed in-flight read on A before switching away.
  s.hint(peerA1, 'ca-delayed')
  const delayedA = await s.take('snapshot', { worktree_id: 'wt_a' }, peerA1)

  // Switch to unregistered worktree C: panel must clear immediately and refuse access.
  const clearedForC = await page.evaluate(context => {
    window.changeWorkspace({ context })
    return document.getElementById('dashboard').hidden &&
      document.getElementById('project').textContent === '' &&
      document.querySelectorAll('#rows dd').length === 0
  }, s.focus(2))
  assert.equal(clearedForC, true)
  await s.take('cancel', { request_id: delayedA.id }, peerA1)
  await s.take('unsubscribe', { worktree_id: 'wt_a', subscription_id: 's-a1' }, peerA1)
  await page.getByRole('heading', { name: '未登録の作業ツリー' }).waitFor()
  assert.deepEqual(s.active(), [])
  assert.doesNotMatch(await page.locator('body').innerText(), /PLAN-001|RESEARCH-101|wt_|host-|private/)

  // Switch to worktree B which has the SAME plan/task IDs (PLAN-001 / RESEARCH-101) but conflict/paused state.
  await page.evaluate(context => window.changeWorkspace({ context }), s.focus(1))
  const peerB = await bindInsights(s, 'wt_b', readingB, 's-b1', 'cb1')
  await page.getByRole('heading', { name: '引き継ぎ条件を確認' }).waitFor()
  assert.equal(await page.locator('#project').textContent(), 'PLAN-001')
  assert.equal(await page.locator('#marker').textContent(), 'RESEARCH-101')
  assert.match(await page.locator('#note').textContent(), /書き込み範囲が競合/)
  assert.deepEqual(s.active(), ['wt_b'])

  // Start a delayed read on B, then return to A (A -> C -> B -> A).
  s.hint(peerB, 'cb-delayed')
  const delayedB = await s.take('snapshot', { worktree_id: 'wt_b' }, peerB)
  const clearedForA = await page.evaluate(context => {
    window.changeWorkspace({ context })
    return document.getElementById('dashboard').hidden &&
      document.getElementById('project').textContent === ''
  }, s.focus(0))
  assert.equal(clearedForA, true)
  await s.take('cancel', { request_id: delayedB.id }, peerB)
  await s.take('unsubscribe', { worktree_id: 'wt_b', subscription_id: 's-b1' }, peerB)
  assert.deepEqual(s.active(), [])

  const peerA2 = await bindInsights(s, 'wt_a', readingA2, 's-a2', 'ca2')
  await page.getByRole('heading', { name: 'タスクの結果待ち' }).waitFor()
  assert.equal(await page.locator('#project').textContent(), 'PLAN-001')
  assert.equal(await page.locator('#marker').textContent(), 'RESEARCH-101')
  assert.deepEqual(s.active(), ['wt_a'])

  // Inject late conflicting replies from the previous A and B sockets; current A must stay intact.
  const staleTrap = sample({ plan: 'PLAN-999', action: 'complete', task: 'TRAP-999' }, { implemented: 999 })
  for (const staleReq of [delayedA, delayedB]) {
    try {
      s.reply(staleReq, {
        kind: 'snapshot',
        worktree_id: staleReq.params.worktree_id,
        cursor: 'late-999',
        as_of: staleTrap.asOf,
        freshness: 'current',
        metrics: wireMetrics(staleTrap),
        insights: staleTrap.insights,
      })
    } catch {
      // Closed socket already retired by cancel/unsubscribe.
    }
  }
  await new Promise(r => setTimeout(r, 40))
  assert.equal(await page.locator('#project').textContent(), 'PLAN-001')
  assert.equal(await page.locator('#headline').textContent(), 'タスクの結果待ち')
  assert.doesNotMatch(await page.locator('body').innerText(), /PLAN-999|TRAP-999|999|書き込み範囲が競合/)

  // Missed notification recovered via monitor.resync (overflow) -> fresh snapshot + new subscription.
  const updateStart = performance.now()
  s.resync(peerA2, 'overflow')
  const resyncRead = await s.take('snapshot', { worktree_id: 'wt_a' }, peerA2)
  s.reply(resyncRead, {
    kind: 'snapshot',
    worktree_id: 'wt_a',
    cursor: 'ca3',
    as_of: readingA3.asOf,
    freshness: 'current',
    metrics: wireMetrics(readingA3),
    insights: readingA3.insights,
  })
  const resyncSub = await s.take('subscribe', { worktree_id: 'wt_a', after: 'ca3' }, peerA2)
  s.acknowledge(resyncSub, 's-a3')
  await page.getByRole('heading', { name: '引き継ぎ条件を確認' }).waitFor()
  const resyncLatencyMs = performance.now() - updateStart
  assert.ok(resyncLatencyMs >= 0 && resyncLatencyMs < 5000)
  assert.deepEqual(s.active(), ['wt_a'])

  // Revoke authorization mid-stream (-32002 scope_denied): clears view and stops automatic retry.
  s.hint(peerA2, 'ca4')
  s.fail(await s.take('snapshot', { worktree_id: 'wt_a' }, peerA2), -32002, 'scope_denied')
  await page.getByRole('heading', { name: 'Monitor へのアクセスが拒否されました' }).waitFor()
  assert.deepEqual(s.active(), [])
  assert.equal(await page.locator('#rows dd').count(), 0)
  assert.doesNotMatch(await page.locator('body').innerText(), /PLAN-001|RESEARCH-101|wt_|host-|private/)

  // Source directories remain untouched throughout.
  assert.deepEqual(s.rows.map(r => snapshotTree(r.path)), beforeTrees)
  assert.deepEqual(errors, [])
})

test('5.4 unavailable outage, clean stop with empty routes, expired cursor resync and 5.4 missing-capability views', async t => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 320, height: 640 }, colorScheme: 'dark', reducedMotion: 'reduce' })
  page.setDefaultTimeout(5500)
  const errors = []
  page.on('pageerror', err => errors.push(err.message))

  const s = await service(t)
  // First attempt simulates 5.4 daemon refusing read with -32006 unavailable (as in prior relay.json baseline).
  const initialMount = mount(page, (name, input, signal) => s.host.request(name, input, 'outage-panel', signal))
  const peer1 = await replyHello(s)
  s.fail(await s.take('snapshot', { worktree_id: 'wt_a' }, peer1), -32006, 'unavailable')
  await initialMount
  await page.getByRole('heading', { name: 'Monitor に未接続' }).waitFor()
  assert.equal(await page.locator('#rows dd').count(), 0)

  // Automatic retry succeeds with a 5.4-shaped snapshot: workflow present, coverage & tokens unavailable.
  const core54Ready = sample({
    plan: 'PLAN-001',
    outcome: undefined,
    action: 'serial',
    task: 'RESEARCH-101',
    blocker: undefined,
    related: undefined,
    savedTask: undefined,
    checkpoint: undefined,
    handoff: undefined,
    sourceCheck: 'unknown',
    gate: 'unavailable',
    scope: undefined,
    verification: 'unavailable',
    returned: 'unavailable',
    joint: 'unavailable',
    affected: undefined,
    proof: undefined,
    audit: 'unavailable',
    series: [],
  }, {
    ready: 1, working: 0, blocked: 0, paused: 0, conflicts: 0,
    implemented: 0, executable: 1, verified: 0, primary: 1, gates: 0, recorded_passes: 0,
    coverage_bp: null, threshold_bp: null, covered_lines: null, total_lines: null,
    qa_passed: null, qa_failed: null, qa_skipped: null,
    measured_tokens: null, estimated_tokens: null, document_tokens: null,
    unassigned_tokens: null, requests: null, turns: null, retries: null, receipts: null, usage_tasks: null,
  })
  // Attach additive unknown metric + extension flag to verify v1.1 forward-compatibility.
  core54Ready.metrics.set('core54.rules_enforced', { state: 'known', value: 1 })
  const peer2 = await bindInsights(s, 'wt_a', core54Ready, 's54-1', 'c54-1', {
    minor: 1,
    capabilities: ['snapshot', 'subscribe', 'insights', 'report', 'cancel', 'core54.compat'],
    extensions: { 'core54.compatible': true, 'snapshot.native': false },
  })
  await page.getByRole('heading', { name: '順番に実行' }).waitFor()

  // Quality page must show unknown/unconfirmed (never 0% or passed).
  await page.locator('button[data-page="quality"]').click()
  await page.getByRole('heading', { name: 'カバレッジは未確認' }).waitFor()
  assert.equal(await page.locator('.dial b').textContent(), '—')
  assert.equal(await page.locator('.tests b').first().textContent(), '不明')
  assert.doesNotMatch(await page.locator('#live-view').innerText(), /0%|カバレッジ基準を達成/)

  // Missing token counts must stay unknown instead of defaulting to zero.
  await page.locator('button[data-page="performance"]').click()
  await page.getByRole('heading', { name: 'トークン数は不明' }).waitFor()
  assert.doesNotMatch(await page.locator('#headline').textContent(), /^0 トークン/)
  await page.locator('button[data-page="monitor"]').click()

  // Simulate daemon clean stop: write empty routes list and stop socket.
  s.publish([])
  await s.stop()
  await page.getByRole('heading', { name: 'Monitor に未接続' }).waitFor()
  assert.deepEqual(s.active(), [])
  assert.equal(await page.locator('#rows dd').count(), 0)

  // Restart daemon, restore routes, and force expired cursor (-32003 resync_required) on reconnect.
  await s.start()
  s.publish()
  const peer3 = await replyHello(s)
  const resumedSub = await s.take('subscribe', { worktree_id: 'wt_a', after: 'c54-1' }, peer3)
  s.fail(resumedSub, -32003, 'resync_required')
  const refreshedRead = await s.take('snapshot', { worktree_id: 'wt_a' }, peer3)
  const core54Paused = sample({
    ...core54Ready.insights,
    action: 'paused',
    savedTask: 'RESEARCH-101',
    checkpoint: 1,
    handoff: 1,
    sourceCheck: 'unknown',
  }, {
    ready: 0, working: 0, paused: 1, blocked: 0, implemented: 0, executable: 1,
    coverage_bp: null, threshold_bp: null, measured_tokens: null, estimated_tokens: null,
  })
  s.reply(refreshedRead, {
    kind: 'snapshot',
    worktree_id: 'wt_a',
    cursor: 'c54-2',
    as_of: core54Paused.asOf,
    freshness: 'current',
    metrics: wireMetrics(core54Paused),
    insights: core54Paused.insights,
  })
  s.acknowledge(await s.take('subscribe', { worktree_id: 'wt_a', after: 'c54-2' }, peer3), 's54-2')
  await page.getByRole('heading', { name: '引き継ぎ条件を確認' }).waitFor()
  assert.deepEqual(s.active(), ['wt_a'])

  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  await s.take('unsubscribe', { worktree_id: 'wt_a', subscription_id: 's54-2' }, peer3)
  assert.deepEqual(s.active(), [])
  assert.deepEqual(errors, [])
  void peer2
})

test('stale/unknown freshness, partial metrics, observe coverage/activity provenance and strict protocol rejections', async t => {
  const s = await service(t)

  // 1. Stale snapshot (without insights) with partial/unavailable/additive metrics is accepted and labeled historical.
  const staleRead = s.host.request('readPanel', null)
  const peer1 = await replyHello(s)
  const req1 = await s.take('snapshot', { worktree_id: 'wt_a' }, peer1)
  s.reply(req1, {
    kind: 'snapshot',
    worktree_id: 'wt_a',
    cursor: 'st1',
    as_of: '2026-12-28T09:00:00Z',
    freshness: 'stale',
    extensions: { 'core54.degraded': true },
    metrics: {
      implemented: { state: 'partial', value: 3, reason: 'incomplete' },
      verified: { state: 'unavailable', value: null, reason: 'conflict' },
      pending: { state: 'known', value: 0 },
      failed: { state: 'known', value: 1 },
      measured_tokens: { state: 'partial', value: 250, reason: 'incomplete' },
      estimated_tokens: { state: 'unavailable', value: null, reason: 'no_evidence' },
      'core54.extra_signal': { state: 'known', value: 42 },
    },
  })
  s.acknowledge(await s.take('subscribe', { worktree_id: 'wt_a', after: 'st1' }, peer1), 's-st1')
  const staleView = await staleRead
  assert.equal(staleView.kind, 'snapshot')
  assert.equal(staleView.freshness, '過去のスナップショット')
  assert.equal(staleView.pages.monitor.headline, '進捗を確認中')
  assert.equal(staleView.pages.monitor.rows[0].value, '3（一部）')
  assert.equal(staleView.pages.monitor.rows[1].value, '不明')
  assert.equal(staleView.pages.monitor.rows[2].value, '0')
  assert.equal(staleView.pages.quality.headline, 'カバレッジの再計測が必要')
  assert.equal(staleView.pages.quality.quality.gate, 'stale')
  assert.doesNotMatch(JSON.stringify(staleView), /core54\.extra_signal/)

  // 2. Unknown freshness (without insights) never claims a source change.
  const unknownRead = s.host.request('readPanel', null)
  await s.take('unsubscribe', { worktree_id: 'wt_a', subscription_id: 's-st1' }, peer1)
  const peer2 = await replyHello(s)
  const req2 = await s.take('snapshot', { worktree_id: 'wt_a' }, peer2)
  s.reply(req2, {
    kind: 'snapshot',
    worktree_id: 'wt_a',
    cursor: 'uk1',
    as_of: '2026-12-28T09:05:00Z',
    freshness: 'unknown',
    metrics: {
      implemented: { state: 'unavailable', value: null, reason: 'unsupported' },
      verified: { state: 'unavailable', value: null, reason: 'not_collected' },
      pending: { state: 'unavailable', value: null, reason: 'ambiguous' },
      failed: { state: 'unavailable', value: null, reason: 'no_evidence' },
    },
  })
  s.acknowledge(await s.take('subscribe', { worktree_id: 'wt_a', after: 'uk1' }, peer2), 's-uk1')
  const unknownView = await unknownRead
  assert.equal(unknownView.kind, 'snapshot')
  assert.equal(unknownView.freshness, '更新時点が不明')
  assert.equal(unknownView.pages.quality.headline, 'カバレッジは未確認')
  assert.doesNotMatch(JSON.stringify(unknownView), /ソース変更あり|ソースが変更|期限切れ|カバレッジの再計測が必要/)

  // 3. Observe-branch snapshot separates coverage gate, current measurement, historical audit and attempt provenance.
  const observeRead = s.host.request('readPanel', null)
  await s.take('unsubscribe', { worktree_id: 'wt_a', subscription_id: 's-uk1' }, peer2)
  const observeData = sample({
    plan: 'PLAN-540',
    action: 'review',
    task: 'CHECK-540',
    blocker: undefined,
    gate: 'failed',
    scope: 'changed_lines',
    returned: 'received',
    verification: 'passed',
    joint: 'waiting',
    audit: 'passed',
    proof: 'QA-540',
    series: [
      { dimension: 'phase', label: 'execute', measured: 320, requests: 2, retries: 1 },
      { dimension: 'phase', label: 'test', estimated: 90, estimatePartial: true },
      { dimension: 'role', label: 'tester', measured: 120, attempts: 4, samples: 2, successes: 1, omitted: 2, partial: true },
    ],
  }, {
    coverage_bp: 8200,
    threshold_bp: 9000,
    covered_lines: 41,
    total_lines: 50,
    automated_checks: 4,
    measured_tokens: 320,
    estimated_tokens: 90,
    unassigned_tokens: 0,
    pyramid_tokens: 320,
  })
  const peer3 = await bindInsights(s, 'wt_a', observeData, 's-obs1', 'obs1')
  const observeView = await observeRead
  assert.equal(observeView.kind, 'snapshot')
  assert.equal(observeView.pages.quality.headline, 'カバレッジ基準に未達')
  assert.equal(observeView.pages.quality.quality.percent, '82%')
  assert.equal(observeView.pages.quality.quality.threshold, '90%')
  assert.deepEqual(observeView.pages.quality.quality.steps, [
    ['結果', '受信済み'],
    ['実装済み', '7'],
    ['独立検証', '合格'],
    ['合同検収', '前提待ち'],
  ])
  const testerBar = observeView.pages.performance.performance.role.bars.find(b => b.title === '検証')
  assert.equal(testerBar.attempts, 4)
  assert.equal(testerBar.success, '1 / 2（一部）')
  assert.equal(testerBar.omitted, 2)
  assert.ok(observeView.pages.performance.disclosures[2].lines.some(([k, v]) => k === '自動チェック' && v === '4'))

  // 4. Negative protocol boundary checks: stale+insights, unknown insights field, invalid resume without current sourceCheck.
  const badCases = [
    {
      label: 'stale-with-insights',
      payload: {
        kind: 'snapshot', worktree_id: 'wt_a', cursor: 'bad1', as_of: '2026-12-28T09:10:00Z',
        freshness: 'stale', metrics: { implemented: { state: 'known', value: 1 } }, insights: { plan: 'PLAN-001' },
      },
    },
    {
      label: 'unknown-insights-field',
      payload: {
        kind: 'snapshot', worktree_id: 'wt_a', cursor: 'bad2', as_of: '2026-12-28T09:10:00Z',
        freshness: 'current', metrics: { implemented: { state: 'known', value: 1 } },
        insights: { plan: 'PLAN-001', worktreeIdentity: 'unexpected' },
      },
    },
    {
      label: 'resume-without-current-source',
      payload: {
        kind: 'snapshot', worktree_id: 'wt_a', cursor: 'bad3', as_of: '2026-12-28T09:10:00Z',
        freshness: 'current', metrics: { implemented: { state: 'known', value: 1 } },
        insights: { plan: 'PLAN-001', action: 'resume', task: 'RESEARCH-101', savedTask: 'RESEARCH-101', handoff: 1, sourceCheck: 'unknown' },
      },
    },
  ]
  for (let i = 0; i < badCases.length; i++) {
    const { label, payload } = badCases[i]
    const attempt = s.host.request('readPanel', null)
    if (i === 0) await s.take('unsubscribe', { worktree_id: 'wt_a', subscription_id: 's-obs1' }, peer3)
    const peer = await replyHello(s)
    const req = await s.take('snapshot', { worktree_id: 'wt_a' }, peer)
    s.reply(req, payload)
    assert.deepEqual(await attempt, { kind: 'protocol' }, label)
  }
  assert.deepEqual(s.active(), [])
})

test('duplicate-ID weekly reports isolate A -> B delayed reply, sanitized copy and clipboard fallback via real worker', async t => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 320, height: 740 }, colorScheme: 'dark', reducedMotion: 'reduce' })
  page.setDefaultTimeout(5500)
  const errors = []
  page.on('pageerror', err => errors.push(err.message))

  const s = await service(t)
  await page.addInitScript(() => {
    window.__copied = []
    window.__clipboardFail = false
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText(text) {
          if (window.__clipboardFail) return Promise.reject(new Error('denied'))
          window.__copied.push(text)
          return Promise.resolve()
        },
      },
    })
  })

  const snapA = sample({ plan: 'PLAN-001', action: 'serial', task: 'RESEARCH-101', blocker: undefined })
  const snapB = sample({ plan: 'PLAN-001', action: 'working', task: 'RESEARCH-101', blocker: undefined })

  const mounted = mount(page, (name, input, signal) => s.host.request(name, input, 'report-iso', signal))
  const peerA = await bindInsights(s, 'wt_a', snapA, 'sr-a', 'cra1')
  await mounted

  // Open report tab on A; hold A's report response in flight while switching to B.
  await page.locator('button[data-page="report"]').click()
  const reportPeerA = await replyHello(s)
  const inflightReportA = await s.take('report', undefined, reportPeerA)
  assert.equal(inflightReportA.params.worktree_id, 'wt_a')

  // Switch to worktree B (same PLAN-001) and open report tab.
  await page.evaluate(context => window.changeWorkspace({ context }), s.focus(1))
  await s.take('unsubscribe', { worktree_id: 'wt_a', subscription_id: 'sr-a' }, peerA)
  await s.take('cancel', { request_id: inflightReportA.id }, reportPeerA)
  const peerB = await bindInsights(s, 'wt_b', snapB, 'sr-b', 'crb1')
  await page.getByRole('heading', { name: 'タスクの結果待ち' }).waitFor()

  await page.locator('button[data-page="report"]').click()
  const reportPeerB = await replyHello(s)
  const inflightReportB = await s.take('report', undefined, reportPeerB)
  assert.equal(inflightReportB.params.worktree_id, 'wt_b')

  // Send B's report (events: 37, delivered: 6) and ensure late reply on A cannot contaminate B.
  const bReportData = sampleReportReading(
    { asOf: inflightReportB.params.as_of, window: inflightReportB.params.window },
    {
      events: { state: 'known', value: 37 },
      'activity.delivered': { state: 'known', value: 6 },
      'current.observed_ms': { state: 'known', value: Date.parse(inflightReportB.params.as_of) - 60_000 },
    },
  )
  s.reply(inflightReportB, {
    kind: 'report',
    worktree_id: 'wt_b',
    cursor: 'rb-ok',
    as_of: inflightReportB.params.as_of,
    freshness: 'current',
    window: inflightReportB.params.window,
    metrics: wireMetrics(bReportData),
  })
  await page.getByRole('heading', { name: '6件のタスクを提出' }).waitFor()

  // Copy Markdown: must contain only B's sanitized counts and zero worktree IDs/paths.
  await page.locator('[data-action="copy-markdown"]').click()
  await page.locator('.report-copy-status').getByText('匿名化済み Markdown をコピーしました', { exact: false }).waitFor()
  const copied = await page.evaluate(() => window.__copied)
  assert.equal(copied.length, 1)
  assert.match(copied[0], /\| Observations \| 37 \|/)
  assert.match(copied[0], /\| Distinct tasks delivered \| 6 \|/)
  assert.doesNotMatch(copied[0], /wt_a|wt_b|PLAN-001|host-|private|\/tmp|\/Users/)

  // Clipboard denied triggers readonly textarea fallback with focus and selection.
  await page.evaluate(() => { window.__clipboardFail = true })
  await page.locator('[data-action="copy-markdown"]').click()
  const fallbackArea = page.locator('#report-markdown')
  await fallbackArea.waitFor()
  assert.equal(await fallbackArea.evaluate(el => el.readOnly && el === document.activeElement && el.selectionEnd === el.value.length), true)

  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  await s.take('unsubscribe', { worktree_id: 'wt_b', subscription_id: 'sr-b' }, peerB)
  assert.deepEqual(errors, [])
})

test('320/420 widths, light/dark themes, long labels, reduced motion, keyboard focus and denied permission states', async t => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const errors = []

  const longRef = 'PLAN12345678901234567890-TASK12345678901234567890'
  const longBranch = 'feature/pyramid-5.4-worktree-identity-very-long-branch-name-segment-01'
  const pausedLong = present(sample({
    plan: longRef,
    outcome: 'OUTCOME123456789012345-LONG12345678901234567890',
    action: 'paused',
    task: 'RESEARCH12345678901234-ITEM12345678901234567890',
    blocker: undefined,
    savedTask: 'RESEARCH12345678901234-ITEM12345678901234567890',
    checkpoint: 4,
    handoff: 4,
    sourceCheck: 'stale',
    proof: 'QA123456789012345678901-PROOF123456789012345678',
  }), longBranch)
  const conflictLong = present(sample({
    plan: longRef,
    action: 'batch',
    task: 'CHECK12345678901234567-CONFLICT1234567890123456',
    blocker: 'conflict',
    related: 'CORE123456789012345678-LOCKED123456789012345678',
    gate: 'failed',
  }, { conflicts: 3, blocked: 2 }), longBranch)

  for (const width of [320, 420]) {
    for (const theme of ['light', 'dark']) {
      const page = await browser.newPage({ viewport: { width, height: 680 }, colorScheme: theme, reducedMotion: 'reduce' })
      page.setDefaultTimeout(5500)
      page.on('pageerror', err => errors.push(err.message))
      let reply = pausedLong
      await mount(page, () => reply, { simulated: true })
      await page.addScriptTag({ content: axe.source })
      await page.locator('html.' + theme).waitFor()

      // Verify reduced-motion preference disables button scale transition.
      const motion = await page.evaluate(() => ({
        reduced: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        duration: getComputedStyle(document.getElementById('refresh')).transitionDuration,
      }))
      assert.equal(motion.reduced, true)
      assert.equal(motion.duration, '0s')

      // Verify paused long-label view, non-color text labels, keyboard disclosure and no horizontal overflow.
      await page.getByRole('heading', { name: '引き継ぎ条件を確認' }).waitFor()
      assert.equal(await page.locator('#project').textContent(), longRef)
      const savedSummary = page.locator('details[data-key="monitor-saved"] summary')
      await savedSummary.focus()
      await page.keyboard.press('Enter')
      assert.equal(await savedSummary.evaluate(el => el.parentElement.open && el === document.activeElement), true)
      assert.match(await page.locator('#disclosures').innerText(), /ソース変更あり/)
      await assertAccessible(page, width, `adapt54-paused-${width}-${theme}`)

      // Verify conflict state at both widths and themes.
      reply = conflictLong
      await page.locator('#refresh').click()
      await page.getByText('書き込み範囲が競合', { exact: false }).first().waitFor()
      assert.equal(await page.locator('#focus').getAttribute('data-emphasis'), 'attention')
      await assertAccessible(page, width, `adapt54-conflict-${width}-${theme}`)

      // Verify denied / unavailable error states at both widths and themes.
      reply = { kind: 'denied' }
      await page.locator('#refresh').click()
      await page.getByRole('heading', { name: 'ワークスペースにアクセスできません' }).waitFor()
      assert.equal(await page.locator('nav').isVisible(), false)
      await assertAccessible(page, width, `adapt54-denied-${width}-${theme}`)

      reply = { kind: 'unavailable' }
      await page.locator('#refresh').click()
      await page.getByRole('heading', { name: 'Monitor に未接続' }).waitFor()
      await assertAccessible(page, width, `adapt54-unavailable-${width}-${theme}`)

      await page.close()
    }
  }
  assert.deepEqual(errors, [])
})
