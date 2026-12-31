import { t, locale, pageLabels, switchLabel } from './i18n.ts'
import { logo } from './art.ts'
import { quality, performance } from './analytics.ts'
import { timeline } from './activity.ts'
import { workflow, next } from './workflow.ts'
import { html, svg, glyph, time, hint } from './markup.ts'
import { chart, type ChartOptions } from './chart.ts'
import type { Persona, Snapshot } from './plan-types.ts'
import type { Page, Snapshot as Dashboard, WeeklyReport } from './view.ts'

const main = document.getElementById('plan')!
const compact = document.getElementById('compact')!
const announce = document.getElementById('announce')!
let dashboard: Dashboard | undefined
let answer: Snapshot | undefined
type Role = Persona | 'independent'
let selected: Role = 'plan'
let refresh: () => void
let showReport: (target: HTMLElement | null) => void
let report: WeeklyReport | undefined
let updateChart: ReturnType<typeof chart> | undefined
let chartOptions: ChartOptions = {}
const canvas = document.createElement('div')
const pages = [
  ['monitor', 'monitor'],
  ['quality', 'gate'],
  ['performance', 'bars'],
  ['report', 'calendar'],
] as const
type Screen = { route: string; filter: string; focus?: string; scroll?: number; expanded?: string[] }
const home = (): Screen => ({ route: 'monitor', filter: '' })
let history: Screen[] = [home()]
let focusKey: string | undefined
const current = () => history[history.length - 1]
const brand = html`<div class="mark">${svg(logo)}Pyramid Monitor</div>`

function renderPlan(view: Snapshot) {
  const { route, filter } = current()
  const labels = pageLabels()
  const reload = t('更新', 'Refresh')
  const active = history[0].route
  const [primary] = next(view)
  document.body.dataset.scene =
    view.lifecycle !== 'active'
      ? view.lifecycle
      : primary[1] === 'person'
        ? 'working'
        : primary[1] === 'conflict'
          ? 'conflict'
          : primary[0] === 'quality' && !view.coverage
            ? 'proof'
            : primary[0]
  const page =
    route === 'report'
      ? html`<div id="report-host"></div>`
      : route === 'performance'
        ? performance(view, selected)
        : route === 'quality'
          ? quality(view, filter, dashboard?.pages.quality.quality)
          : workflow(view, route, filter)
  const context = html`<button
    class="meta"
    data-nav="project"
    aria-label="${t(`現在のプロジェクト ${view.project}、ブランチ ${view.branch}。接続先を表示`, `Current project ${view.project}, branch ${view.branch}. View connection`)}"
  >
    ${glyph('fork')}<span>${view.branch}</span>
  </button>`
  return html`<div class="side">
    <header>
      ${history.length === 1
        ? brand
        : html`<button class="back" data-nav="back">${glyph('back')}${t('戻る', 'Back')}</button>`}
      ${context}
      <button type="button" data-language title="${switchLabel()}" aria-label="${switchLabel()}">
        <span lang="${t('en', 'ja')}">${t('EN', '日本語')}</span>
      </button>
      <button class="sicon" data-nav="refresh" title="${reload}" aria-label="${reload}">
        ${glyph('rotate')}
      </button>
    </header>
    ${history.length === 1
      ? html`<nav aria-label="${t('プロジェクトのモニタリング', 'Project monitor')}">
          ${pages.map(
            ([key, icon]) =>
              html`<button data-page="${key}" aria-current="${key === active ? 'page' : 'false'}">
                ${glyph(icon)}${labels[key]}
              </button>`,
          )}
        </nav>`
      : ''}
    <div class="content" tabindex="-1">${page}</div>
    <footer class="foot">
      <span class="tiny">${glyph('eye')}${t('読み取り専用', 'Read only')}</span>
      <button class="tiny" data-nav="project">${t('計画', 'Plan')} v${view.revision} · ${t('グラフ', 'Graph')} v${view.graph}</button>
      <span class="tiny"
        >${view.live && route !== 'monitor' ? html`<i class="live"></i>${t('接続中', 'Live')}` : glyph('clock')}
        ${time(view.checked)}</span
      >
    </footer>
  </div>`
}

