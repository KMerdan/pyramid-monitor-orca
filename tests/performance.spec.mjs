import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'
import { sample, observed } from '../dev/sample.ts'
import { mount } from '../dev/host.mjs'
import { present } from '../dist/src/presentation.ts'
import { details } from '../dist/src/insights.ts'

test('shared ledger projections preserve roles, retries, estimates and absent amounts', () => {
  const mixed=present(sample()).pages.performance
  assert.equal(mixed.headline,'150 Token')
  assert.match(mixed.caption,/部分/)
  const p=mixed.performance
  assert.deepEqual(p.phase.bars.map(b=>[b.title,b.measured,b.estimate]),[
    ['规划',100,undefined],['执行',undefined,120],['测试',15,undefined],
    ['审计',undefined,undefined],['建议',10,undefined],
  ])
  assert.equal(p.phase.unknown.measured,25)
  assert.deepEqual(p.role.bars.map(b => [b.title,b.measured,b.estimate,b.requests]), [
    ['规划员',undefined,120,undefined], ['执行者',100,undefined,1], ['测试员',15,undefined,1],
    ['顾问',10,undefined,1], ['审计员',undefined,undefined,undefined],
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
  assert.equal(replay.headline,'140 Token')
  assert.equal(replay.performance.phase.bars[0].retries,1)
  assert.equal(replay.performance.phase.bars[1].estimatePartial,true)
  assert.equal(replay.performance.phase.bars[1].measured,undefined)
  assert.throws(()=>details({series:[{dimension:'role',label:'check',samples:0,successes:0}]}))
  assert.throws(()=>details({series:[{dimension:'session',label:'1',samples:1,successes:1}]}))
  assert.throws(()=>details({series:[{dimension:'phase',label:'test',requests:1,retries:2}]}))
  const zero=present(sample({series:[]},{measured_tokens:0,estimated_tokens:800})).pages.performance
  assert.equal(zero.headline,'0 Token')
  const onlyEstimate=present(sample({series:[]},{measured_tokens:null,estimated_tokens:800})).pages.performance
  assert.equal(onlyEstimate.headline,'800 Token')
  assert.equal(onlyEstimate.caption,'估算用量')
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
    assert.match(await page.locator('#note').textContent(),/规划实测最多/)
    await page.locator('[data-key="bar0"]').focus()
    await page.keyboard.press('ArrowRight')
    assert.equal(await page.evaluate(()=>document.activeElement.dataset.key),'bar1')
    assert.match(await page.locator('.bar-facts').first().textContent(),/执行实测未知估算120文档23/)
    await capture('execute')
    await page.locator('[data-key="2D"]').click()
    assert.equal(await page.locator('.chart .meter-side').count(),0)
    assert.match(await page.locator('.bar-facts').first().textContent(),/估算120/)
    await capture('flat')
    await page.locator('[data-key="role"]').click()
    await page.locator('[data-key="bar2"]').click()
    assert.match(await page.locator('.bar-facts').first().textContent(),/成功 \/ 样本1 \/ 2未计入1/)
    await capture('role')
    await page.locator('[data-key="session"]').click()
    await page.locator('[data-key="数据"]').click()
    assert.equal(await page.locator('.chart svg').count(),0)
    assert.match(await page.locator('.data-list').textContent(),/会话 1实测115.*会话 2实测35（部分）/)
    await capture('session-list')
    const redraw=async data=>{
      reply=present(data)
      await page.locator('#refresh').click()
      await page.locator('#dashboard:not([hidden]) .chart').waitFor()
    }
    await redraw(sample({series:[]},{measured_tokens:null,estimated_tokens:null,requests:null,unassigned_tokens:null}))
    assert.equal(await page.locator('#headline').textContent(),'Token 未知')
    assert.equal(await page.locator('[data-key=session]').getAttribute('aria-pressed'),'true')
    assert.equal(await page.locator('[data-key="数据"]').getAttribute('aria-pressed'),'true')
    assert.doesNotMatch(await page.locator('.data-list').textContent(),/会话 1/)
    await page.locator('[data-key=phase]').click()
    await page.locator('[data-key="3D"]').click()
    assert.equal(await page.locator('.bar-keys button').count(),5)
    assert.equal(await page.locator('.chart svg .meter-side').count(),0)
    await capture('missing')
    await redraw(sample({series:[{dimension:'phase',label:'unclassified',measured:140}]},
      {measured_tokens:140,estimated_tokens:null,unassigned_tokens:140}))
    assert.match(await page.locator('.chart-hint').first().textContent(),/无法按阶段归类/)
    assert.match(await page.locator('.bar-facts').last().textContent(),/未归因实测140/)
    await capture('unassigned')
    await redraw(sample({series:[{dimension:'role',label:'tester',partial:true,attempts:3,omitted:3}]}))
    await page.locator('[data-key="role"]').click()
    assert.match(await page.locator('.bar-keys button').first().getAttribute('aria-label'),/部分记录/)
    assert.match(await page.locator('.bar-facts').first().textContent(),/尝试3成功 \/ 样本未知未计入3数据范围部分记录/)
    await page.locator('[data-key="数据"]').click()
    assert.match(await page.locator('.data-list').textContent(),/部分记录/)
    const big=9_000_000_000_000_000
    const series=[{dimension:'phase',label:'execute',measured:big,estimated:120,estimatePartial:true},
      {dimension:'phase',label:'audit',measured:1},{dimension:'phase',label:'plan',measured:0},
      ...Array.from({length:16},(_,i)=>({dimension:'session',label:String(i+1),measured:i?1:big-14}))]
    await redraw(sample({series},{measured_tokens:big+1,unassigned_tokens:0}))
    assert.equal(await page.locator('[data-key=role]').getAttribute('aria-pressed'),'true')
    await page.locator('[data-key=phase]').click()
    await page.locator('[data-key="3D"]').click()
    assert.match(await page.locator('.bar-facts').first().textContent(),/9,000,000,000,000,000估算120（部分）/)
    await capture('range')
    await page.locator('[data-key="session"]').click()
    await page.locator('[data-key="bar0"]').focus()
    await page.keyboard.press('End')
    assert.equal(await page.locator('.bar-keys button').first().textContent(),'会话 16')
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
  assert.match(present(sample({},{'meter.codex':1})).pages.performance.caption,/Codex 请求实测/)
  assert.deepEqual(view.performance.model.bars.map(b=>b.title),['GPT-5 Codex','Opus','其他'])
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
    assert.equal(await page.locator('#usage-split').textContent(),'Pyramid125未归因25')
    assert.equal(await page.locator('#usage-split progress').getAttribute('max'),'150')
    await capture('split')
    await page.locator('[data-key="provider"]').click()
    assert.match(await page.locator('.bar-keys').textContent(),/CodexClaude CodeOpenCode/)
    await capture('provider')
    await page.locator('[data-key="model"]').click()
    await page.getByText('输入与输出',{exact:true}).click()
    assert.match(await page.locator('#disclosures').textContent(),/其中缓存读取60输出40其中推理6/)
    await capture('model')
    await page.locator('button[data-page="quality"]').click()
    assert.equal(await page.locator('#usage-split').textContent(),'')
    reply=present(sample({series:[{dimension:'phase',label:'unclassified',measured:120500}]},
      {measured_tokens:120500,pyramid_tokens:0,unassigned_tokens:120500,estimated_tokens:null,
       'provider.codex':104500,'provider.claude':16000}))
    await page.locator('#refresh').click()
    await page.locator('button[data-page="performance"]').click()
    await page.locator('[data-key="provider"][aria-pressed="true"]').waitFor()
    assert.equal(await page.locator('#usage-split').textContent(),'Pyramid0未归因120,500')
    await capture('history')
    await page.locator('[data-key="phase"]').click()
    assert.equal(await page.locator('.chart svg').count(),0)
    assert.match(await page.locator('.chart-hint').first().textContent(),/无法按阶段归类/)
    await page.close()
  }
})
