import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import axe from 'axe-core'
import { mount } from '../dev/host.mjs'
import { service } from './service.mjs'
import { response } from '../dist/plugin/src/protocol.ts'
import { present } from '../dist/plugin/src/presentation.ts'
import { next } from '../dist/plugin/src/workflow.ts'
import { withLocale } from '../dist/plugin/src/i18n.ts'

const task = {
  id: 'TASK-1',
  title: 'A <img src=x> & "quote"',
  kind: 'implementation',
  execution: 'implemented',
  verification: 'passed',
  requirements: ['REQ-1'],
  criteria: ['Required result'],
  evidence: ['Saved run'],
  scopes: ['src/app.ts'],
  proof: 'current',
}
const gate = {
  id: 'GATE-1',
  title: 'Review',
  kind: 'audit',
  execution: 'planned',
  verification: 'pending',
  requires: [task.id],
  requirements: ['REQ-1'],
  criteria: ['Review completed'],
  evidence: ['Review result'],
}
const evt = (type, minute) => ({ node: task.id, type, at: '2026-12-29T00:0' + minute + ':00Z' })
const plan = {
  title: 'Project with a very long name '.repeat(5),
  nodes: [task, gate],
  gate: gate.id,
  serial: [task.id],
  events: [evt('task.taken', 1), evt('task.implemented', 3), evt('audit.pass', 4)],
  coverage: 'unspecified',
}
const known = (value) => ({ state: 'known', value })
const wire = {
  kind: 'snapshot',
  worktree_id: 'wt_a',
  cursor: 'c1',
  as_of: '2026-12-30T00:00:00Z',
  freshness: 'current',
  metrics: {
    implemented: known(1),
    verified: known(1),
    gates: known(1),
    primary: known(2),
    measured_tokens: known(150),
    'measured_tokens.plan': known(20),
    'measured_tokens.execute': known(110),
    'measured_tokens.test': known(20),
    qa_passed: known(17),
    qa_failed: known(2),
    qa_skipped: known(1),
  },
  insights: {
    plan: 'PLAN-1',
    revision: 1,
    version: 3,
    lifecycle: 'active',
    verification: 'passed',
    joint: 'waiting',
    series: [{ dimension: 'role', label: 'advisor', measured: 10, attempts: 2 }],
  },
  plan,
}
const parse = (result) => response({ jsonrpc: '2.0', id: 'r', result }, 'r', 'snapshot', 'wt_a').reading

test('typed plan rejects mixed data and preserves omitted definitions, trace, histories and paused plans', () => {
  const planView = present(parse(wire)).plan
  assert.equal(planView.monitor.qa.traced, 1)
  assert.equal(planView.monitor.qa.judged, 1)
  assert.equal(planView.monitor.workTime.medianMs, 120000)
  assert.equal(planView.attempts, 2)
  assert.equal(next({ ...planView, lifecycle: 'paused' })[0][2], '計画は一時停止中です')
  assert.throws(() => parse({ ...wire, freshness: 'stale' }))
  assert.throws(() => parse({ ...wire, plan_omitted: 'size' }))
  for (const node of [
    { ...task, owner: 'private' },
    { ...task, requires: ['foreign'] },
    { ...task, id: gate.id },
    { ...task, pause: { mode: 'hold' } },
  ]) {
    assert.throws(() => parse({ ...wire, plan: { ...plan, nodes: [node, gate] } }))
  }
  const kinds = ['outcome', 'contract', 'implementation', 'integration', 'risk-control', 'research']
  const mixed = [...kinds.map((kind) => ({ ...task, id: kind.toUpperCase(), kind, verification: 'unverified' })), { ...gate, requires: [] }]
  const { roles } = present(parse({ ...wire, metrics: { measured_tokens: known(1) }, plan: { ...plan, nodes: mixed, gate: gate.id, serial: [], events: [] } })).plan.monitor
  assert.deepEqual(Object.values(roles).map((role) => role.tasks), [
    ['OUTCOME', 'CONTRACT'], ['IMPLEMENTATION', 'INTEGRATION', 'RISK-CONTROL'], ['GATE-1'], ['RESEARCH'],
  ])
  const reduced = { ...task, counts: [1, 1] }
  for (const key of ['criteria', 'evidence', 'scopes']) delete reduced[key]
  const compact = present(parse({ ...wire, plan: { ...plan, nodes: [reduced, gate], omitted: 8 } })).plan
  assert.deepEqual(compact.monitor.qa.coverageGaps, [])
  assert.equal(compact.monitor.qa.judged, 0)
  assert.equal(compact.definitions[0].pending, true)
})