// The event graph supplies navigation only. Counts, boundaries, cutoffs,
// exports and attribution remain authoritative in monitor.report.
function highlights() {
  const slot = main.querySelector<HTMLElement>('.week-list')
  if (
    !slot ||
    !report ||
    !answer ||
    report.freshness !== 'current' ||
    report.status.revision !== 'R' + answer.revision
  )
    return
  const { startUtc, endUtc, asOf, timeZone } = report
  const days = Array<number>(7).fill(0)
  const zone = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone })
  const calendar = new Intl.DateTimeFormat('sv-SE', { timeZone })
  const rows = answer.events.filter((e) => {
    const when = Date.parse(e.at)
    if (when < Date.parse(startUtc) || when >= Date.parse(endUtc) || when > Date.parse(asOf)) return false
    const index = Math.floor((Date.parse(calendar.format(when)) - Date.parse(report!.start)) / 86400000)
    if (index >= 0 && index < 7) days[index]++
    return true
  })
  if (!rows.length) return
  const latest = new Map<string, (typeof rows)[number]>()
  for (const e of rows.slice().reverse())
    if (
      e.node &&
      !latest.has(e.node) &&
      [
        'task.implemented',
        'audit.pass',
        'audit.fail',
        'audit.pending',
        'task.reopened',
        'task.blocked',
      ].includes(e.type)
    )
      latest.set(e.node, e)
  const first = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(zone.format(Date.parse(startUtc)))
  slot.innerHTML = html`<h2>${t('今週の計画履歴', 'Plan activity this week')}</h2>
    ${answer.omitted ? hint(t('最近のイベントのうち、今週の分だけを表示しています。', 'Only recent events from this week are shown.')) : ''}
    <div class="daily">
      ${days.map(
        (total, i) =>
          html`<div>
            <b>${total}</b> <i style="height:${(100 * total) / Math.max(...days)}%"></i
            ><small>${t('月 火 水 木 金 土 日', 'Mon Tue Wed Thu Fri Sat Sun').split(' ')[(first + i) % 7]}</small>
          </div>`,
      )}
    </div>
    ${timeline(answer, latest.size ? [...latest.values()] : rows.reverse())}
    ${answer.serial.length || answer.suggested.length
      ? html`<button class="tiny" data-nav="monitor">${t('次の作業を見る', 'See next step')}${glyph('next')}</button>`
      : ''}`.value
}

export function reportChanged(value?: WeeklyReport) {
  report = value
  const host = main.querySelector('#report-host .report-body')
  if (!host || !report) return
  const slot = document.createElement('section')
  slot.className = 'week-list'
  host.querySelector('.week-list')?.remove()
  host.querySelector('.report-focus')?.after(slot)
  if (!slot.isConnected) host.prepend(slot)
  highlights()
}

function expandedDetails() {
  return Array.from(main.querySelectorAll<HTMLDetailsElement>('details[open]'), (el) => el.className)
}

