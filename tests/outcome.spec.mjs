import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createHash } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'
import { present } from '../dist/plugin/src/presentation.ts'
import { withLocale } from '../dist/plugin/src/i18n.ts'
import { details } from '../dist/plugin/src/insights.ts'
import { matchingBranch } from '../dist/plugin/src/registration.ts'
import { sample } from '../dev/sample.ts'
import { mount } from '../dev/host.mjs'
import { service } from './service.mjs'

test('strict detail shapes, session positions and host branch match', () => {
  const valid = sample().insights
  assert.deepEqual(details(valid), valid)
  for (const bad of [
    { actor: 'private' }, { gate: 'ok' }, { deadline: 'invalid' }, { task: '/tmp/private' },
    { plan: 'private-id' }, { outcome: '/private/task' }, { events: [{ at: 'today', kind: 'task.taken' }] },
    { series: [{ label: 'private', dimension: 'session' }] },
    { series: Array(2).fill(valid.series[0]) },
    { series: [{ label: 'check', dimension: 'role', successes: 3, samples: 2 }] },
    { series: [{ label: '1', dimension: 'session', measured: -1 }] },
  ]) assert.throws(() => details(bad))
  const hash = s => createHash('sha256').update('ref: refs/heads/' + s).digest('hex').slice(0,12)
  assert.equal(matchingBranch({ branchName: 'feature/one' }, hash('feature/one')), 'feature/one')
  assert.equal(matchingBranch({ branchName: 'private' }, hash('main')), undefined)
  assert.equal(matchingBranch({ branchName: '/private/path' }, hash('/private/path')), undefined)
})

test('normal work stays visible alongside locked dependents', () => {
  const data = sample({ action:'working', blocker:undefined, related:undefined, task:'RESEARCH-101' },
    { holds:0, blocked:3, working:1 })
  const page = present(data).pages.monitor
  assert.equal(page.headline,'タスクの結果待ち')
  assert.equal(page.marker,'RESEARCH-101')
  assert.ok(page.disclosures[0].lines.some(([name,n]) => name==='明示的な保留' && n==='0'))
  const locked = present(sample({ blocker:'prerequisite', related:undefined })).pages.monitor
  assert.equal(locked.headline,'前提条件を確認')
})

test('worker only accepts negotiated, current snapshot details', async t => {
  const s = await service(t)
  for (const [minor, caps, freshness, ok] of [[0, [], 'current', false], [1, [], 'current', false],
    [1, ['insights'], 'stale', false], [1, ['insights'], 'current', true]]) {
    const read = s.host.request('readPanel',null)
    s.reply(await s.take('hello'),{ kind: 'hello',major: 1,minor,capabilities: ['snapshot','subscribe',...caps] })
    const r = await s.take('snapshot')
    const data = sample()
    s.reply(r,{kind:'snapshot',worktree_id:r.params.worktree_id, cursor:'one', freshness,
      as_of:data.asOf,metrics:Object.fromEntries([...data.metrics].map(([k,m]) =>
        [k,m.state === 'known' ? m : {...m, reason:'incomplete'}])), insights:data.insights})
    if (ok) s.acknowledge(await s.take('subscribe'),'updated')
    const view = await read
    assert.equal(view.kind,ok ? 'snapshot':'protocol')
    if (ok) {
      assert.equal(view.project,'PLAN-042')
      assert.equal(view.pages.monitor.section, '目標 OUTCOME-010')
      assert.equal(view.pages.monitor.headline,'先に API-202 を完了')
      assert.doesNotMatch(JSON.stringify(view),/private|wt_a|session-1|host-a/)
    }
  }
})

test('recommendations, historical handoff, keyboard and live redraw at both widths', async t => {
  const browser=await chromium.launch()
  t.after(()=>browser.close())
  const page=await browser.newPage({viewport:{width:320,height:640}})
  page.setDefaultTimeout(4500)
  const requests=[]
  let next
  const initial=sample()
  await mount(page,(name,input,signal)=>{
    requests.push(name)
    assert.equal(input,null)
    if(name==='readPanel') return present(initial)
    return new Promise(resolve=>{
      next=resolve
      signal.addEventListener('abort',()=>resolve({kind:'restart'}),{once:true})
    })
  })
  const emit=async data=>{
    await assert.doesNotReject(async()=>{
      for (let i=0;!next && i<200;i++) await new Promise(r=>setTimeout(r,10))
      assert.ok(next)
      const resolve=next
      next=undefined
      resolve(present(data))
    })
    await page.getByRole('heading',{name:present(data).pages.monitor.headline}).waitFor()
  }
  const summary=page.locator('details[data-key="monitor-saved"] summary')
  await summary.focus()
  await page.keyboard.press('Enter')
  for (const width of [320,420]) {
    await page.setViewportSize({width,height:640})
    for (const [action,blocker,sourceCheck,expected] of [
      ['paused',undefined,'stale','ソース変更あり'],['paused',undefined,undefined,'未確認'],
      ['batch','conflict','current','書き込み範囲が競合'],['serial','capacity','current','並列実行の上限に達しました'],
      ['working',undefined,'current','タスクの結果待ち'],['complete',undefined,'current','計画が完了しました'],
      ['archived',undefined,undefined,'アーカイブ済み'],
    ]) {
      const data=sample({action,blocker,sourceCheck,events:[{kind:'plan.restored',at:initial.asOf}]})
      await emit(data)
      await page.getByText(expected,{exact:false}).first().waitFor()
      assert.equal(await summary.evaluate(e=>e===document.activeElement && e.parentElement.open),true)
      const text=await page.locator('body').innerText()
      assert.match(text,/保存された次の作業/)
      assert.match(text,/許可された役割\s*実装/)
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width)
      if (process.env.SCREENSHOTS && ['paused','batch','complete'].includes(action)){
        mkdirSync(process.env.SCREENSHOTS,{recursive:true})
        await page.screenshot({path:process.env.SCREENSHOTS+'/monitor-'+action+'-'+width+'-'+(sourceCheck??'missing')+'.png',fullPage:true})
      }
    }
  }
  const stale={...sample(),freshness:'stale',insights:undefined}
  await emit(stale)
  assert.equal(await page.locator('details').count(),0)
  assert.doesNotMatch(await page.locator('body').innerText(),/CHECK-203|API-202|許可された役割/)
  assert.ok(requests.every(n=>['readPanel','followPanel'].includes(n)))
})

test('outcome labels, UTC history and role names use the language for this request', () => {
  const data = sample()
  const en = withLocale('en', () => present(data)).pages.monitor
  assert.equal(en.headline, 'Complete API-202 first')
  assert.equal(en.section, 'Goal OUTCOME-010')
  const handoff = en.disclosures.find(d => d.key === 'saved')
  assert.ok(handoff.lines.some(([label, value]) => label === 'Authorized role' && value === 'Implementer'))
  assert.match(handoff.lines.find(([label]) => label === 'Deadline · UTC')[1], /2026.*12:00/)
  const history = en.disclosures.find(d => d.key === 'history')
  assert.match(history.lines[0][0], /14:32/)
  assert.equal(history.lines[0][1], 'Task blocked · CHECK-203')
  assert.doesNotMatch(JSON.stringify(en), /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u)
  assert.equal(present(data).pages.monitor.headline, '先に API-202 を完了')
})
