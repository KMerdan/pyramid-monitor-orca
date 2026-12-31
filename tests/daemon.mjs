// Optional cross-repository smoke test. Run after building the sidebar.
// node --experimental-strip-types tests/daemon.mjs /absolute/path/to/monitord
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { bridge } from './bridge.mjs'

const binary = realpathSync(process.argv[2])
const home = realpathSync(mkdtempSync(join(tmpdir(), 'pm-')))
const env = { HOME: home, PATH: process.env.PATH }
process.env.HOME = home
let daemon, host
try {
  const dir = join(home, 'sessions')
  mkdirSync(dir, { mode: 0o700 })
  const roots = ['a','b'].map(id=>({ id, kind:'worktree', hostId:'local', path:join(home,id) }))
  const grants = []
  for (const {path} of roots) {
    mkdirSync(join(path,'meta'),{recursive:true,mode:0o700})
    const id = execFileSync(binary,['register','-root',path,'-metadata','meta','-plain'],{env,encoding:'utf8'}).trim()
    grants.push('-grant', id+'='+path)
  }
  function line(type,payload) {
    return JSON.stringify({type,payload,timestamp:'2026-01-02T12:00:00Z'})+'\n'
  }
  function delta(value,total) {
    return line('event_msg',{type:'token_count',info:{
      last_token_usage:{input_tokens:value-10,output_tokens:10,total_tokens:value},
      total_token_usage:{total_tokens:total},
    }})
  }
  const file=join(dir,'session.jsonl')
  writeFileSync(file,line('session_meta',{id:'secret',cwd:roots[0].path})+
    line('turn_context',{model:'gpt-5.4',turn_id:'first'})+
    delta(100,100)+delta(100,100),{mode:0o600})
  daemon=spawn(binary,['serve',...grants,'-codex-sessions',dir],{env,stdio:['ignore','ignore','inherit']})
  const ready=()=>existsSync(join(home,'.pyramid-monitor','orca-v1.json')) &&
    existsSync(join(home,'.pyramid-monitor','monitord.sock'))
  for(let n=0;n<200 && !ready() && daemon.exitCode===null;n++) await sleep(25)
  assert.ok(ready(),'daemon did not publish routes')
  let context
  host=bridge(()=>context,()=>({workspaces:roots,truncated:false}))
  const focus=id=>host.change(context={workspaceId:id,terminals:[{id}]})
  const read=async(name='readPanel')=>{
    const reply=await host.request(name,null)
    assert.equal(reply.kind,'snapshot')
    assert.ok(!JSON.stringify(reply).includes('secret') && !JSON.stringify(reply).includes(home))
    return reply.pages.performance
  }
  focus('a')
  const initial=await read()
  assert.deepEqual(initial.performance.split,{total:100,linked:0,rest:100})
  assert.equal(initial.performance.model.bars[0].title,'GPT-5')
  const start=Date.now()
  appendFileSync(file,delta(40,140))
  assert.equal((await read('followPanel')).performance.split.total,140)
  const elapsed=Date.now()-start
  focus('b')
  assert.equal((await read()).headline,'トークン数は不明')
  focus('a')
  assert.equal((await read()).performance.split.total,140)
  console.log('Daemon and packaged worker verified. Duplicate ignored. A 100 → 140 in '+elapsed+' ms. B unknown. A 140.')
} finally {
  host?.deactivate()
  if(daemon && daemon.exitCode===null && !daemon.signalCode){
    const done=once(daemon,'exit')
    daemon.kill('SIGTERM')
    await done
  }
  rmSync(home,{recursive:true,force:true})
}