const counts = { passed: 5, failed: 1, skipped: 2 }
const report = {
  id: 'REF-ABC',
  at: '2026-12-29T00:00:00Z',
  task: task.id,
  attempt: 2,
  coverage: {
    scope: 'changed',
    base: 'abcdef123456',
    files: 2,
    covered: 3,
    total: 4,
    uncovered: ['src/<span>.ts:23'],
  },
  tests: { format: 'vitest', ...counts },
}
const history = [
  { task: task.id, round: 1, ...counts },
  { task: task.id, round: 2, passed: 7, failed: 0, skipped: 0 },
]
const observed = { ...wire, plan: { ...plan, measurements: { runs: [report], history } } }

test('reports stay distinct from the gate and reject unbound or unsafe samples', () => {
  const result = present(parse(observed)).plan
  assert.equal(result.coverage, undefined)
  assert.equal(result.measurements.runs[0].coverage.covered, 3)
  assert.equal(result.measurements.history[1].passed, 7)
  const read = (measurements) => parse({ ...wire, plan: { ...plan, measurements } })
  for (const m of [
    { history: [...history, history[0]] },
    { history: [{ ...history[0], task: 'TASK-99' }] },
    { runs: [report, report] },
    { runs: [{ ...report, tests: null }] },
    { runs: [{ ...report, task: 'TASK-99' }] },
    { runs: [{ ...report, attempt: 0 }] },
    { runs: [{ ...report, at: 'now' }] },
    { runs: [{ ...report, tests: { ...report.tests, passed: -1 } }] },
    { issue: 'stale', runs: [report] },
    { issue: 'other' },
    ...[
      { files: 0 },
      { base: 'abc' },
      { covered: 5 },
      { uncovered: ['a/../file:1'] },
      { uncovered: ['/secret:12'] },
      { raw: 'x' },
    ].map((patch) => ({ runs: [{ ...report, coverage: { ...report.coverage, ...patch } }] })),
  ])
    assert.throws(() => read(m))
  const partial = present(
    parse({
      ...wire,
      metrics: {
        ...wire.metrics,
        measured_tokens: { state: 'partial', reason: 'incomplete', value: 7 },
        'meter.codex': known(1),
        'meter.receipts': known(1),
        receipts: known(3),
      },
    }),
  ).plan
  assert.match(partial.usage, /一部.*7/)
  assert.match(partial.usageNote, /Codex.*計画の実行記録を 3 件.*一部/)
})

test('measurement negotiation works separately from legacy detail requests', async (t) => {
  const s = await service(t)
  const pending = s.host.request('readPanel', null)
  const hello = await s.take('hello')
  s.reply(hello, {
    kind: 'hello',
    major: 1,
    minor: 1,
    capabilities: ['snapshot', 'subscribe', 'insights', 'plan_details', 'inspect', 'measurements'],
  })
  s.reply(
    await s.take('snapshot', { worktree_id: 'wt_a', details: true, measurements: true }, hello.socket),
    observed,
  )
  s.acknowledge(await s.take('subscribe', { worktree_id: 'wt_a', after: 'c1' }, hello.socket), 'sub')
  assert.equal((await pending).plan.measurements.history.length, 2)
})

