import type { Disclosure, ReportReply, ReportRequest, WeeklyReport } from './view.ts'

const COMMON_ZONES = [
  'UTC',
  'Asia/Tokyo',
  'Asia/Shanghai',
  'America/New_York',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Australia/Sydney',
] as const

const zonePattern = /^[A-Za-z0-9_+-]+(\/[A-Za-z0-9_+-]+)*$/
const datePattern = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/

const reportErrors: Record<Exclude<ReportReply['kind'], 'report'>, [string, string, boolean]> = {
  workspace: ['请选择工作区', '在 Orca 中打开已注册的本机 Git 工作树后重试。', false],
  unavailable: ['历史周报暂不可用', '无法连接本机 Monitor 服务，请检查服务状态后重试。', true],
  unregistered: ['工作树尚未注册', '请在本机 Monitor 中检查此工作树的注册信息，然后重试。', true],
  remote: ['需要本机工作树', '请在 Orca 中切换到已注册的本机 Git 工作树。', false],
  revoked: ['Monitor 拒绝访问', '请在本机 Monitor 中确认此工作树的授权，然后重试。', true],
  incompatible: ['Monitor 版本不兼容', '请使用支持 v1 协议的 Monitor 服务，然后重试。', true],
  unsupported: ['服务暂不支持周报', '当前 Monitor 服务未启用 monitor.report 能力，请升级后重试。', true],
  protocol: ['周报校验失败', '收到的周报格式或指标不完整，已拒绝展示。', true],
  expired: ['快照已过期', 'Monitor 历史快照在读取期间已刷新，请重新加载该周报。', true],
  invalid: ['参数无效', '请检查所选起始日期与显式 IANA 时区。', false],
  denied: ['无法读取工作区', '请检查 Orca 中的工作区读取权限。', false],
  error: ['周报读取失败', '读取历史周报时发生错误，请稍后重试。', true],
  restart: ['正在更新历史周报…', '', false],
}

export type ReportController = {
  mount: (active?: boolean) => void
  unmount: () => void
  reset: (keepSelection?: boolean) => void
  setState: (state: ReportState) => void
}

export type ReportState =
  | { kind: 'idle' }
  | { kind: 'loading'; label: string }
  | { kind: 'report'; report: WeeklyReport }
  | { kind: 'error'; reason: Exclude<ReportReply['kind'], 'report'> }

export function detectTimeZone(): string {
  try {
    const candidate = Intl.DateTimeFormat().resolvedOptions().timeZone
    if (candidate && candidate.length <= 96 && candidate !== 'Local' && zonePattern.test(candidate)) {
      new Intl.DateTimeFormat('en-US', { timeZone: candidate })
      return candidate
    }
  } catch {
    // Fall back to explicit UTC when the browser zone is unavailable.
  }
  return 'UTC'
}

function validDate(date: string) {
  const match = datePattern.exec(date)
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const probe = new Date(Date.UTC(year, month - 1, day))
  return probe.getUTCFullYear() === year && probe.getUTCMonth() + 1 === month && probe.getUTCDate() === day
}

