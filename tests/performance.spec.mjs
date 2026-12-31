import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'
import { sample, observed } from '../dev/sample.ts'
import { mount } from '../dev/host.mjs'
import { present } from '../dist/plugin/src/presentation.ts'
import { withLocale } from '../dist/plugin/src/i18n.ts'
import { details } from '../dist/plugin/src/insights.ts'

test('shared ledger projections preserve roles, retries, estimates and absent amounts', () => {
  const mixed=present(sample()).pages.performance
  assert.equal(mixed.headline,'150 トークン')
  assert.match(mixed.caption,/一部/)
  const p=mixed.performance
  assert.deepEqual(p.phase.bars.map(b=>[b.title,b.measured,b.estimate]),[
    ['計画',100,undefined],['実装',undefined,120],['テスト',15,undefined],
    ['監査',undefined,undefined],['助言',10,undefined],
  ])
  assert.equal(p.phase.unknown.measured,25)
  assert.deepEqual(p.role.bars.map(b => [b.title,b.measured,b.estimate,b.requests]), [
    ['計画',undefined,120,undefined], ['実装',100,undefined,1], ['検証',15,undefined,1],
    ['助言',10,undefined,1], ['独立検証',undefined,undefined,undefined],
  ])
  assert.deepEqual(p.session.bars.map(b => [b.requests,b.measuredPartial,b.estimate,b.document]), [
    [4,true,undefined,undefined],[3,true,120,23],
  ])
  assert.equal(p.role.bars[2].success,'1 / 2')
  assert.equal(p.role.bars[2].omitted,1)
  assert.deepEqual(p.session.bars.map(b=>b.measured),[115,35])
  const series=[{dimension:'phase',label:'plan',measured:140,requests:2,retries:1},
    {dimension:'phase',label:'execute',estimated:120,estimatePartial:true}]
  const replay=present(sample({series},{measured_tokens:140,requests:2,retries:1,unassigned_tokens:0})).pages.performance
  assert.equal(replay.headline,'140 トークン')
  assert.equal(replay.performance.phase.bars[0].retries,1)
  assert.equal(replay.performance.phase.bars[1].estimatePartial,true)
  assert.equal(replay.performance.phase.bars[1].measured,undefined)
  assert.throws(()=>details({series:[{dimension:'role',label:'check',samples:0,successes:0}]}))
  assert.throws(()=>details({series:[{dimension:'session',label:'1',samples:1,successes:1}]}))
  assert.throws(()=>details({series:[{dimension:'phase',label:'test',requests:1,retries:2}]}))
  const zero=present(sample({series:[]},{measured_tokens:0,estimated_tokens:800})).pages.performance
  assert.equal(zero.headline,'0 トークン')
  const onlyEstimate=present(sample({series:[]},{measured_tokens:null,estimated_tokens:800})).pages.performance
  assert.equal(onlyEstimate.headline,'800 トークン')
  assert.equal(onlyEstimate.caption,'推定使用量')
})

