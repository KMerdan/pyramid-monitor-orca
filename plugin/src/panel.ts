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
  unavailable: ['Monitor 未连接', '此开发版本尚未接入本机服务，项目数据暂不可用。'],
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

async function refresh() {
  pending?.abort()
  const operation = new AbortController()
  pending = operation
  element('panel').setAttribute('aria-busy', 'true')
  clear('loading')
  let reply: PanelReply
  try {
    reply = await orca.plugin.request('readPanel', null, { signal: operation.signal, timeoutMs: 5000 })
  } catch {
    reply = { kind: 'error' }
  }
  if (operation.signal.aborted) return
  pending = undefined
  element('panel').setAttribute('aria-busy', 'false')
  if (reply.kind !== 'snapshot') return clear(reply.kind)
  snapshot = reply
  render(reply)
}

for (const button of buttons) {
  button.addEventListener('click', () => {
    if (!snapshot) return
    page = button.dataset.page as Page
    render(snapshot)
  })
}
element('refresh').addEventListener('click', refresh)
window.addEventListener('pagehide', () => pending?.abort())
let scope: string | undefined
orca.on('workspace.changed', ({ context }) => {
  const key = JSON.stringify([context?.workspaceId, context?.branch])
  if (key === scope) return
  scope = key
  page = 'monitor'
  void refresh()
})
if (!pending) void refresh()