test('explicit detail negotiation, cursor-bound inspection and late workspace replacement', async (t) => {
  const s = await service(t)
  const hello = async () => {
    const h = await s.take('hello')
    s.reply(h, {
      kind: 'hello',
      major: 1,
      minor: 1,
      capabilities: ['snapshot', 'subscribe', 'insights', 'plan_details', 'inspect'],
    })
    return h.socket
  }
  const reading = s.host.request('readPanel', null)
  const peer = await hello()
  s.reply(await s.take('snapshot', { worktree_id: 'wt_a', details: true }, peer), wire)
  s.acknowledge(await s.take('subscribe', { worktree_id: 'wt_a', after: 'c1' }, peer), 'sub')
  assert.equal((await reading).plan.graph, 3)
  assert.equal(await s.host.request('inspectPlan', { selection: 'node:outside', graph: 3 }), null)
  const selection = 'node:TASK-1'
  const request = () => s.host.request('inspectPlan', { selection, graph: 3 })
  const valid = request()
  const lookup = await s.take('inspect', { worktree_id: 'wt_a', selection, after: 'c1' }, await hello())
  const result = {
    kind: 'inspection',
    worktree_id: 'wt_a',
    cursor: 'c1',
    selection,
    view: { definition: task, proofs: [{ index: 0, action: 'reuse', audited: 1 }] },
  }
  s.reply(lookup, result)
  assert.equal((await valid).definition.evidence[0].audited, 1)
  const swapped = request()
  s.reply(await s.take('inspect', undefined, await hello()), { ...result, cursor: 'other' })
  assert.equal(await swapped, null)
  const pending = request()
  await s.take('inspect', undefined, await hello())
  s.focus(1)
  assert.equal(await pending, null)
})