function render(focus?: string, expanded = expandedDetails()) {
  if (!answer || !dashboard) return
  main.innerHTML = renderPlan(answer).value
  const host = main.querySelector<HTMLElement>('#report-host')
  showReport(host)

  const target = main.querySelector<HTMLElement>('#role-chart')
  const data = dashboard.pages.performance.performance
  if (target && data) {
    if (data.split) {
      const { total, linked, rest } = data.split
      target.innerHTML = html`<div class="assigned">
        <div class="between"><span>${t('Pyramid に帰属', 'Pyramid')}</span><b>${linked.toLocaleString(locale())}</b></div>
        ${total
          ? html`<progress
              max="${total}"
              value="${linked}"
              aria-label="${t('実測トークンのうち Pyramid が占める割合', 'Pyramid share of measured tokens')}"
            ></progress>`
          : ''}
        <div class="between"><span>${t('未分類', 'Unassigned')}</span><b>${rest.toLocaleString(locale())}</b></div>
      </div>`.value
    }
    target.append(canvas)
    if (!updateChart)
      updateChart = chart(
        canvas,
        data,
        (person) => {
          if (person === selected) return
          selected = person
          // Let the chart finish restoring its own keyboard selection.
          queueMicrotask(() => {
            if (current().route === 'performance') render(selector(document.activeElement))
          })
        },
        chartOptions,
      )
  }
  const currentPage = current().route
  if (currentPage === 'performance' || currentPage === 'quality' || currentPage === 'monitor') {
    const view = dashboard.pages[currentPage]
    const lines = view.disclosures ?? []
    if (lines.length)
      main.querySelector('.content')!.insertAdjacentHTML(
        'beforeend',
        html`<section class="additional">
          ${lines.map(
            (d) =>
              html`<details class="more-${d.key}">
                <summary>${d.title} <small>${d.hint}</small>${glyph('next')}</summary>
                ${d.lines.map(([label, value]) => html`<p class="copy"><b>${label}</b> · ${value}</p>`)}
              </details>`,
          )}
        </section>`.value,
      )
  }
  for (const detail of Array.from(main.querySelectorAll<HTMLDetailsElement>('details'))) {
    if (!detail.hasAttribute('data-report-key') && expanded.includes(detail.className)) detail.open = true
  }

  if (focus) {
    const el = main.querySelector<HTMLElement>(focus) ?? main.querySelector<HTMLElement>('.content')
    el?.focus({ preventScroll: true })
  }
}

// Keep only navigation in memory during refresh or resync. Rebuild every
// definition, chart and measurement from the next reading.
let interrupted: { id: string; screens: Screen[]; role: Role; chartOptions: ChartOptions } | undefined

export function selectCompactPage(page: Page) {
  if (interrupted) interrupted.screens = [{ route: page, filter: '' }]
}

export function clearPlan(keepNavigation = false): Page | undefined {
  if (!keepNavigation) interrupted = undefined
  if (!answer) return
  if (keepNavigation) {
    current().focus = selector(document.activeElement)
    current().scroll = window.scrollY
    current().expanded = expandedDetails()
    interrupted = { id: answer.planId, screens: history, role: selected, chartOptions }
  }
  pending?.abort()
  showReport(null)
  report = undefined
  answer = undefined
  dashboard = undefined
  main.replaceChildren()
  main.hidden = true
  main.before(compact)
  document.body.classList.remove('panes')
  main.removeAttribute('aria-busy')
  delete document.body.dataset.scene
  history = [home()]
  selected = 'plan'
  canvas.replaceChildren()
  chartOptions = {}
  updateChart = undefined
  window.scrollTo(0, 0)
  return interrupted?.screens[0].route as Page | undefined
}

function validRoute(plan: Snapshot, route: string) {
  if (route.startsWith('node:')) return plan.monitor.items.some((n) => n.id === route.slice(5))
  if (route.startsWith('handoff:')) return plan.paused.some((p) => p.node === route.slice(8))
  if (route === 'paused') return plan.paused.length > 0
  if (route === 'serial') return plan.serial.length > 0
  if (route === 'parallel') return plan.suggested.length > 0
  if (route === 'conflict') return plan.conflicts.length > 0
  if (route === 'locked') return plan.blocked > 0
  return true
}