function shiftDate(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number)
  const next = new Date(Date.UTC(year, month - 1, day + days))
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${String(next.getUTCFullYear()).padStart(4, '0')}-${pad(next.getUTCMonth() + 1)}-${pad(next.getUTCDate())}`
}

function textTag(tag: string, text: string, className?: string) {
  const el = document.createElement(tag)
  el.textContent = text
  if (className) el.className = className
  return el
}

export function createReportPanel(
  container: HTMLElement,
  onRequest: (request: ReportRequest) => void,
  onAnnounce: (message: string) => void,
  onRender?: (report?: WeeklyReport) => void,
): ReportController {
  let mounted = false
  let timeZone = detectTimeZone()
  let selectedStart: string | undefined
  let lastRequest: ReportRequest | undefined
  let currentReport: WeeklyReport | undefined
  let state: ReportState = { kind: 'idle' }
  let copyStatus = ''
  let fallbackOpen = false
  let openDisclosures = new Set<string>()

  function buildZones(): string[] {
    const zones = new Set<string>()
    zones.add(timeZone)
    for (const z of COMMON_ZONES) zones.add(z)
    return [...zones]
  }

  function requestWindow(start?: string) {
    const req: ReportRequest = start
      ? { mode: 'window', timeZone, start, end: shiftDate(start, 7) }
      : { mode: 'window', timeZone }
    lastRequest = req
    copyStatus = ''
    fallbackOpen = false
    onRequest(req)
  }

  function requestActive(start?: string) {
    const req: ReportRequest = start
      ? { mode: 'active', timeZone, start, end: shiftDate(start, 7) }
      : { mode: 'active', timeZone }
    lastRequest = req
    copyStatus = ''
    fallbackOpen = false
    onRequest(req)
  }

  function syncDisclosureState() {
    for (const details of Array.from(
      container.querySelectorAll<HTMLDetailsElement>('details[data-report-key]'),
    )) {
      const key = details.dataset.reportKey
      if (!key) continue
      if (details.open) openDisclosures.add(key)
      else openDisclosures.delete(key)
    }
  }

  function renderDisclosures(items: Disclosure[]) {
    const wrap = document.createElement('div')
    wrap.className = 'report-disclosures'
    for (const item of items) {
      const details = document.createElement('details')
      details.dataset.reportKey = item.key
      if (openDisclosures.has(item.key)) details.open = true
      details.addEventListener('toggle', () => {
        if (details.open) openDisclosures.add(item.key)
        else openDisclosures.delete(item.key)
      })
      const summary = document.createElement('summary')
      summary.append(textTag('span', item.title), textTag('small', item.hint))
      const body = document.createElement('div')
      for (const [label, value] of item.lines) {
        const line = document.createElement('div')
        line.append(textTag('span', label), textTag('bdi', value))
        body.append(line)
      }
      details.append(summary, body)
      wrap.append(details)
    }
    return wrap
  }

  async function copyMarkdown(report: WeeklyReport) {
    const text = report.markdown
    const clipboard = navigator.clipboard
    if (clipboard && typeof clipboard.writeText === 'function') {
      try {
        await clipboard.writeText(text)
        fallbackOpen = false
        copyStatus = '已复制已脱敏 Markdown（仅含所选周报）'
        onAnnounce(copyStatus)
        render()
        return
      } catch {
        // Fall through to manual selection when clipboard write is denied or unavailable.
      }
    }
    fallbackOpen = true
    copyStatus = '剪贴板不可用，请手动选择并复制下方已脱敏 Markdown'
    onAnnounce(copyStatus)
    render()
    const box = container.querySelector<HTMLTextAreaElement>('#report-markdown')
    if (box) {
      box.focus()
      box.select()
    }
  }

  function renderControls() {
    const controls = document.createElement('div')
    controls.className = 'report-controls'

    const notice = textTag('p', '历史周报 · 独立于实时状态（仅只读展示与用户主动复制）', 'report-banner')
    controls.append(notice)

    const navRow = document.createElement('div')
    navRow.className = 'report-nav'

    const prevBtn = textTag('button', '上一周') as HTMLButtonElement
    prevBtn.type = 'button'
    prevBtn.dataset.action = 'prev-week'
    prevBtn.disabled = !selectedStart && !currentReport
    prevBtn.addEventListener('click', () => {
      const base = selectedStart ?? currentReport?.start
      if (!base || !validDate(base)) return
      selectedStart = shiftDate(base, -7)
      requestWindow(selectedStart)
    })

    const activeBtn = textTag('button', '最近活跃周') as HTMLButtonElement
    activeBtn.type = 'button'
    activeBtn.dataset.action = 'active-week'
    activeBtn.addEventListener('click', () => {
      selectedStart = undefined
      requestActive()
    })

    const nextBtn = textTag('button', '下一周') as HTMLButtonElement
    nextBtn.type = 'button'
    nextBtn.dataset.action = 'next-week'
    nextBtn.disabled = !selectedStart && !currentReport
    nextBtn.addEventListener('click', () => {
      const base = selectedStart ?? currentReport?.start
      if (!base || !validDate(base)) return
      selectedStart = shiftDate(base, 7)
      requestWindow(selectedStart)
    })

    navRow.append(prevBtn, activeBtn, nextBtn)
    controls.append(navRow)

    const fieldRow = document.createElement('div')
    fieldRow.className = 'report-fields'

    const dateWrap = document.createElement('label')
    dateWrap.htmlFor = 'report-start'
    dateWrap.append(textTag('span', '周起始日'))
    const dateInput = document.createElement('input')
    dateInput.id = 'report-start'
    dateInput.type = 'date'
    dateInput.value = selectedStart ?? currentReport?.start ?? ''
    dateInput.addEventListener('change', () => {
      if (!validDate(dateInput.value)) return
      selectedStart = dateInput.value
      requestWindow(selectedStart)
    })
    dateWrap.append(dateInput)

    const zoneWrap = document.createElement('label')
    zoneWrap.htmlFor = 'report-zone'
    zoneWrap.append(textTag('span', '显式时区'))
    const zoneSelect = document.createElement('select')
    zoneSelect.id = 'report-zone'
    for (const z of buildZones()) {
      const opt = document.createElement('option')
      opt.value = z
      opt.textContent = z
      opt.selected = z === timeZone
      zoneSelect.append(opt)
    }
    zoneSelect.addEventListener('change', () => {
      timeZone = zoneSelect.value
      requestWindow(selectedStart)
    })
    zoneWrap.append(zoneSelect)

    fieldRow.append(dateWrap, zoneWrap)
    controls.append(fieldRow)

    return controls
  }

  function renderBody(body: HTMLElement) {
    if (state.kind === 'loading' || state.kind === 'idle') {
      const card = document.createElement('section')
      card.className = 'report-state'
      card.append(
        textTag('h1', state.kind === 'loading' ? state.label : '正在准备历史周报…'),
        textTag(
          'p',
          `时区 ${timeZone}${selectedStart ? ` · 起始 ${selectedStart}` : ' · 默认上一个完整周一至周一'}`,
        ),
      )
      body.append(card)
      return
    }

    if (state.kind === 'error') {
      const [title, hint, retryable] = reportErrors[state.reason]
      const card = document.createElement('section')
      card.className = 'report-state'
      card.dataset.emphasis = 'attention'
      card.append(textTag('h1', title))
      if (hint) card.append(textTag('p', hint))
      if (retryable) {
        const retryBtn = textTag('button', '重新加载', 'report-action') as HTMLButtonElement
        retryBtn.type = 'button'
        retryBtn.dataset.action = 'retry-report'
        retryBtn.addEventListener('click', () => {
          if (lastRequest) onRequest({ ...lastRequest })
          else requestWindow(selectedStart)
        })
        card.append(retryBtn)
      }
      body.append(card)
      return
    }

    const report = state.report
    const summary = document.createElement('section')
    summary.className = 'report-focus'
    summary.dataset.emphasis = report.emphasis

    const top = document.createElement('div')
    top.className = 'topline'
    top.append(
      textTag('span', report.caption, 'report-caption'),
      textTag('bdi', `${report.start} → ${report.end}`, 'report-range'),
    )
    summary.append(top)
    summary.append(textTag('h1', report.headline))
    summary.append(textTag('p', report.note))

    const rangeMeta = document.createElement('dl')
    rangeMeta.className = 'report-meta'
    const metaPairs: [string, string][] = [
      ['本地时间范围', `${report.start} 至 ${report.end}（不含）· ${report.timeZone}`],
      ['UTC 对应区间', `${report.startUtc} – ${report.endUtc}`],
      ['统计截点 UTC', report.asOf],
    ]
    for (const [k, v] of metaPairs) {
      const row = document.createElement('div')
      row.append(textTag('dt', k), textTag('dd', v))
      rangeMeta.append(row)
    }
    summary.append(rangeMeta)

    if (report.searchNotice) {
      summary.append(textTag('p', report.searchNotice, 'report-notice'))
    }

    const copyBar = document.createElement('div')
    copyBar.className = 'report-copy-bar'
    const copyBtn = textTag('button', '复制 Markdown', 'report-action') as HTMLButtonElement
    copyBtn.type = 'button'
    copyBtn.dataset.action = 'copy-markdown'
    copyBtn.addEventListener('click', () => {
      void copyMarkdown(report)
    })
    copyBar.append(copyBtn)
    if (report.continueActiveStart) {
      const continueBtn = textTag('button', '继续向前查找', 'report-secondary') as HTMLButtonElement
      continueBtn.type = 'button'
      continueBtn.dataset.action = 'continue-active'
      const nextStart = report.continueActiveStart
      continueBtn.addEventListener('click', () => {
        selectedStart = nextStart
        requestActive(nextStart)
      })
      copyBar.append(continueBtn)
    }
    if (copyStatus) {
      const statusEl = textTag('span', copyStatus, 'report-copy-status')
      statusEl.setAttribute('role', 'status')
      copyBar.append(statusEl)
    }
    summary.append(copyBar)

    if (fallbackOpen) {
      const fallback = document.createElement('div')
      fallback.className = 'report-fallback'
      const label = document.createElement('label')
      label.htmlFor = 'report-markdown'
      label.textContent = '已脱敏 Markdown（手选复制）'
      const area = document.createElement('textarea')
      area.id = 'report-markdown'
      area.readOnly = true
      area.rows = 8
      area.value = report.markdown
      const selectBtn = textTag('button', '全选文本', 'report-secondary') as HTMLButtonElement
      selectBtn.type = 'button'
      selectBtn.dataset.action = 'select-markdown'
      selectBtn.addEventListener('click', () => {
        area.focus()
        area.select()
      })
      fallback.append(label, area, selectBtn)
      summary.append(fallback)
    }

    body.append(summary)

    const activityHeading = textTag('h2', '历史区间活动', 'report-heading')
    body.append(activityHeading)

    for (const section of report.activity) {
      const block = document.createElement('section')
      block.className = 'report-block'
      block.append(textTag('h3', section.title))
      const list = document.createElement('dl')
      list.className = 'report-list'
      for (const [label, value] of section.rows) {
        const row = document.createElement('div')
        row.append(textTag('dt', label), textTag('dd', value))
        list.append(row)
      }
      block.append(list)
      body.append(block)
    }

    const statusBlock = document.createElement('section')
    statusBlock.className = 'report-block report-status-block'
    statusBlock.append(textTag('h2', '截至时间点的状态', 'report-heading'))
    statusBlock.append(
      textTag(
        'p',
        `观测时间：${report.status.observed}（${report.status.freshness}）。与上方区间历史活动分别统计。`,
        'report-subnote',
      ),
    )
    const statusList = document.createElement('dl')
    statusList.className = 'report-list'
    for (const [label, value] of report.status.rows) {
      const row = document.createElement('div')
      row.append(textTag('dt', label), textTag('dd', value))
      statusList.append(row)
    }
    const headRow = document.createElement('div')
    headRow.append(
      textTag('dt', '关联 Git HEAD'),
      textTag('dd', report.status.gitHead ?? '未知（未采集或非当前观测）'),
    )
    statusList.append(headRow)
    statusBlock.append(statusList)
    if (report.status.gitHead) {
      statusBlock.append(textTag('p', '历史审计记录不能证明该 Git HEAD 已通过当前审批。', 'report-subnote'))
    }
    body.append(statusBlock)

    body.append(renderDisclosures(report.disclosures))
  }

  function render() {
    if (!mounted) return
    const active = document.activeElement
    const focusKey =
      active instanceof HTMLElement
        ? active.id ||
          active.dataset.action ||
          active.closest<HTMLElement>('details[data-report-key]')?.dataset.reportKey
        : undefined
    syncDisclosureState()
    const body = document.createElement('div')
    body.className = 'report-body'
    renderBody(body)
    container.replaceChildren(renderControls(), body)
    onRender?.(state.kind === 'report' ? state.report : undefined)
    if (focusKey) {
      const target = container.querySelector<HTMLElement>(
        `#${CSS.escape(focusKey)}, [data-action="${CSS.escape(focusKey)}"], details[data-report-key="${CSS.escape(focusKey)}"] summary`,
      )
      target?.focus({ preventScroll: true })
    }
  }

  return {
    mount(active = false) {
      mounted = true
      if (state.kind === 'idle') {
        if (active && !selectedStart) requestActive()
        else requestWindow(selectedStart)
      } else {
        render()
      }
    },
    unmount() {
      mounted = false
      container.replaceChildren()
    },
    reset(keepSelection = false) {
      currentReport = undefined
      if (!keepSelection) {
        selectedStart = undefined
        timeZone = detectTimeZone()
      }
      lastRequest = undefined
      copyStatus = ''
      fallbackOpen = false
      openDisclosures = new Set()
      state = { kind: 'idle' }
      if (mounted) container.replaceChildren()
    },
    setState(next: ReportState) {
      state = next
      if (next.kind === 'report') {
        currentReport = next.report
        selectedStart = next.report.start
        timeZone = next.report.timeZone
      } else if (next.kind === 'error') {
        currentReport = undefined
        copyStatus = ''
        fallbackOpen = false
      }
      render()
    },
  }
}