test('interactive tiers, escaped task detail, role charts and navigation survive language, theme and width changes', async (t) => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({
    viewport: { width: 320, height: 800 },
    colorScheme: 'light',
    reducedMotion: 'reduce',
  })
  page.setDefaultTimeout(4000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await mount(page, async (method, input, signal) => {
    if (method === 'followPanel')
      return new Promise((resolve) => signal.addEventListener('abort', () => resolve({ kind: 'restart' })))
    if (method === 'inspectPlan') return null
    return withLocale(input?.language ?? 'ja', () => present(parse(observed)))
  })
  const loc = (s) => page.locator(s)
  const click = (s) => loc(s).first().click()
  const back = () => page.keyboard.press('Escape')
  const switchLanguage = async (lang) => {
    const name = lang === 'en' ? '英語に切り替える' : 'Switch to Japanese'
    await page.getByRole('button', { name }).click()
    await loc('html[lang=' + lang + '] #plan button[data-language]').waitFor()
  }
  assert.equal(await loc('html').getAttribute('lang'), 'ja')
  await page.addScriptTag({ content: axe.source })
  async function accessible() {
    const issues = await page.evaluate(async () =>
      (await window.axe.run(document)).violations.map((i) => [
        i.id,
        i.nodes.slice(0, 2).map((n) => n.target),
      ]),
    )
    assert.deepEqual(issues, [])
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), page.viewportSize().width)
  }
  await accessible()
  await click('.tier[data-level=gates]')
  await click('.metric .rows button')
  await click('.rows [data-nav="node:TASK-1"]')
  assert.equal(await loc('img').count(), 0)
  assert.match(await loc('.content').innerText(), /Required result.*Saved run.*src\/app.ts/s)
  await back()
  await back()
  await back()
  await loc('.stat[data-level=implemented]').press('Enter')
  await click('[data-filter=ok]')
  await click('.metric .rows button')
  await back()
  assert.equal(await loc('[data-filter=ok]').getAttribute('aria-pressed'), 'true')
  await back()
  await click('[data-page=quality]')
  assert.match(await loc('.content').innerText(), /成功\s*17\s*失敗\s*2\s*スキップ\s*1/s)
  assert.match(await loc('.report-run').innerText(), /変更行カバレッジ.*75%/s)
  await click('.measured-lines summary')
  assert.match(await loc('.measured-lines code').textContent(), /<span>/)
  await click('.test-log summary')
  assert.equal(await loc('.test-log tbody tr').count(), 2)
  await accessible()
  await click('.test-log button')
  assert.match(await loc('.content').innerText(), /テスト履歴/)
  await switchLanguage('en')
  assert.match(await loc('.content').innerText(), /Test history/)
  assert.equal(await loc('.headline h2').textContent(), task.title)
  assert.equal(await loc('img').count(), 0)
  await switchLanguage('ja')
  assert.match(await loc('.content').innerText(), /テスト履歴/)
  await back()
  await click('[data-page=performance]')
  assert.equal(await loc('.crew button svg').count(), 5)
  await accessible()
  await click('[data-persona=execute]')
  assert.equal(await loc('.bar-keys button[aria-pressed=true]').innerText(), '実装')
  const plot = loc('.chart svg')
  const before = await plot.getAttribute('aria-valuenow')
  await plot.press('ArrowLeft')
  assert.notEqual(await plot.getAttribute('aria-valuenow'), before)
  const box = await plot.boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + 20)
  await page.mouse.down()
  await page.mouse.move(box.x + 20, box.y + 20, { steps: 5 })
  await page.mouse.up()
  assert.ok(Number(await plot.getAttribute('aria-valuenow')) < 0)
  await loc('[data-key=bar0]').focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await loc('[data-persona=check][aria-pressed=true]').waitFor()
  assert.equal(await page.evaluate(() => document.activeElement.dataset.key), 'bar2')
  await click('[data-key=data]')
  await click('.data-list button')
  await loc('[data-persona=plan][aria-pressed=true]').waitFor()
  await click('[data-persona=advise]')
  assert.equal(await loc('.role-metric .number').innerText(), '2')
  await click('[data-persona=readiness]')
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.setViewportSize({ width: 245, height: 800 })
  await accessible()
  await click('[data-key=data]')
  assert.equal(await loc('[data-key=data]').innerText(), 'データ')
  await switchLanguage('en')
  assert.deepEqual(await loc('.crew button').allInnerTexts(), ['Plan', 'Build', 'Verify', 'Advise', 'Readiness'])
  assert.deepEqual(await loc('.crew button').evaluateAll(items => items.map(item => item.title)), [
    'Planner', 'Implementer', 'Verifier', 'Advisor', 'Acceptance readiness',
  ])
  // No role name breaks in the middle of a word, whatever the width.
  for (const width of [320, 376, 245]) {
    await page.setViewportSize({ width, height: 800 })
    assert.deepEqual(await loc('.crew button').evaluateAll(items => items.map(item => {
      const range = document.createRange()
      range.selectNodeContents([...item.childNodes].find(node => node.nodeType === 3 && node.data.trim()))
      return new Set([...range.getClientRects()].map(line => line.top)).size
    })), [1, 1, 1, 1, 1], String(width))
  }
  assert.equal(await loc('[data-key=data]').innerText(), 'Data')
  assert.equal(await loc('[data-persona=readiness]').getAttribute('aria-pressed'), 'true')
  assert.equal(await loc('[data-key=data]').getAttribute('aria-pressed'), 'true')
  await accessible()
  await click('[data-nav="quality:gaps"]')
  assert.match(await loc('.content').innerText(), /Passed\s*17\s*Failed\s*2\s*Skipped\s*1/s)
  assert.match(await loc('.report-run').innerText(), /Changed-line coverage.*75%/s)
  await back()
  assert.equal(await loc('[data-persona=readiness]').getAttribute('aria-pressed'), 'true')
  assert.deepEqual(errors, [])
})

