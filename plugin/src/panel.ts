import { clearPlan, showPlan, reportChanged, selectCompactPage } from './plan-panel.ts'
import { showQuality } from './quality-panel.ts'
import { createReportPanel } from './report-panel.ts'
import { chart, type ChartOptions } from './chart.ts'
import { artwork } from './art.ts'
import type { Disclosure, Page, PanelReply, ReportReply, ReportRequest, Snapshot } from './view.ts'

const compact = document.getElementById('compact')!
const element = (id: string) => document.getElementById(id) ?? compact.querySelector<HTMLElement>('#' + id)!
const reportView = element('report-view')
const set = (id: string, value: string) => {
  element(id).textContent = value
}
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
let planId: string | undefined
let updateChart: ReturnType<typeof chart> | undefined
let chartOptions: ChartOptions = {}
let openSections: string[] = []
let page: Page = 'monitor'
let pending: AbortController | undefined
let reportPending: AbortController | undefined
let reportSequence = 0
let scope: string | undefined

const reportPanel = createReportPanel(
  reportView,
  (request) => {
    void loadReport(request)
  },
  (message) => set('announce', message),
  reportChanged,
)

function cancelReport(resetView = false, keepSelection = false) {
  reportSequence++
  reportPending?.abort()
  reportPending = undefined
  if (resetView) {
    reportPanel.reset(keepSelection)
    reportChanged()
  }
}

async function loadReport(request: ReportRequest) {
  const token = ++reportSequence
  const requestedScope = scope
  reportPending?.abort()
  const operation = new AbortController()
  reportPending = operation
  reportChanged()
  reportPanel.setState({
    kind: 'loading',
    label: request.mode === 'active' ? '正在查找最近活跃周…' : '正在加载历史周报…',
  })
  let reply: ReportReply
  try {
    reply = await orca.plugin.request('readReport', request, { signal: operation.signal, timeoutMs: 20000 })
  } catch {
    reply = { kind: 'unavailable' }
  }
  // Reject stale responses after a rapid week, zone or project switch.
  if (token !== reportSequence || operation.signal.aborted || requestedScope !== scope) return
  if (reportPending === operation) reportPending = undefined
  if (reply.kind === 'report') {
    reportPanel.setState({ kind: 'report', report: reply.report })

    set('announce', reply.report.headline)
  } else if (reply.kind === 'restart') {
    void refresh()
  } else {
    reportPanel.setState({ kind: 'error', reason: reply.kind })
  }
}

function clear(reason: keyof typeof messages, keepNavigation = false) {
  if (!keepNavigation) {
    planId = undefined
    chartOptions = {}
    openSections = []
    page = 'monitor'
  } else if (snapshot && !snapshot.plan) {
    openSections = Array.from(
      element('disclosures').querySelectorAll<HTMLElement>('details[open]'),
      (entry) => entry.dataset.key!,
    )
  }
  page = clearPlan(keepNavigation) ?? page
  snapshot = undefined
  updateChart = undefined
  set('omission', '')
  cancelReport(true, keepNavigation)
  reportPanel.unmount()
  element('dashboard').hidden = true
  element('live-view').hidden = false
  element('report-view').hidden = true
  element('empty').hidden = false
  element('empty').prepend(prism)
  for (const id of [
    'usage-split',
    'quality-visual',
    'rows',
    'disclosures',
    'visual',
    'marker',
    'live',
    'section-note',
  ])
    element(id).replaceChildren()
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
  const old = new Map(Array.from(root.querySelectorAll('details'), (e) => [e.dataset.key, e]))
  const next = items.map((item) => {
    const key = page + '-' + item.key
    const details = old.get(key) ?? document.createElement('details')
    details.dataset.key = key
    if (openSections.includes(key)) details.open = true
    const summary = details.querySelector('summary') ?? document.createElement('summary')
    summary.replaceChildren(textTag('span', item.title), textTag('small', item.hint))
    const body = document.createElement('div')
    for (const [label, value] of item.lines) {
      const line = document.createElement('div')
      line.append(textTag('span', label), textTag('bdi', value))
      body.append(line)
    }
    details.replaceChildren(summary, body)
    return details
  })
  const restore = root.contains(active)
  openSections = []
  root.replaceChildren(...next)
  if (restore && active instanceof HTMLElement) {
    const target = active.isConnected ? active : buttons.find((b) => b.dataset.page === page)
    target?.focus({ preventScroll: true })
  }
}

