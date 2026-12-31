import { t, locale, setLanguage, pageLabels, switchLabel } from './i18n.ts'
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

const messages = () => ({
  workspace: [t('ワークスペースを選択', 'Choose a workspace'), t('Orca でプロジェクトを開くと、サイドバーが切り替わります。', 'Open a project in Orca to see it in the sidebar.')],
  unavailable: [t('Monitor に未接続', 'Monitor is offline'), t('ローカルの Monitor が起動しているか確認してください。自動で再接続します。', 'Check that Monitor is running locally. The sidebar will retry automatically.')],
  unregistered: [t('未登録の作業ツリー', 'Unregistered worktree'), t('ローカルの Monitor で作業ツリーの登録を確認し、更新してください。', 'Check the worktree registration in your local Monitor, then refresh.')],
  remote: [t('ローカル作業ツリーが必要です', 'Local worktree required'), t('Orca で登録済みのローカル Git 作業ツリーを選択してください。', 'Select a registered local Git worktree in Orca.')],
  revoked: [t('Monitor へのアクセスが拒否されました', 'Monitor denied access'), t('Monitor でこの作業ツリーのアクセス権を確認し、更新してください。', 'Check access to this worktree in Monitor, then refresh.')],
  incompatible: [t('Monitor のバージョンが非対応です', 'Incompatible Monitor version'), t('v1 のスナップショットと購読に対応した Monitor に切り替えてから更新してください。', 'Use a Monitor service that supports v1 snapshots and subscriptions, then refresh.')],
  protocol: [t('スナップショットを確認できません', 'Invalid snapshot'), t('Monitor のバージョンと動作状況を確認してください。', 'Check the version and status of the local Monitor service.')],
  resync: [t('再同期中…', 'Syncing again…'), t('最新のスナップショットを取得しています。', 'Fetching the latest snapshot.')],
  denied: [t('ワークスペースにアクセスできません', 'Workspace access denied'), t('Orca の読み取り権限を確認し、更新してください。', 'Check workspace read access in Orca, then refresh.')],
  error: [t('ワークスペースを読み込めません', 'Could not load workspace'), t('ワークスペースを選び直すか、後でもう一度更新してください。', 'Reselect the workspace or try refreshing later.')],
  loading: [t('ワークスペースを読み込み中…', 'Loading workspace…'), ''],
})

// This preference belongs to this panel origin. Private mode may disable
// browser storage, in which case switching still works for the open panel.
const preference = 'pyramid-monitor.language'
function updateLanguage() {
  document.documentElement.lang = locale()
  const language = compact.querySelector<HTMLButtonElement>('[data-language]')!
  const target = language.querySelector('span')!
  target.textContent = t('EN', '日本語')
  target.lang = t('en', 'ja')
  language.title = switchLabel()
  language.setAttribute('aria-label', switchLabel())
  const reload = element('refresh')
  reload.title = t('ワークスペースを更新', 'Refresh workspace')
  reload.setAttribute('aria-label', reload.title)
  compact.querySelector('nav')!.setAttribute('aria-label', t('プロジェクトのモニタリング', 'Project monitor'))
  reportView.setAttribute('aria-label', t('過去の週報', 'Weekly reports'))
  const labels = pageLabels()
  for (const button of buttons) button.lastChild!.textContent = labels[button.dataset.page as Page]
}
try {
  if (localStorage.getItem(preference) === 'en') setLanguage('en')
} catch { /* The default is Japanese. */ }
updateLanguage()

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

function cancelReport(keepSelection = false) {
  reportSequence++
  reportPending?.abort()
  reportPending = undefined
  reportPanel.reset(keepSelection)
  reportChanged()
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
    label: request.mode === 'active' ? t('活動のある週を検索中…', 'Finding the latest active week…') : t('週報を読み込んでいます…', 'Loading weekly report…'),
  })
  let reply: ReportReply
  try {
    reply = await orca.plugin.request('readReport', locale() === 'ja' ? request : { ...request, language: 'en' }, { signal: operation.signal, timeoutMs: 20000 })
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

function clear(reason: keyof ReturnType<typeof messages>, keepNavigation = false) {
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
  cancelReport(keepNavigation)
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
  const [message, hint] = messages()[reason]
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
  page = clearPlan(!!data.omission || data.freshnessState === 'stale' || data.freshnessState === 'unknown') ?? page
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
  const current = data.freshnessState === 'current'
  set('live', current ? t('ライブ · 読み取り専用', 'Live · Read only') : data.freshness ?? t('読み取り専用', 'Read only'))
  element('live').dataset.fresh = String(current)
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
      meter.setAttribute('aria-label', t('実測トークンのうち Pyramid が占める割合', 'Pyramid share of measured tokens'))
      split.append(meter)
    }
    for (const [name, value] of [
      ['Pyramid', amounts.linked],
      [t('未分類', 'Unassigned'), amounts.rest],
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
      reply = await orca.plugin.request(method, locale() === 'ja' ? null : { language: 'en' }, { signal, timeoutMs: 20000 })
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
      else if (snapshot && snapshot.plan?.revision !== reply.plan?.revision) cancelReport(true)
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
    // A cancelled request cannot complete the loading state on return.
    if (next !== 'report' && reportPending) cancelReport(true)
    page = next
    selectCompactPage(next)
    render(snapshot)
  })
}
document.addEventListener('click', (event) => {
  if (!(event.target instanceof Element) || !event.target.closest('button[data-language]')) return
  setLanguage(locale() === 'ja' ? 'en' : 'ja')
  try { localStorage.setItem(preference, locale()) } catch { /* Session only. */ }
  updateLanguage()
  void refresh()
})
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
