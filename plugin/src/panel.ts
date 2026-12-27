import { showQuality } from './quality-panel.ts'
import { chart } from './chart.ts'
import { artwork } from './art.ts'
import type { Disclosure, Page, PanelReply, Snapshot } from './view.ts'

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
let updateChart: ReturnType<typeof chart> | undefined
let page: Page = 'monitor'
let pending: AbortController | undefined

function clear(reason: keyof typeof messages) {
  snapshot = undefined
  updateChart = undefined
  element('dashboard').hidden = true
  element('empty').hidden = false
  element('empty').prepend(prism)
  for (const id of ['usage-split','quality-visual','rows','disclosures','visual','marker','live','section-note']) element(id).replaceChildren()
  element('branch').removeAttribute('title')
  for (const id of ['project', 'branch', 'caption', 'headline', 'note', 'section', 'observed']) {
    set(id, '')
  }
  const [message, hint] = messages[reason]
  set('message', message)
  set('recovery', hint)
  set('announce', message)
}

function textTag(tag: string, text: string) {
  const item = document.createElement(tag)
  item.textContent = text
  return item
}

// Preserve the open state and summary node during updates. An incoming
// snapshot should never steal keyboard focus or close a reader's place.
function disclosures(items: Disclosure[]) {
  const root = element('disclosures')
  const active = document.activeElement
  const old = new Map(Array.from(root.querySelectorAll('details'), e => [e.dataset.key, e]))
  const next = items.map(item => {
    const key = page + '-' + item.key
    const details = old.get(key) ?? document.createElement('details')
    details.dataset.key = key
    const summary = details.querySelector('summary') ?? document.createElement('summary')
    summary.replaceChildren(textTag('span',item.title), textTag('small',item.hint))
    const body = document.createElement('div')
    for (const [label,value] of item.lines) {
      const line = document.createElement('div')
      line.append(textTag('span',label),textTag('bdi',value))
      body.append(line)
    }
    details.replaceChildren(summary,body)
    return details
  })
  const restore = root.contains(active)
  root.replaceChildren(...next)
  if (restore && active instanceof HTMLElement) {
    const target = active.isConnected ? active : buttons.find(b => b.dataset.page === page)
    target?.focus({ preventScroll: true })
  }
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
  const status = data.freshness ?? '只读'
  set('live', status === '最新快照' ? '实时 · 只读' : status)
  element('live').dataset.fresh = String(status === '最新快照')
  set('marker', view.marker ?? '')
  set('section-note', view.workflow ? view.workflow.summary + ' · ' + view.workflow.current : '')
  set('caption', view.caption)
  set('headline', view.headline)
  const split = element('usage-split')
  split.replaceChildren()
  const amounts = view.performance?.split
  if (amounts) {
    if (amounts.total > 0) {
      const meter = document.createElement('progress')
      meter.max = amounts.total
      meter.value = amounts.linked
      meter.setAttribute('aria-label','Pyramid 占工作树实测的比例')
      split.append(meter)
    }
    for (const [name,value] of [['Pyramid',amounts.linked],['未归因',amounts.rest]] as const) {
      const cell = document.createElement('div')
      cell.append(textTag('span',name),textTag('bdi',value.toLocaleString('en-US')))
      split.append(cell)
    }
  }
  set('note', view.note)
  set('section', view.section)
  element('focus').dataset.emphasis = view.emphasis
  if (element('announce').textContent !== view.headline) set('announce', view.headline)
  const qualityRoot = element('quality-visual')
  qualityRoot.replaceChildren()
  if (view.quality) showQuality(view.quality, qualityRoot)
  disclosures(view.disclosures ?? [])
  const graph = element('visual')
  if (!view.performance) {
    updateChart = undefined
    graph.replaceChildren()
  } else if (updateChart) updateChart(view.performance)
  else updateChart = chart(graph, view.performance)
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