test('refresh keeps the current tab, chart choices and valid return path but never old task content', async (t) => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ reducedMotion: 'reduce' })
  page.setDefaultTimeout(3500)
  const pending = { ...task, verification: 'pending' }
  const metrics = { ...observed.metrics, verified: known(0) }
  let full = present(parse({ ...observed, metrics, plan: { ...observed.plan, nodes: [pending, gate] } }))
  let inspections = 0
  await mount(page, (method) => {
    if (method === 'inspectPlan') {
      inspections++
      return null
    }
    return full
  }, { simulated: true })
  const loc = (s) => page.locator('#plan ' + s)
  const click = (s) => loc(s).first().click()
  const refresh = async (graph, changes = {}) => {
    full = { ...full, plan: { ...full.plan, graph, ...changes } }
    await click('[data-nav=refresh]')
    await loc('.foot').getByText('グラフ v' + graph, { exact: false }).waitFor()
  }
  await click('[data-page=quality]')
  await click('[data-filter=gaps]')
  await click('.test-log summary')
  await refresh(4)
  assert.equal(await loc('[data-page=quality]').getAttribute('aria-current'), 'page')
  assert.equal(await loc('[data-filter=gaps]').getAttribute('aria-pressed'), 'true')
  assert.ok(await loc('.test-log[open]').isVisible())
  await click('[data-page=performance]')
  await click('[data-persona=execute]')
  await click('[data-key="2D"]')
  await refresh(5, { revision: 2 })
  assert.equal(await loc('[data-persona=execute]').getAttribute('aria-pressed'), 'true')
  assert.equal(await loc('.bar-keys button[aria-pressed=true]').innerText(), '実装')
  assert.equal(await loc('[data-key="2D"]').getAttribute('aria-pressed'), 'true')
  await click('[data-key=session]')
  await refresh(6)
  assert.equal(await loc('[data-key=session]').getAttribute('aria-pressed'), 'true')
  await click('[data-page=monitor]')
  await click('.stat[data-level=implemented]')
  await click('[data-filter=ok]')
  await click('.metric .rows button')
  await loc('.inspect-status').getByText('最新の記録を確認できません', { exact: false }).waitFor()
  const definitions = full.plan.definitions.map(d => ({ ...d, criteria: ['Updated condition'] }))
  await refresh(7, { definitions })
  await loc('.inspect-status').getByText('最新の記録を確認できません', { exact: false }).waitFor()
  assert.equal(inspections, 2)
  assert.match(await loc('.content').innerText(), /Updated condition/)
  assert.doesNotMatch(await page.locator('body').textContent(), /Required result/)
  const monitor = { ...full.plan.monitor, items: full.plan.monitor.items.filter(n => n.id !== task.id) }
  await refresh(8, { monitor })
  assert.equal(await loc('[data-filter=ok]').getAttribute('aria-pressed'), 'true')
  assert.equal(await loc('.inspect-status').count(), 0)
  await page.keyboard.press('Escape')
  await click('[data-page=quality]')
  await refresh(9, { planId: 'PLAN-2' })
  assert.equal(await loc('[data-page=monitor]').getAttribute('aria-current'), 'page')
  await click('[data-page=performance]')
  assert.equal(await loc('[data-persona=plan]').getAttribute('aria-pressed'), 'true')
  assert.equal(await loc('[data-key="3D"]').getAttribute('aria-pressed'), 'true')
})

test('a tab selected on the initial summary survives the first full snapshot, but not a branch change', async (t) => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ reducedMotion: 'reduce' })
  page.setDefaultTimeout(3500)
  let reading = present(parse({ ...wire, plan: undefined }))
  await mount(page, () => reading, { simulated: true })
  await page.locator('#compact [data-page=quality]').click()
  reading = present(parse(observed))
  await page.locator('#refresh').click()
  await page.locator('#plan [data-page=quality][aria-current=page]').waitFor()
  await page.locator('.test-log summary').click()
  const next = Promise.withResolvers()
  reading = next.promise
  const cleared = await page.evaluate(() => {
    window.changeWorkspace({ context: { workspaceId: 'new', branch: 'main' } })
    return document.getElementById('plan').textContent
  })
  assert.equal(cleared, '')
  next.resolve(present(parse(observed)))
  await page.locator('#plan [data-page=monitor][aria-current=page]').waitFor()
  await page.locator('#plan [data-page=quality]').click()
  assert.equal(await page.locator('.test-log[open]').count(), 0)
  const switchBranch = branch => page.evaluate(branch => {
    window.changeWorkspace({ context: { workspaceId: 'new', branch } })
  }, branch)
  await switchBranch('main')
  assert.equal(await page.locator('#plan [data-page=quality]').getAttribute('aria-current'), 'page')
  await switchBranch('other')
  await page.locator('#plan [data-page=monitor][aria-current=page]').waitFor()
})