export function showPlan(data: Dashboard, page: Page, refreshPanel: () => void, mountReport: typeof showReport) {
  if (!data.plan) return
  if (answer && answer.planId !== data.plan.planId) clearPlan()
  const resume = interrupted?.id === data.plan.planId
  if (interrupted && resume) {
    history = interrupted.screens
    selected = interrupted.role
    chartOptions = interrupted.chartOptions
  } else if (!answer && !interrupted) {
    // The sidebar can open on a summary before the first full plan arrives.
    history = [{ route: page, filter: '' }]
  }
  interrupted = undefined
  // Remove obsolete drill-downs anywhere in the back stack, including
  // handoffs that ended while the task itself is still present.
  const previous = current()
  const plan = data.plan
  history = history.filter(({ route }) => validRoute(plan, route))
  const restore = resume || previous !== current()
  const active = restore ? current().focus : selector(document.activeElement)
  const scroll = restore ? (current().scroll ?? 0) : (answer ? window.scrollY : 0)
  answer = data.plan
  dashboard = data
  refresh = refreshPanel
  showReport = mountReport
  compact.remove()
  main.hidden = false
  main.setAttribute('aria-busy', 'false')
  document.body.classList.add('panes')
  if (updateChart && data.pages.performance.performance) updateChart(data.pages.performance.performance)
  render(active, restore ? current().expanded ?? [] : undefined)
  window.scrollTo(0, scroll)
  void inspectSelection()
  announce.textContent = t(`${answer.project} を読み込みました。グラフ v${answer.graph}`, `Loaded ${answer.project}, graph v${answer.graph}`)
}

function selector(el: Element | null) {
  if (!el || !main.contains(el)) return undefined
  if (el.hasAttribute('data-language')) return 'button[data-language]'
  if (el.hasAttribute('data-key'))
    return '#role-chart button[data-key="' + CSS.escape(el.getAttribute('data-key')!) + '"]'
  if (el.matches('.chart svg')) return '#role-chart svg'
  if (el.tagName === 'SUMMARY') {
    const name = el.parentElement?.classList
    return name?.length
      ? 'details.' + Array.from(name, CSS.escape).join('.') + ' summary'
      : 'details:not([class]) summary'
  }
  for (const key of [
    'data-event',
    'data-page',
    'data-nav',
    'data-filter',
    'data-persona',
    'data-related',
    'data-return',
    'data-role-volume',
  ]) {
    const value = el.getAttribute(key)
    if (value) {
      const section = el.closest(
        '.project-events, .result-list, .readings, .claims, .flow, .related, .usage, .report-head, .foot',
      )
      const prefix = section ? '.' + CSS.escape(section.classList[0]) + ' ' : ''
      return prefix + 'button[' + key + '="' + CSS.escape(value) + '"]'
    }
  }
  return undefined
}

function navigate(route: string, tab = false) {
  if (route === 'refresh') return refresh()
  if (!answer) return
  if (route === 'week') route = 'report'
  if (route === 'back' && history.length === 1) return
  if (tab || route === 'monitor' || route === 'report') {
    history = [{ route, filter: '' }]
    focusKey = 'button[data-page="' + route + '"]'
  } else if (route === 'back') {
    history.pop()
    focusKey = current().focus
  } else {
    if (route === 'paused' && answer.paused.length === 1) route = 'handoff:' + answer.paused[0].node
    current().focus = selector(document.activeElement) ?? 'button[data-nav="' + CSS.escape(route) + '"]'
    current().scroll = window.scrollY
    current().expanded = expandedDetails()
    const prior = history.findIndex((p) => p.route === route)
    if (prior >= 0) history = history.slice(0, prior + 1)
    else if (route.startsWith('quality:')) history.push({ route: 'quality', filter: route.slice(8) })
    else history.push({ route, filter: '' })
    focusKey = '.content'
  }
  render(focusKey, route === 'back' ? current().expanded : [])
  window.scrollTo(0, route === 'back' ? (current().scroll ?? 0) : 0)
  void inspectSelection()
}