test('interactive 3D, 2D and text alternatives at narrow widths, without motion', async t => {
  const browser=await chromium.launch()
  t.after(()=>browser.close())
  for(const width of [320,420]){
    const page=await browser.newPage({viewport:{width,height:690},reducedMotion:'reduce',colorScheme:width===320?'dark':'light'})
    page.setDefaultTimeout(3500)
    let reply=present(sample())
    await mount(page,()=>reply,{simulated:true})
    await page.locator('button[data-page="performance"]').click()
    const capture=async name=>{
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width)
      if (!process.env.SCREENSHOTS) return
      mkdirSync(process.env.SCREENSHOTS,{recursive:true})
      await page.screenshot({path:process.env.SCREENSHOTS+'/performance-'+width+'-'+name+'.png',fullPage:true})
    }
    assert.equal(await page.locator('.chart .meter-side').count(),3)
    assert.equal(await page.locator('.bar-keys button').count(),5)
    assert.match(await page.locator('#note').textContent(),/計画の実測値が最大/)
    await page.locator('[data-key="bar0"]').focus()
    await page.keyboard.press('ArrowRight')
    assert.equal(await page.evaluate(()=>document.activeElement.dataset.key),'bar1')
    assert.match(await page.locator('.bar-facts').first().textContent(),/実装実測不明推定120文書23/)
    await capture('execute')
    await page.locator('[data-key="2D"]').click()
    assert.equal(await page.locator('.chart .meter-side').count(),0)
    assert.match(await page.locator('.bar-facts').first().textContent(),/推定120/)
    await capture('flat')
    await page.locator('[data-key="role"]').click()
    await page.locator('[data-key="bar2"]').click()
    assert.match(await page.locator('.bar-facts').first().textContent(),/成功 \/ サンプル1 \/ 2除外1/)
    await capture('role')
    await page.locator('[data-key="session"]').click()
    await page.locator('[data-key="data"]').click()
    assert.equal(await page.locator('.chart svg').count(),0)
    assert.match(await page.locator('.data-list').textContent(),/セッション 1実測115.*セッション 2実測35（一部）/)
    await capture('session-list')
    const redraw=async data=>{
      reply=present(data)
      await page.locator('#refresh').click()
      await page.locator('#dashboard:not([hidden]) .chart').waitFor()
    }
    await redraw(sample({series:[]},{measured_tokens:null,estimated_tokens:null,requests:null,unassigned_tokens:null}))
    assert.equal(await page.locator('#headline').textContent(),'トークン数は不明')
    assert.equal(await page.locator('[data-key=session]').getAttribute('aria-pressed'),'true')
    assert.equal(await page.locator('[data-key="data"]').getAttribute('aria-pressed'),'true')
    assert.doesNotMatch(await page.locator('.data-list').textContent(),/セッション 1/)
    await page.locator('[data-key=phase]').click()
    await page.locator('[data-key="3D"]').click()
    assert.equal(await page.locator('.bar-keys button').count(),5)
    assert.equal(await page.locator('.chart svg .meter-side').count(),0)
    await capture('missing')
    await redraw(sample({series:[{dimension:'phase',label:'unclassified',measured:140}]},
      {measured_tokens:140,estimated_tokens:null,unassigned_tokens:140}))
    assert.match(await page.locator('.chart-hint').first().textContent(),/段階別に分類できません/)
    assert.match(await page.locator('.bar-facts').last().textContent(),/未分類実測140/)
    await capture('unassigned')
    await redraw(sample({series:[{dimension:'role',label:'tester',partial:true,attempts:3,omitted:3}]}))
    await page.locator('[data-key="role"]').click()
    assert.match(await page.locator('.bar-keys button').first().getAttribute('aria-label'),/一部の記録/)
    assert.match(await page.locator('.bar-facts').first().textContent(),/試行3成功 \/ サンプル不明除外3集計範囲一部の記録/)
    await page.locator('[data-key="data"]').click()
    assert.match(await page.locator('.data-list').textContent(),/一部の記録/)
    const big=9_000_000_000_000_000
    const series=[{dimension:'phase',label:'execute',measured:big,estimated:120,estimatePartial:true},
      {dimension:'phase',label:'audit',measured:1},{dimension:'phase',label:'plan',measured:0},
      ...Array.from({length:16},(_,i)=>({dimension:'session',label:String(i+1),measured:i?1:big-14}))]
    await redraw(sample({series},{measured_tokens:big+1,unassigned_tokens:0}))
    assert.equal(await page.locator('[data-key=role]').getAttribute('aria-pressed'),'true')
    await page.locator('[data-key=phase]').click()
    await page.locator('[data-key="3D"]').click()
    assert.match(await page.locator('.bar-facts').first().textContent(),/9,000,000,000,000,000推定120（一部）/)
    await capture('range')
    await page.locator('[data-key="session"]').click()
    await page.locator('[data-key="bar0"]').focus()
    await page.keyboard.press('End')
    assert.equal(await page.locator('.bar-keys button').first().textContent(),'セッション 16')
    await capture('pagination')
    await page.close()
  }
})

test('only a confirmed partition and known families reach the frame', () => {
  const reading=observed()
  reading.metrics.set('model.private-host',{state:'known',value:123})
  const view=present(reading).pages.performance
  assert.deepEqual(view.performance.split,{total:150,linked:125,rest:25})
  assert.deepEqual(view.performance.provider.bars.map(b=>b.measured),[115,20,15])
  assert.match(JSON.stringify(view.disclosures),/Codex · Claude Code · OpenCode/)
  assert.match(present(sample({},{'meter.codex':1})).pages.performance.caption,/Codex リクエストの実測値/)
  assert.deepEqual(view.performance.model.bars.map(b=>b.title),['GPT-5 Codex','Opus','その他'])
  assert.doesNotMatch(JSON.stringify(view),/private-host/)
  assert.equal(present(sample()).pages.performance.performance.split,undefined)
  reading.metrics.set('pyramid_tokens',{value:150,state:'known'})
  assert.equal(present(reading).pages.performance.performance.split,undefined)
  reading.metrics.set('measured_tokens',{value:null,state:'unavailable'})
  assert.equal(present(reading).pages.performance.performance.split,undefined)
})

