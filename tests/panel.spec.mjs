import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { chromium } from 'playwright'
import axe from 'axe-core'
import { service } from './service.mjs'
import { mount } from '../dev/host.mjs'
import { simulated } from '../dev/sample.ts'

const screenshots = process.env.SCREENSHOTS
if (screenshots) mkdirSync(screenshots, { recursive: true })

async function check(page, name) {
  const width = page.viewportSize().width
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
  const failures = await page.evaluate(async () => {
    const result = await window.axe.run(document)
    return result.violations.map(v => [v.id, v.nodes.map(n => n.failureSummary)])
  })
  assert.deepEqual(failures, [])
  if (screenshots) await page.screenshot({ path: join(screenshots, name + '.png'), fullPage: true })
}

test('packaged sidebar presented by an offline, simulated browser host', async t => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ reducedMotion: 'reduce' })
  page.setDefaultTimeout(5500)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  let reply = simulated
  await mount(page, (name, input) => {
    assert.equal(name, 'readPanel')
    assert.equal(input, null)
    return reply
  }, { simulated: true })
  await page.addScriptTag({ content: axe.source })
  assert.ok(await page.getByText('模拟数据 · 离线预览').isVisible())
  assert.deepEqual(await page.locator('nav button').allTextContents().then(a => a.map(x => x.trim())), ['监控', '质量', '效能', '周报'])
  for (const width of [320, 420]) {
    await page.setViewportSize({ width, height: 590 })
    for (const theme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: theme })
      await page.locator('html.' + theme).waitFor()
      await page.locator('#refresh').focus()
      for (const [route, view] of Object.entries(simulated.pages)) {
        await page.keyboard.press('Tab')
        await page.keyboard.press('Enter')
        assert.equal(await page.locator('nav [aria-current="page"]').getAttribute('data-page'), route)
        assert.equal(await page.locator('#headline').textContent(), view.headline)
        assert.deepEqual(await page.locator('dd').allTextContents(), view.rows.map(r => r.value))
        await check(page, [route, width, theme].join('-'))
      }
    }
  }
  reply = { ...simulated, project: '<b>literal title</b>', branch: 'long'.repeat(128) }
  await page.locator('#refresh').click()
  await page.locator('main[aria-busy="false"]').waitFor()
  assert.equal(await page.locator('#project').textContent(), reply.project)
  assert.equal(await page.locator('#project b').count(), 0)
  reply = { kind: 'workspace' }
  await page.evaluate(() => window.changeWorkspace({ context: null }))
  await page.getByRole('heading', { name: '请选择工作区' }).waitFor()
  assert.doesNotMatch(await page.locator('#dashboard').textContent(), /longlong|literal title/)
  assert.equal(await page.locator('#branch').getAttribute('title'), null)
  assert.deepEqual(errors, [])
})

test('a disconnected sidebar shows no synthetic data, even with a fake override in the URL', async t => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 320, height: 500 } })
  page.setDefaultTimeout(5500)
  let kind = 'unavailable'
  let calls = 0
  await mount(page, () => { calls++; return { kind } })
  await page.goto('https://panel.test/panel.html?fixture=true')
  await page.getByRole('heading', { name: 'Monitor 未连接' }).waitFor()
  await page.addScriptTag({ content: axe.source })
  assert.equal(await page.locator('nav').isVisible(), false)
  assert.equal(await page.locator('aside').count(), 0)
  assert.ok(calls >= 2)
  assert.doesNotMatch(await page.locator('body').innerText(), /订单服务|模拟数据/)
  for (const theme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: theme })
    await page.locator('html.' + theme).waitFor()
    await check(page, 'unavailable-320-' + theme)
  }
  for (const state of ['unregistered', 'remote', 'revoked', 'denied', 'incompatible', 'protocol']) {
    kind = state
    await page.locator('#refresh').click()
    await page.locator('main[aria-busy="false"]').waitFor()
    assert.equal(await page.locator('nav').isVisible(), false)
    assert.ok((await page.locator('#recovery').textContent()).length > 0)
    await check(page, state + '-320-dark')
  }
})

