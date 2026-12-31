import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'
import { sample } from '../dev/sample.ts'
import { mount } from '../dev/host.mjs'
import { present } from '../dist/plugin/src/presentation.ts'
import { withLocale } from '../dist/plugin/src/i18n.ts'
import { blocker, coverage, coveragePercent } from '../dist/plugin/src/coverage.ts'

test('coverage, independent review, and joint acceptance are separate verdicts', () => {
  const qa = present(sample({ gate:'passed', verification:'passed', joint:'waiting' })).pages.quality
  assert.equal(qa.headline,'カバレッジ基準を達成')
  assert.match(qa.note,/前提タスク/)
  assert.deepEqual(qa.quality.steps.map(r=>r[1]),['受信済み','7','合格','前提待ち'])
  assert.equal(qa.quality.percent,'88%') // never recompute a verdict from this comparison
  assert.deepEqual(qa.rows.map(r=>r.value),['8 / 8','87.5%','75%'])
  const stale = present({...sample(),freshness:'stale'}).pages.quality
  assert.equal(stale.quality.gate,'stale')
  assert.equal(stale.quality.steps.at(-1)[1],'不明')
  assert.doesNotMatch(JSON.stringify(stale),/QA-016|API-202/)
})

test('unknown freshness and gaps never assert a source change or a complete audit history', () => {
  const unknown = present({ ...sample(), freshness: 'unknown', insights: undefined }).pages.quality
  assert.equal(unknown.quality.gate, 'unavailable')
  assert.doesNotMatch(JSON.stringify(unknown), /ソースが変更|期限切れ/)
  const summary = present({ ...sample(), freshness: 'stale', insights: undefined }).pages.monitor
  assert.equal(summary.rows.find(row => row.label === '検証済み').value, '6')
  assert.match(summary.rows.at(-1).label, /不合格の監査/)
  const pages = present(sample({}, { missing_versions: 2 })).pages
  assert.match(pages.quality.disclosures.at(-1).hint, /表示可能な最新結果/)
  for (const view of [pages.quality, pages.monitor]) {
    assert.ok(view.disclosures.some(d => d.lines.some(([k, v]) => k === '欠落バージョン' && v === '2')))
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
      passed:'カバレッジ基準を達成', stale:'カバレッジの再計測が必要', unavailable:'カバレッジは未確認',
      disabled:'カバレッジ基準は未設定', not_applicable:'今回は対象外', failed:'カバレッジ基準に未達',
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
        assert.match(await page.locator('.checks').innerText(),/未設定/)
      } else await page.locator('#refresh').click()
      await page.getByRole('heading',{name:headline}).waitFor()
      assert.equal(await page.locator('.dial b').textContent(),missing?'—':gate==='passed'?'96%':'88%')
      assert.equal(await page.locator('.tests b').first().textContent(),missing?'不明':'36')
      assert.equal(await page.locator('main button').count(),4)
      const evidence=page.locator('details[data-key="quality-evidence"] summary')
      await evidence.focus()
      if (gate !== 'passed') {
        assert.ok(await page.locator('details[data-key="quality-evidence"][open]').isVisible())
        await page.keyboard.press('Enter')
        assert.equal(await page.locator('details[open]').count(),0)
      }
      await page.keyboard.press('Enter')
      assert.match(await page.locator('details[open]').innerText(),missing?/参照なし/:/QA-012345678901234567890123/)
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

test('known test results and statuses use evidence keys in both languages', () => {
  const input = sample({ returned: 'pending', verification: 'unavailable', joint: 'absent' },
    { qa_passed: null, qa_failed: 0, qa_skipped: 2 })
  const ja = present(input).pages.quality.quality
  const en = withLocale('en', () => present(input)).pages.quality.quality
  assert.deepEqual(ja.knownTests, [['失敗','0'],['スキップ','2']])
  assert.deepEqual(en.knownTests, [['Failed','0'],['Skipped','2']])
  assert.deepEqual(ja.knownSteps, [['結果','待機中'],['合同検収','未設定']])
  assert.deepEqual(en.knownSteps, [['Results','Pending'],['Joint acceptance','Not set']])
  const stale = present({ ...input, freshness: 'stale' }).pages.quality.quality
  assert.deepEqual(stale.knownTests, [])
  assert.deepEqual(stale.knownSteps, [])
})

test('coverage translations preserve the verdict, counts and escaped paths', () => {
  const record = {
    status: 'failed', tests: 'passed', testsPassed: 3, testsTotal: 3,
    covered: 2, total: 3, minimum: 67, scope: 'changed',
    reason: 'below_minimum', uncovered: ['src/<sample>.ts:9'],
  }
  const ja = coverage(record).value
  const en = withLocale('en', () => coverage(record)).value
  for (const text of [ja, en]) {
    assert.match(text, /data-status="failed"/)
    assert.match(text, /66\.66%/)
    assert.match(text, /src\/&lt;sample&gt;\.ts:9/)
  }
  assert.equal(coveragePercent(record), 66.66)
  assert.equal(withLocale('en', () => blocker(record)), 'Coverage below 67%')
  assert.match(ja, /あと1行/)
  assert.match(en, /1 line short/)
  assert.doesNotMatch(en, /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u)
})
