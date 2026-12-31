import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'
import { sample } from '../dev/sample.ts'
import { mount } from '../dev/host.mjs'
import { present } from '../dist/src/presentation.ts'

test('coverage, independent review, and joint acceptance are separate verdicts', () => {
  const qa = present(sample({ gate:'passed', verification:'passed', joint:'waiting' })).pages.quality
  assert.equal(qa.headline,'覆盖率检查通过')
  assert.match(qa.note,/前置项/)
  assert.deepEqual(qa.quality.steps.map(r=>r[1]),['已返回','7','已通过','待前置项'])
  assert.equal(qa.quality.percent,'88%') // never recompute a verdict from this comparison
  assert.deepEqual(qa.rows.map(r=>r.value),['8 / 8','87.5%','75%'])
  const stale = present({...sample(),freshness:'stale'}).pages.quality
  assert.equal(stale.quality.gate,'stale')
  assert.equal(stale.quality.steps.at(-1)[1],'未确认')
  assert.doesNotMatch(JSON.stringify(stale),/QA-016|API-202/)
})

test('unknown freshness and gaps never assert a source change or a complete audit history', () => {
  const unknown = present({ ...sample(), freshness: 'unknown', insights: undefined }).pages.quality
  assert.equal(unknown.quality.gate, 'unavailable')
  assert.doesNotMatch(JSON.stringify(unknown), /来源已变化|已过期/)
  const summary = present({ ...sample(), freshness: 'stale', insights: undefined }).pages.monitor
  assert.equal(summary.rows.find(row => row.label === '已验证').value, '6')
  assert.match(summary.rows.at(-1).label, /历史审计/)
  const pages = present(sample({}, { missing_versions: 2 })).pages
  assert.match(pages.quality.disclosures.at(-1).hint, /最近可见/)
  for (const view of [pages.quality, pages.monitor]) {
    assert.ok(view.disclosures.some(d => d.lines.some(([k, v]) => k === '缺失版本' && v === '2')))
  }
})

test('Quality can be inspected with a keyboard without executing anything', async t => {
  const browser=await chromium.launch()
  t.after(()=>browser.close())
  const calls=[]
  for (const width of [320,420]) {
    const page=await browser.newPage({viewport:{width,height:620},colorScheme:width === 320 ? 'light' : 'dark'})
    page.setDefaultTimeout(4000)
    let reply
    for (const [gate,headline] of Object.entries({
      passed:'覆盖率检查通过', stale:'需要更新覆盖证据', unavailable:'覆盖率尚未确认',
      disabled:'未启用覆盖率门槛', not_applicable:'本次不适用', failed:'覆盖率未达标',
    })) {
      const missing = ['unavailable','disabled','not_applicable'].includes(gate)
      const facts = {gate, joint:gate === 'passed' ? 'absent':'waiting', audit:'passed',
        proof:missing ? undefined:'QA-012345678901234567890123', sourceCheck:gate === 'stale' ? 'stale':'unknown'}
      reply=present(sample(facts,missing ? {
        coverage_bp:null, threshold_bp:null, covered_lines:null, total_lines:null,qa_passed:null,qa_failed:null,qa_skipped:null,
      } : gate==='passed' ? { coverage_bp:9600,covered_lines:48 } : {}))
      if (gate === 'passed') {
        await mount(page,(name,input)=>{
          calls.push(name)
          assert.equal(input,null)
          return reply
        },{simulated:true})
        await page.locator('[data-page=quality]').first().click()
        assert.match(await page.locator('.checks').innerText(),/未设置/)
      } else await page.locator('#refresh').click()
      await page.getByRole('heading',{name:headline}).waitFor()
      assert.equal(await page.locator('.dial b').textContent(),missing?'—':gate==='passed'?'96%':'88%')
      assert.equal(await page.locator('.tests b').first().textContent(),missing?'未知':'36')
      assert.equal(await page.locator('main button').count(),4)
      const evidence=page.locator('details[data-key="quality-evidence"] summary')
      await evidence.focus()
      if (gate !== 'passed') {
        assert.ok(await page.locator('details[data-key="quality-evidence"][open]').isVisible())
        await page.keyboard.press('Enter')
        assert.equal(await page.locator('details[open]').count(),0)
      }
      await page.keyboard.press('Enter')
      assert.match(await page.locator('details[open]').innerText(),missing?/缺少引用/:/QA-012345678901234567890123/)
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width)
      if(process.env.SCREENSHOTS){
        mkdirSync(process.env.SCREENSHOTS,{recursive:true})
        await page.screenshot({path:process.env.SCREENSHOTS+'/quality-'+gate+'-'+width+'.png',fullPage:true})
      }
    }
    await page.close()
  }
  assert.deepEqual(new Set(calls),new Set(['readPanel']))
})