test('usage split, local history, tab switching and live updates stay in the sidebar',async t=>{
  const browser=await chromium.launch()
  t.after(()=>browser.close())
  for (const width of [280,320,420,620]){
    const page=await browser.newPage({viewport:{width,height:820},colorScheme:width>320?'light':'dark'})
    page.setDefaultTimeout(4000)
    let reply=present(observed())
    await mount(page,()=>reply,{simulated:true})
    const capture=async name=>{
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width)
      if(!process.env.SCREENSHOTS)return
      mkdirSync(process.env.SCREENSHOTS,{recursive:true})
      await page.screenshot({path:process.env.SCREENSHOTS+'/usage-'+width+'-'+name+'.png',fullPage:true})
    }
    await page.locator('button[data-page="performance"]').first().click()
    assert.equal(await page.locator('#usage-split').textContent(),'Pyramid125未分類25')
    assert.equal(await page.locator('#usage-split progress').getAttribute('max'),'150')
    await capture('split')
    await page.locator('[data-key="provider"]').click()
    assert.match(await page.locator('.bar-keys').textContent(),/CodexClaude CodeOpenCode/)
    await capture('provider')
    await page.locator('[data-key="model"]').click()
    await page.getByText('入力と出力',{exact:true}).click()
    assert.match(await page.locator('#disclosures').textContent(),/うちキャッシュ読込60出力40うち推論6/)
    await capture('model')
    await page.locator('button[data-page="quality"]').click()
    assert.equal(await page.locator('#usage-split').textContent(),'')
    reply=present(sample({series:[{dimension:'phase',label:'unclassified',measured:120500}]},
      {measured_tokens:120500,pyramid_tokens:0,unassigned_tokens:120500,estimated_tokens:null,
       'provider.codex':104500,'provider.claude':16000}))
    await page.locator('#refresh').click()
    await page.locator('button[data-page="performance"]').click()
    await page.locator('[data-key="provider"][aria-pressed="true"]').waitFor()
    assert.equal(await page.locator('#usage-split').textContent(),'Pyramid0未分類120,500')
    await capture('history')
    await page.locator('[data-key="phase"]').click()
    assert.equal(await page.locator('.chart svg').count(),0)
    assert.match(await page.locator('.chart-hint').first().textContent(),/段階別に分類できません/)
    await page.close()
  }
})

test('chart language switches preserve the selected metric, mode, and accessibility labels', async t => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 320, height: 680 } })
  page.setDefaultTimeout(4500)
  const data = sample()
  await mount(page, (_, input) => withLocale(input?.language ?? 'ja', () => present(data)), { simulated: true })
  await page.locator('[data-page=performance]').first().click()
  await page.getByRole('slider', { name: '使用量グラフを回転' }).waitFor()
  await page.locator('[data-key=bar1]').click()
  await page.locator('[data-language]').first().click()
  await page.getByRole('slider', { name: 'Rotate usage chart' }).waitFor()
  const selected = page.locator('.bar-keys [aria-pressed=true]')
  assert.equal(await selected.textContent(), 'Build')
  assert.equal(await selected.getAttribute('title'), 'Implementation')
  assert.equal(await page.locator('.bar-facts[role=status] b').first().textContent(), 'Implementation')
  assert.match(await selected.getAttribute('aria-label'), /^Implementation, Measured Unknown, Estimated 120/)
  assert.equal(await page.locator('#headline').textContent(), '150 tokens')
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320)
  await page.locator('[data-key=role]').click()
  await page.getByRole('button', { name: 'Data', exact: true }).click()
  assert.match(await page.locator('.data-list').textContent(), /Planner.*Implementer.*Verifier.*Advisor.*Independent review/)
  await page.locator('[data-language]').first().click()
  await page.locator('[data-key=data][aria-pressed=true]').waitFor()
  assert.equal(await page.locator('[data-key=data]').textContent(), 'データ')
  assert.equal(await page.locator('[data-key=role]').getAttribute('aria-pressed'), 'true')
  assert.match(await page.locator('.data-list').textContent(), /計画.*実装.*検証.*助言.*独立検証/)
})
