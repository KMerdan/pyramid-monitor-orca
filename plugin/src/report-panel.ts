import { locale, t } from './i18n.ts'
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

type ReportError = Exclude<ReportReply['kind'], 'report'>

function reportError(reason: ReportError): [string, string, boolean] {
  const messages: Record<ReportError, [string, string, boolean]> = {
    workspace: [t('ワークスペースを選択してください', 'Select a workspace'),
      t('Orca で登録済みのローカル Git ワークツリーを開いてください。', 'Open a registered local Git worktree in Orca.'), false],
    unavailable: [t('週報を利用できません', 'Weekly report unavailable'),
      t('ローカルの Monitor に接続できません。サービスの状態を確認し、再試行してください。',
        'Could not connect to the local Monitor service. Check the service and try again.'), true],
    unregistered: [t('ワークツリーが未登録です', 'Worktree not registered'),
      t('ローカルの Monitor でこのワークツリーの登録を確認し、再試行してください。',
        'Check that this worktree is registered with the local Monitor service, then try again.'), true],
    remote: [t('ローカルのワークツリーが必要です', 'Local worktree required'),
      t('Orca で登録済みのローカル Git ワークツリーに切り替えてください。', 'Switch to a registered local Git worktree in Orca.'), false],
    revoked: [t('Monitor がアクセスを拒否しました', 'Monitor denied access'),
      t('ローカルの Monitor でこのワークツリーへのアクセス権を確認し、再試行してください。',
        'Check access to this worktree in the local Monitor service, then try again.'), true],
    incompatible: [t('Monitor のバージョンに互換性がありません', 'Incompatible Monitor version'),
      t('プロトコル v1 に対応した Monitor で再試行してください。', 'Try again with a Monitor service that supports protocol v1.'), true],
    unsupported: [t('週報に対応していません', 'Weekly reports unsupported'),
      t('現在の Monitor は monitor.report に対応していません。サービスを更新して再試行してください。',
        'This version of Monitor lacks monitor.report support. Update the service and try again.'), true],
    protocol: [t('週報を検証できません', 'Could not validate the report'),
      t('形式が正しくないか、必要な指標が不足しているため表示できません。',
        'The report format is invalid or required metrics are missing.'), true],
    expired: [t('スナップショットの有効期限が切れました', 'Snapshot expired'),
      t('読み込み中に Monitor の履歴が更新されました。週報を再読み込みしてください。',
        'Monitor updated its history while the report was loading. Reload the report.'), true],
    invalid: [t('週報の設定が正しくありません', 'Invalid report settings'),
      t('開始日と IANA タイムゾーンを確認してください。', 'Check the start date and IANA time zone.'), false],
    denied: [t('ワークスペースを読み取れません', 'Cannot read the workspace'),
      t('Orca のワークスペースの読み取り権限を確認してください。', 'Check the workspace read permissions in Orca.'), false],
    error: [t('週報を読み込めません', 'Could not load the weekly report'),
      t('しばらくしてから再試行してください。', 'Please try again later.'), true],
    restart: [t('週報を更新しています…', 'Updating weekly report…'), '', false],
  }
  return messages[reason]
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
  | { kind: 'error'; reason: ReportError }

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
        copyStatus = t('選択した週報の匿名化済み Markdown をコピーしました。', 'Copied the selected report as redacted Markdown.')
        onAnnounce(copyStatus)
        render()
        return
      } catch {
        // Fall through to manual selection when clipboard write is denied or unavailable.
      }
    }
    fallbackOpen = true
    copyStatus = t('クリップボードを使用できません。下の匿名化済み Markdown を選択してコピーしてください。', 'Clipboard unavailable. Select and copy the redacted Markdown below.')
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

    const notice = textTag('p', t('週報は現在の状態と分けて表示します。内容は読み取り専用で、必要なときにコピーできます。', 'Weekly reports are separate from live status. You can read or copy them.'), 'report-banner')
    controls.append(notice)

    const navRow = document.createElement('div')
    navRow.className = 'report-nav'
    navRow.setAttribute('role', 'group')
    navRow.setAttribute('aria-label', t('対象週の選択', 'Choose a week'))

    const prevBtn = textTag('button', t('前の週', 'Previous week')) as HTMLButtonElement
    prevBtn.type = 'button'
    prevBtn.dataset.action = 'prev-week'
    prevBtn.disabled = !selectedStart && !currentReport
    prevBtn.addEventListener('click', () => {
      const base = selectedStart ?? currentReport?.start
      if (!base || !validDate(base)) return
      selectedStart = shiftDate(base, -7)
      requestWindow(selectedStart)
    })

    const activeBtn = textTag('button', t('直近の活動週', 'Last active week')) as HTMLButtonElement
    activeBtn.type = 'button'
    activeBtn.dataset.action = 'active-week'
    activeBtn.addEventListener('click', () => {
      selectedStart = undefined
      requestActive()
    })

    const nextBtn = textTag('button', t('次の週', 'Next week')) as HTMLButtonElement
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
    dateWrap.append(textTag('span', t('週の開始日', 'Week start')))
    const dateInput = document.createElement('input')
    dateInput.id = 'report-start'
    dateInput.type = 'date'
    dateInput.lang = locale()
    dateInput.value = selectedStart ?? currentReport?.start ?? ''
    dateInput.addEventListener('change', () => {
      if (!validDate(dateInput.value)) return
      selectedStart = dateInput.value
      requestWindow(selectedStart)
    })
    dateWrap.append(dateInput)

    const zoneWrap = document.createElement('label')
    zoneWrap.htmlFor = 'report-zone'
    zoneWrap.append(textTag('span', t('タイムゾーン', 'Time zone')))
    const zoneSelect = document.createElement('select')
    zoneSelect.id = 'report-zone'
    zoneSelect.lang = locale()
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
        textTag('h1', state.kind === 'loading' ? state.label : t('週報を準備しています…', 'Preparing weekly report…')),
        textTag(
          'p',
          selectedStart
            ? t(`${timeZone} · ${selectedStart} からの1週間`, `${timeZone} · Week starting ${selectedStart}`)
            : t(`${timeZone} · 前週の月曜から日曜まで`, `${timeZone} · Last full week, Monday through Sunday`),
        ),
      )
      body.append(card)
      return
    }

    if (state.kind === 'error') {
      const [title, hint, retryable] = reportError(state.reason)
      const card = document.createElement('section')
      card.className = 'report-state'
      card.dataset.emphasis = 'attention'
      card.append(textTag('h1', title))
      if (hint) card.append(textTag('p', hint))
      if (retryable) {
        const retryBtn = textTag('button', t('再読み込み', 'Reload'), 'report-action') as HTMLButtonElement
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
      [t('現地時間', 'Local dates'), t(`${report.start} 〜 ${report.end}（終了日を除く）· ${report.timeZone}`,
        `${report.start} to ${report.end} (exclusive) · ${report.timeZone}`)],
      [t('対象期間（UTC）', 'Period (UTC)'), `${report.startUtc} – ${report.endUtc}`],
      [t('集計時点（UTC）', 'Cutoff (UTC)'), report.asOf],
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
    const copyBtn = textTag('button', t('Markdown をコピー', 'Copy Markdown'), 'report-action') as HTMLButtonElement
    copyBtn.type = 'button'
    copyBtn.dataset.action = 'copy-markdown'
    copyBtn.addEventListener('click', () => {
      void copyMarkdown(report)
    })
    copyBar.append(copyBtn)
    if (report.continueActiveStart) {
      const continueBtn = textTag('button', t('さらにさかのぼる', 'Search further back'), 'report-secondary') as HTMLButtonElement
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
      label.textContent = t('匿名化済み Markdown（手動コピー用）', 'Redacted Markdown for manual copying')
      const area = document.createElement('textarea')
      area.id = 'report-markdown'
      area.lang = 'en' // The exported Markdown follows the Monitor CLI.
      area.readOnly = true
      area.rows = 8
      area.value = report.markdown
      const selectBtn = textTag('button', t('すべて選択', 'Select all'), 'report-secondary') as HTMLButtonElement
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

    const activityHeading = textTag('h2', t('期間中の活動', 'Activity during the period'), 'report-heading')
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
    statusBlock.append(textTag('h2', t('集計時点の状態', 'Status at the cutoff'), 'report-heading'))
    statusBlock.append(
      textTag(
        'p',
        t(`${report.status.observed}（${report.status.freshness}）。期間中の活動とは別に記録した状態です。`,
          `${report.status.observed} (${report.status.freshness}). This snapshot is separate from activity during the period.`),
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
      textTag('dt', t('記録された Git HEAD', 'Observed Git HEAD')),
      textTag('dd', report.status.gitHead ?? t('不明（未収集または最新の状態を未確認）', 'Unknown (missing or out of date)')),
    )
    statusList.append(headRow)
    statusBlock.append(statusList)
    if (report.status.gitHead) {
      statusBlock.append(textTag('p', t('過去の監査記録だけでは、この Git HEAD の承認を確認できません。', 'Past audits do not establish approval for this Git HEAD.'), 'report-subnote'))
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