test('scope changes recheck transient misses, cancel obsolete retries and stop at a confirmed miss', async t => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage()
  page.setDefaultTimeout(5000)
  const queue = [{ ...simulated, project: 'Previous' }]
  const transient = Promise.withResolvers()
  let reads = 0
  await mount(page, name => {
    assert.equal(name, 'readPanel')
    reads++
    if (reads === 5) transient.resolve()
    return queue.shift() ?? { kind: 'unregistered' }
  }, { simulated: true })
  const change = workspaceId => page.evaluate(workspaceId => {
    window.changeWorkspace({ context: { workspaceId, branch: 'main' } })
    return document.querySelector('#dashboard').textContent
  }, workspaceId)
  await page.evaluate(() => {
    window.messages = []
    const title = document.getElementById('message')
    new MutationObserver(() => window.messages.push(title.textContent)).observe(title, { childList: true })
  })
  queue.push({ kind: 'workspace' }, { kind: 'unregistered' }, { ...simulated, project: 'Current' })
  assert.doesNotMatch(await change('current'), /Previous/)
  await page.getByText('Current', { exact: true }).waitFor()
  assert.deepEqual(await page.evaluate(() => window.messages), ['正在读取工作区…'])
  assert.equal(reads, 4)
  assert.doesNotMatch(await change('transient'), /Current/)
  await transient.promise
  assert.equal(await page.locator('#panel').getAttribute('aria-busy'), 'true')
  await change('missing')
  await page.getByRole('heading', { name: '工作树尚未注册' }).waitFor()
  assert.equal(reads, 9)
  assert.equal(await page.locator('#panel').getAttribute('aria-busy'), 'false')
  queue.push({ ...simulated, project: 'Restored' })
  await page.locator('#refresh').click()
  await page.getByText('Restored', { exact: true }).waitFor()
  assert.equal(reads, 10)
})

test('packaged frame clears before every switch and follows the real worker over disposable IPC', async t => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 320, height: 590 }, colorScheme: 'dark' })
  page.setDefaultTimeout(5500)
  const s = await service(t)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  const initial = mount(page, (name, input, signal) => s.host.request(name, input, 'one', signal))
  const a = await s.bind('wt_a', 16, 's1')
  await initial
  await page.addScriptTag({ content: axe.source })
  const visible = async count => {
    await page.locator('dd').first().getByText(String(count), { exact: true }).waitFor()
    assert.doesNotMatch(await page.locator('body').innerText(), /private|host-|wt_|session-|8412345|999/)
  }
  const change = async index => {
    const cleared = await page.evaluate(context => {
      window.changeWorkspace({ context })
      return document.getElementById('dashboard').hidden &&
        document.querySelectorAll('#rows dd').length === 0 &&
        document.getElementById('project').textContent === ''
    }, s.focus(index))
    assert.equal(cleared, true)
  }
  await visible(16)
  await check(page, 'scoped-320-dark')
  s.hint(a, 'late')
  const previous = await s.take('snapshot')
  await change(1)
  await s.take('cancel', { request_id: previous.id }, a)
  await s.take('unsubscribe', undefined, a)
  const b = await s.bind('wt_b', 28, 's2')
  await visible(28)
  await change(0)
  await s.take('unsubscribe', undefined, b)
  const fresh = await s.bind('wt_a', 17, 's3')
  await visible(17)
  s.snapshot(previous, 999)
  s.hint(fresh, 'next')
  s.snapshot(await s.take('snapshot'), 18)
  await visible(18)
  await s.stop()
  await page.getByRole('heading', { name: 'Monitor 未连接' }).waitFor()
  assert.equal(await page.locator('#rows dd').count(), 0)
  await s.start()
  await s.hello()
  s.acknowledge(await s.take('subscribe', { worktree_id: 'wt_a', after: 'c18' }), 's4')
  s.snapshot(await s.take('snapshot'), 19)
  await visible(19)
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  await s.take('unsubscribe', { worktree_id: 'wt_a', subscription_id: 's4' })
  assert.deepEqual(s.active(), [])
  assert.equal(await page.locator('#rows dd').count(), 0)
  assert.deepEqual(errors, [])
})