test('resync keeps only navigation for the same plan and clears it on a workspace change', async (t) => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ reducedMotion: 'reduce' })
  page.setDefaultTimeout(3500)
  const full = present(parse(wire))
  const stale = present(parse({ ...wire, freshness: 'stale', insights: undefined, plan: undefined }))
  let next
  const reset = () => {
    next = Promise.withResolvers()
  }
  reset()
  const send = async (value) => {
    const resolve = await next.promise
    reset()
    resolve(value)
  }
  await mount(page, async (method, input, signal) => {
    if (method === 'readPanel') return full
    if (method === 'inspectPlan') return null
    return new Promise((resolve) => {
      next.resolve(resolve)
      signal.addEventListener('abort', () => resolve({ kind: 'restart' }))
    })
  })
  const loc = (s) => page.locator(s)
  await loc('#plan [data-page=performance]').click()
  await loc('[data-persona=execute]').click()
  await send(stale)
  await loc('#compact [data-page=performance][aria-current=page]').waitFor()
  assert.equal(await loc('#plan').textContent(), '')
  await send(stale)
  await send(full)
  await loc('[data-persona=execute][aria-pressed=true]').waitFor()
  assert.equal(await loc('.bar-keys button[aria-pressed=true]').innerText(), '実装')
  await loc('#plan [data-page=monitor]').click()
  await loc('.stat[data-level=implemented]').click()
  await loc('[data-filter=ok]').click()
  await loc('.metric .rows button').first().click()
  await loc('.content').getByText('Required result', { exact: false }).first().waitFor()
  await send({ kind: 'resync' })
  await loc('#empty').waitFor()
  assert.doesNotMatch(await loc('body').textContent(), /Required result|Saved run/)
  await send(full)
  await loc('.content').getByText('Required result', { exact: false }).first().waitFor()
  await page.keyboard.press('Escape')
  await loc('[data-filter=ok][aria-pressed=true]').waitFor()
  await send(stale)
  await loc('#compact [data-page=quality]').click()
  await send(full)
  await loc('#plan [data-page=quality][aria-current=page]').waitFor()
  await send(stale)
  await loc('#compact [data-page=quality][aria-current=page]').waitFor()
  await page.evaluate(() => window.changeWorkspace({ context: { workspaceId: 'other' } }))
  await loc('#plan [data-page=monitor][aria-current=page]').waitFor()
  await loc('#plan [data-page=performance]').click()
  assert.equal(await loc('[data-persona=plan]').getAttribute('aria-pressed'), 'true')
})

test('worker-only measurements stay scoped and never duplicate the host ledger', () => {
  const subtotal = {
    'worker.total_tokens': known(1234), 'worker.turns': known(2), 'worker.input_tokens': known(1100),
    'worker.cached_input_tokens': known(700), 'worker.output_tokens': known(134),
    'worker.reasoning_output_tokens': known(12), 'meter.codex': known(1), 'meter.worker': known(1),
  }
  const alone = present(parse({ ...wire, metrics: { ...subtotal, estimated_tokens: known(900) } }))
  assert.equal(alone.plan.usage, '本体 · 1,234')
  assert.match(alone.plan.usageNote, /2 ターン.*1,234.*キャッシュ 700 を含む.*推論 12 を含む.*\/hooks/)
  const page = alone.pages.performance
  assert.equal(page.headline, '1,234 トークン')
  assert.equal(page.performance.measured, '1,234')
  assert.equal(page.performance.split, undefined)
  assert.equal(page.performance.provider.bars[0].measured, 1234)
  assert.equal(page.disclosures[1].lines[0][1], '1,100')
  const both = present(parse({ ...wire, metrics: { ...wire.metrics, ...subtotal } }))
  assert.equal(both.plan.usage, '150')
  assert.match(both.plan.usageNote, /重複する可能性/)
  assert.equal(both.pages.performance.headline, '150 トークン')
  assert.equal(both.pages.performance.disclosures[1].lines[0][1], '不明')
  assert.equal(present(parse({ ...wire, metrics: { ...subtotal, 'worker.turns': known(0) } })).plan.usage, undefined)
  assert.equal(present(parse({ ...wire, metrics: { ...subtotal, 'worker.total_tokens': known(1233) } })).plan.usage, undefined)
})
