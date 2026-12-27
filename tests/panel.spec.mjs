import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { chromium } from 'playwright'
import axe from 'axe-core'
import { bridge } from './bridge.mjs'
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
  assert.deepEqual(await page.locator('nav button').allTextContents().then(a => a.map(x => x.trim())), ['监控', '质量', '效能'])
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
  const host = bridge(() => ({ workspaceId: 'local', terminals: [] }))
  await mount(page, host.request)
  await page.goto('https://panel.test/panel.html?fixture=true')
  await page.getByRole('heading', { name: 'Monitor 未连接' }).waitFor()
  await page.addScriptTag({ content: axe.source })
  assert.equal(await page.locator('nav').isVisible(), false)
  assert.equal(await page.locator('aside').count(), 0)
  assert.ok(host.calls.length >= 2)
  assert.doesNotMatch(await page.locator('body').innerText(), /订单服务|模拟数据/)
  for (const theme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: theme })
    await page.locator('html.' + theme).waitFor()
    await check(page, 'unavailable-320-' + theme)
  }
})