let pending: AbortController | undefined
async function inspectSelection() {
  pending?.abort()
  const plan = answer
  const { route } = current()
  const selection = ['serial', 'parallel', 'conflict'].includes(route) ? 'frontier' : route
  if (!plan || !/^(?:locked$|frontier$|(?:node|handoff):)/.test(selection)) return
  const operation = new AbortController()
  pending = operation
  const { signal } = operation
  const note = document.createElement('p')
  note.className = 'tiny inspect-status'
  note.setAttribute('role', 'status')
  note.textContent = t('現在の記録を確認中…', 'Checking current records…')
  main.querySelector('.content')?.append(note)
  const result = await orca.plugin
    .request('inspectPlan', { selection, graph: plan.graph }, { signal, timeoutMs: 10000 })
    .catch(() => null)
  if (signal.aborted || answer !== plan || route !== current().route) return
  if (!result) {
    note.textContent = t('最新の記録を確認できません。現在のスナップショットのみを表示しています。', 'Unable to verify the latest records. Showing only the current snapshot.')
    return
  }
  if (result.definition) {
    const i = plan.definitions.findIndex((n) => n.id === result.definition!.id)
    if (i >= 0) plan.definitions[i] = result.definition
  }
  if (result.step) {
    const pause = plan.paused.find((p) => 'handoff:' + p.node === route)
    if (pause?.detail) pause.detail.step = result.step
  }
  if (selection === 'frontier' && result.links) {
    plan.conflicts = result.conflicts ?? []
    plan.serial = result.links.map((row) => ({
      id: row.id,
      title: plan.monitor.items.find((n) => n.id === row.id)!.title,
      reasons: row.values,
    }))
  }
  if (selection === 'locked' && result.links?.length) {
    plan.locked = result.links.map((row) => ({
      id: row.id,
      title: plan.monitor.items.find((n) => n.id === row.id)!.title,
      requires: row.values,
    }))
  }
  const scroll = window.scrollY
  render(selector(document.activeElement))
  window.scrollTo(0, scroll)
}

function jump(selector: string) {
  const target = main.querySelector<HTMLElement>(selector)
  target?.focus({ preventScroll: true })
  target?.scrollIntoView({ block: 'start' })
}

function choosePersona(key: string, returning = false) {
  if (!['plan', 'execute', 'check', 'advise', 'independent'].includes(key)) return
  selected = key as typeof selected
  render('[data-persona="' + key + '"]')
  const data = dashboard?.pages.performance.performance
  if (!returning && data && selected !== 'independent') updateChart?.(data, selected)
}
main.addEventListener('click', (event) => {
  const el = (event.target as Element).closest<HTMLElement>('button,[data-nav]')
  if (!el) return
  if (el.dataset.roleVolume) {
    choosePersona(el.dataset.roleVolume)
    jump('.usage')
  } else if (el.dataset.return) {
    choosePersona(el.dataset.return, true)
    jump('[data-persona="' + CSS.escape(el.dataset.return) + '"]')
  } else if (el.dataset.related) jump('.related')
  else if (el.dataset.nav) navigate(el.dataset.nav)
  else if (el.dataset.page) navigate(el.dataset.page, true)
  else if (el.dataset.filter) {
    current().filter = el.dataset.filter
    render(selector(el))
  } else if (el.dataset.persona) choosePersona(el.dataset.persona)
})
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && history.length > 1) {
    e.preventDefault()
    navigate('back')
  }
})

function highlight(level?: string) {
  const chart = main.querySelector<HTMLElement>('.overview')
  if (!chart) return
  if (level) chart.dataset.lit = level
  else delete chart.dataset.lit
  chart
    .querySelectorAll<HTMLElement>('.tier,.stat')
    .forEach((el) => el.classList.toggle(el.tagName === 'BUTTON' ? 'hit' : 'lit', el.dataset.level === level))
}
for (const name of ['pointerover', 'focusin'])
  main.addEventListener(name, (event) =>
    highlight((event.target as Element).closest<HTMLElement>('[data-level]')?.dataset.level),
  )
for (const name of ['pointerleave', 'focusout']) main.addEventListener(name, () => highlight())