function render(data: Snapshot) {
  if (data.plan) {
    return showPlan(
      data,
      page,
      () => void refresh(),
      (target) => {
        if (target) {
          target.append(reportView)
          reportView.hidden = false
          reportPanel.mount(true)
        } else if (!compact.contains(reportView)) {
          reportPanel.unmount()
          reportView.hidden = true
          element('dashboard').append(reportView)
        }
      },
    )
  }
  page = clearPlan(!!data.omission || data.freshness === '历史快照' || data.freshness === '时效未知') ?? page
  element('omission').hidden = !data.omission
  set('omission', data.omission ?? '')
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
  if (page === 'report') {
    element('live-view').hidden = true
    element('report-view').hidden = false
    prism.remove()
    reportPanel.mount()
    return
  }
  element('live-view').hidden = false
  element('report-view').hidden = true
  reportPanel.unmount()
  const view = data.pages[page]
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
      meter.setAttribute('aria-label', 'Pyramid 占工作树实测的比例')
      split.append(meter)
    }
    for (const [name, value] of [
      ['Pyramid', amounts.linked],
      ['未归因', amounts.rest],
    ] as const) {
      const cell = document.createElement('div')
      cell.append(textTag('span', name), textTag('bdi', value.toLocaleString('en-US')))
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
  else updateChart = chart(graph, view.performance, undefined, chartOptions)
  if (page === 'monitor') element('breakdown').prepend(prism)
  else prism.remove()
  element('rows').replaceChildren(
    ...view.rows.map(({ label, value, percent }) => {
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
    }),
  )
}

function delay(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    function finish() {
      clearTimeout(timer)
      signal.removeEventListener('abort', finish)
      resolve()
    }
    const timer = setTimeout(finish, ms)
    signal.addEventListener('abort', finish, { once: true })
  })
}

async function refresh(workspaceChanged = false) {
  pending?.abort()
  const operation = new AbortController()
  const { signal } = operation
  pending = operation
  element('panel').setAttribute('aria-busy', 'true')
  clear('loading', !workspaceChanged)
  let method: 'readPanel' | 'followPanel' = 'readPanel'
  let retry = 250
  let rechecks = 0
  while (!signal.aborted) {
    let reply: PanelReply
    try {
      reply = await orca.plugin.request(method, null, { signal, timeoutMs: 20000 })
    } catch {
      // A request wakes an evicted worker. Its prior connection is gone.
      reply = { kind: 'restart' }
    }
    if (signal.aborted) return
    // Orca may deliver a change before readContext, list and the published
    // route agree. Keep a blank loading screen for a bounded initial retry.
    // A revoked or removed live binding must still disappear immediately.
    if (
      method === 'readPanel' &&
      (reply.kind === 'workspace' || reply.kind === 'unregistered') &&
      rechecks < 3
    ) {
      await delay(250 * 2 ** rechecks++, signal)
      continue
    }
    element('panel').setAttribute('aria-busy', 'false')
    method = 'followPanel'
    if (reply.kind === 'snapshot') {
      retry = 250
      const nextPlan = reply.plan?.planId ?? (reply.omission ? reply.project : undefined)
      if (planId && nextPlan && planId !== nextPlan) clear('loading')
      else if (snapshot && snapshot.plan?.revision !== reply.plan?.revision) cancelReport(true, true)
      if (nextPlan) planId = nextPlan
      snapshot = reply
      render(reply)
    } else if (reply.kind === 'restart' || reply.kind === 'unavailable') {
      clear(reply.kind === 'restart' ? 'resync' : 'unavailable', true)
      if (reply.kind === 'restart') method = 'readPanel'
      await delay(retry, signal)
      retry = Math.min(4000, retry * 2)
    } else if (reply.kind === 'resync') clear('resync', true)
    else if (reply.kind !== 'steady') return clear(reply.kind)
  }
}

for (const button of buttons) {
  button.addEventListener('click', () => {
    if (!snapshot) return
    const next = button.dataset.page as Page
    if (next !== 'report') cancelReport(false)
    page = next
    selectCompactPage(next)
    render(snapshot)
  })
}
element('refresh').addEventListener('click', () => {
  void refresh()
})
const listener = orca.on('workspace.changed', ({ context }) => {
  const key = JSON.stringify([context?.workspaceId, context?.branch])
  if (key === scope) return
  scope = key
  void refresh(true)
})
window.addEventListener(
  'pagehide',
  () => {
    pending?.abort()
    listener.dispose()
    clear('loading')
  },
  { once: true },
)
if (!pending) void refresh()
