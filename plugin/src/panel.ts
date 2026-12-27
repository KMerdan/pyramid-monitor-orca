import { artwork } from './art.ts'
import type { Page, PanelReply, Snapshot } from './view.ts'

const element = (id: string) => document.getElementById(id)!
const set = (id: string, value: string) => { element(id).textContent = value }
const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('nav button'))
const prism = document.querySelector<HTMLElement>('.prism')!
// Static module-owned SVG. All host-provided strings use textContent below.
prism.innerHTML = artwork

const messages = {
  workspace: ['请选择工作区', '在 Orca 中打开项目，侧栏会随工作区切换。'],
  unavailable: ['Monitor 未连接', '请检查本机 Monitor 服务是否正在运行。侧栏会自动重试。'],
  unregistered: ['工作树尚未注册', '请在本机 Monitor 中检查此工作树的注册信息，然后刷新。'],
  remote: ['需要本机工作树', '请在 Orca 中切换到已注册的本机 Git 工作树。'],
  revoked: ['Monitor 拒绝访问', '请在本机 Monitor 中检查此工作树的授权，然后刷新。'],
  incompatible: ['Monitor 版本不兼容', '请使用支持 v1 快照和订阅的 Monitor 服务，然后刷新。'],
  protocol: ['快照校验失败', '请检查本机 Monitor 服务的版本和状态，然后刷新。'],
  resync: ['正在重新同步…', '正在获取最新快照。'],
  denied: ['无法读取工作区', '请检查 Orca 中的工作区读取权限，然后刷新。'],
  error: ['工作区读取失败', '请重新选择工作区，或稍后刷新。'],
  loading: ['正在读取工作区…', ''],
}
let snapshot: Snapshot | undefined
let page: Page = 'monitor'
let pending: AbortController | undefined

function clear(reason: keyof typeof messages) {
  snapshot = undefined
  element('dashboard').hidden = true
  element('empty').hidden = false
  element('empty').prepend(prism)
  element('rows').replaceChildren()
  element('branch').removeAttribute('title')
  for (const id of ['project', 'branch', 'caption', 'headline', 'note', 'section', 'observed']) {
    set(id, '')
  }
  const [message, hint] = messages[reason]
  set('message', message)
  set('recovery', hint)
  set('announce', message)
}

function render(data: Snapshot) {
  const view = data.pages[page]
  element('empty').hidden = true
  const dashboard = element('dashboard')
  dashboard.hidden = false
  dashboard.dataset.page = page
  for (const button of buttons) {
    button.setAttribute('aria-current', button.dataset.page === page ? 'page' : 'false')
  }
  set('project', data.project)
  set('branch', data.branch)
  element('branch').title = data.branch
  set('observed', data.observed)
  set('caption', view.caption)
  set('headline', view.headline)
  set('note', view.note)
  set('section', view.section)
  element('focus').dataset.emphasis = view.emphasis
  set('announce', view.headline)
  if (page === 'monitor') element('breakdown').prepend(prism)
  else prism.remove()
  element('rows').replaceChildren(...view.rows.map(({ label, value, percent }) => {
    const row = document.createElement('div')
    const title = document.createElement('dt')
    const figure = document.createElement('dd')
    title.textContent = label
    figure.textContent = value
    row.append(title, figure)
    if (percent !== undefined) {
      const bar = document.createElement('progress')
      bar.max = 100
      bar.value = percent
      bar.setAttribute('aria-hidden', 'true')
      figure.append(bar)
    }
    return row
  }))
}

function delay(ms: number, signal: AbortSignal) {
  return new Promise<void>(resolve => {
    function finish() {
      clearTimeout(timer)
      signal.removeEventListener('abort', finish)
      resolve()
    }
    const timer = setTimeout(finish, ms)
    signal.addEventListener('abort', finish, { once: true })
  })
}

async function refresh() {
  pending?.abort()
  const operation = new AbortController()
  const { signal } = operation
  pending = operation
  element('panel').setAttribute('aria-busy', 'true')
  clear('loading')
  let method: 'readPanel' | 'followPanel' = 'readPanel'
  let retry = 250
  while (!signal.aborted) {
    let reply: PanelReply
    try {
      reply = await orca.plugin.request(method, null, { signal, timeoutMs: 20000 })
    } catch {
      // A request wakes an evicted worker. Its prior connection is gone.
      reply = { kind: 'restart' }
    }
    if (signal.aborted) return
    element('panel').setAttribute('aria-busy', 'false')
    method = 'followPanel'
    if (reply.kind === 'snapshot') {
      retry = 250
      snapshot = reply
      render(reply)
    } else if (reply.kind === 'restart' || reply.kind === 'unavailable') {
      clear('unavailable')
      if (reply.kind === 'restart') method = 'readPanel'
      await delay(retry, signal)
      retry = Math.min(4000, retry * 2)
    } else if (reply.kind === 'resync') clear('resync')
    else if (reply.kind !== 'steady') return clear(reply.kind)
  }
}

for (const button of buttons) {
  button.addEventListener('click', () => {
    if (!snapshot) return
    page = button.dataset.page as Page
    render(snapshot)
  })
}
element('refresh').addEventListener('click', refresh)
let scope: string | undefined
const listener = orca.on('workspace.changed', ({ context }) => {
  const key = JSON.stringify([context?.workspaceId, context?.branch])
  if (key === scope) return
  scope = key
  page = 'monitor'
  void refresh()
})
window.addEventListener('pagehide', () => {
  pending?.abort()
  listener.dispose()
  clear('loading')
}, { once: true })
if (!pending) void refresh()
