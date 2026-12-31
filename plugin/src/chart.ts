import { locale, t } from './i18n.ts'
import type { Bar, Performance } from './view.ts'

type Axis = 'phase' | 'role' | 'session' | 'provider' | 'model'
type Mode = '3D' | '2D' | 'data'
// Safe to carry across a refresh. Session positions, labels, DOM and
// measurements belong to one reading and stay inside the chart itself.
export type ChartOptions = {
  axis?: Axis
  barKey?: string // A fixed phase, role, provider or model ID. Never retain a session position.
  mode?: Mode
  rotation?: { angle: number }
  persona?: Bar['persona']
}
const format = (n?: number, partial?: boolean) =>
  n == null ? t('不明', 'Unknown') : n.toLocaleString(locale()) + (partial ? t('（一部）', ' (partial)') : '')

function el(tag: string, cls = '', text = '') {
  const node = document.createElement(tag)
  if (cls) node.className = cls
  if (text) node.textContent = text
  return node
}
function values(b: Bar) {
  const pairs = [
    [t('実測', 'Measured'), format(b.measured, b.measuredPartial)],
    [t('推定', 'Estimated'), format(b.estimate, b.estimatePartial)],
  ]
  if (b.document != null) pairs.push([t('文書', 'Documents'), format(b.document)])
  if (b.requests != null) pairs.push([t('リクエスト', 'Requests'), format(b.requests)])
  if (b.retries != null) pairs.push([t('再試行', 'Retries'), format(b.retries)])
  if (b.attempts != null) pairs.push([t('試行', 'Attempts'), format(b.attempts)])
  if (b.success || b.attempts != null) pairs.push([t('成功 / サンプル', 'Successes / sample'), b.success ?? t('不明', 'Unknown')])
  if (b.omitted != null) pairs.push([t('除外', 'Excluded'), format(b.omitted)])
  if (b.partial && b.measured == null) pairs.push([t('集計範囲', 'Scope'), t('一部の記録', 'Partial records')])
  return pairs
}

const ns = 'http://www.w3.org/2000/svg'
function plot(
  bars: Bar[],
  index: number,
  solid: boolean,
  activate: (i: number) => void,
  rotation: { angle: number },
) {
  // Orthographic faces share a linear scale and baseline with the flat
  // view. Missing and tiny values never acquire a minimum bar height.
  const ticks = new Intl.NumberFormat(locale(), { notation: 'compact', maximumSignificantDigits: 3 })
  const svg = document.createElementNS(ns, 'svg')
  const left = 53,
    floor = 152,
    width = 260,
    height = 125
  svg.setAttribute('viewBox', '0 0 321 164')
  svg.setAttribute('aria-hidden', 'true')
  const pitch = width / bars.length
  let dragging = false
  if (solid) {
    svg.removeAttribute('aria-hidden')
    svg.setAttribute('tabindex', '0')
    svg.setAttribute('role', 'slider')
    svg.setAttribute('aria-label', t('使用量グラフを回転', 'Rotate usage chart'))
    svg.setAttribute('aria-valuemin', '-75')
    svg.setAttribute('aria-valuemax', '75')
    function rotate(angle: number) {
      rotation.angle = Math.min(1.3, Math.max(-1.3, angle))
      svg.setAttribute('aria-valuenow', String(Math.round((rotation.angle * 180) / Math.PI)))
      const next = plot(bars, index, true, activate, rotation)
      svg.replaceChildren(...Array.from(next.childNodes))
    }
    svg.setAttribute('aria-valuenow', String(Math.round((rotation.angle * 180) / Math.PI)))
    svg.addEventListener('keydown', (e) => {
      const change = { ArrowRight: 0.2, ArrowLeft: -0.2, ArrowUp: 0.2, ArrowDown: -0.2, Home: -3, End: 3 }[
        e.key
      ]
      if (change == null) return
      e.preventDefault()
      rotate(rotation.angle + change)
    })
    svg.style.touchAction = 'pan-y'
    let start: number | undefined,
      initial = 0
    svg.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return
      start = e.clientX
      initial = rotation.angle
      dragging = false
      svg.setPointerCapture(e.pointerId)
    })
    svg.addEventListener('pointermove', (e) => {
      if (start === undefined || !svg.hasPointerCapture(e.pointerId)) return
      if (!dragging && Math.abs(e.clientX - start) < 4) return
      dragging = true
      rotate(initial + (e.clientX - start) * 0.014)
    })
    svg.addEventListener('lostpointercapture', () => {
      start = undefined
    })
  }
  svg.addEventListener('click', (event) => {
    if (dragging) return
    const rect = svg.getBoundingClientRect()
    const picked = Math.floor((((event.clientX - rect.left) / rect.width) * 321 - left) / pitch)
    if (picked >= 0 && picked < bars.length) activate(picked)
  })
  function shape(name: string, attrs: Record<string, number | string>, parent: SVGElement = svg) {
    const item = document.createElementNS(ns, name)
    for (const [k, v] of Object.entries(attrs)) item.setAttribute(k, String(v))
    parent.append(item)
    return item
  }
  const defs = shape('defs', {})
  for (const scheme of ['meter', 'estimate']) {
    const grad = shape('linearGradient', { id: 'usage-' + scheme, x1: 0, y1: 0, x2: 0, y2: 1 }, defs)
    shape('stop', { offset: '0%', class: scheme + '-light' }, grad)
    shape('stop', { offset: '100%', class: scheme + '-dark' }, grad)
  }
  const max = Math.max(...bars.map((b) => Math.max(b.measured ?? 0, b.estimate ?? 0)), 1)
  const factor = Math.pow(10, Math.max(0, Math.floor(Math.log10(max)) - 1))
  const high = Math.ceil(max / (2 * factor)) * 2 * factor
  const dx = solid ? 10 * Math.sin(rotation.angle) : 0,
    dy = solid ? 8 * Math.cos(rotation.angle) : 0
  if (solid) shape('path', { class: 'backplane', d: `M${left} ${floor}l${dx} -${dy}h${width}l${-dx} ${dy}Z` })
  for (const pct of [0, 0.5, 1]) {
    const y = floor - pct * height
    shape('path', { class: pct ? 'grid' : 'base', d: `M${left} ${y}l${dx} -${dy}h${width}` })
    const label = shape('text', { x: left - 6, y: y + 4, 'text-anchor': 'end', class: 'tick' })
    label.textContent = ticks.format(high * pct)
  }
  for (const [i, b] of bars.entries()) {
    const center = left + (i + 0.5) * pitch
    if (i === index) {
      shape('rect', {
        class: 'choice',
        x: center - pitch * 0.45,
        y: 6,
        width: pitch * 0.9,
        height: floor - 5,
        rx: 5,
      })
      shape('path', { class: 'base active', d: `M${center - pitch * 0.43} ${floor}h${pitch * 0.86}` })
    }
    const both = b.measured != null && b.estimate != null
    for (const [basis, value] of [
      ['meter', b.measured],
      ['estimate', b.estimate],
    ] as const) {
      if (value == null) continue
      const w = Math.min(32, pitch * (both ? 0.24 : 0.47))
      const x = center - w / 2 - dx / 2 + (both ? (basis === 'meter' ? -1 : 1) * (w / 2 + 4) : 0)
      const h = (value * height) / high
      const y = floor - h
      if (value === 0) {
        shape('text', { x: x + w / 2, 'text-anchor': 'middle', y: floor - 9, class: 'tick' }).textContent =
          '0'
        continue
      }
      const rise = Math.min(dy, h * 0.5)
      const side = Math.sign(dx) * Math.min(Math.abs(dx), h * 0.6)
      if (solid) {
        shape('path', {
          class: basis + '-side',
          d: `M${side >= 0 ? x + w : x} ${y}l${side} -${rise}v${h}l${-side} ${rise}Z`,
        })
        shape('path', { class: basis + '-cap', d: `M${x} ${y}l${side} -${rise}h${w}l${-side} ${rise}Z` })
      }
      if (!both && ticks.format(value).length <= 5) {
        shape('text', { x: center, y: y - rise - 6, 'text-anchor': 'middle', class: 'reading' }).textContent =
          ticks.format(value)
      }
      shape('rect', { x, y, width: w, height: h, fill: 'url(#usage-' + basis + ')', rx: solid ? 0 : 2 })
    }
    if (b.measured == null && b.estimate == null) {
      shape('text', { x: center, 'text-anchor': 'middle', y: floor - 8, class: 'tick' }).textContent = '—'
    }
  }
  return svg
}

// Five bars share a narrow plot. Keep the full name in details and in the
// accessible label while giving the English axis short, readable captions.
function barCaption(axis: Axis, bar: Bar) {
  if (locale() !== 'en') return bar.title
  if (axis === 'session') return '#' + bar.key
  if (axis === 'phase') {
    const phases: Record<string, string> = {
      plan: 'Plan', execute: 'Build', test: 'Test', audit: 'Audit', advise: 'Advice',
    }
    return phases[bar.key] ?? bar.title
  }
  if (axis === 'role' && bar.persona) {
    if (bar.key === 'auditor') return 'Review'
    return { plan: 'Plan', execute: 'Build', check: 'Verify', advise: 'Advise' }[bar.persona]
  }
  return bar.title
}

function facts(b: Bar) {
  const box = el('div', 'bar-facts')
  box.append(el('b', '', b.title))
  for (const [name, v] of values(b)) {
    const pair = el('span')
    pair.append(el('span', '', name), el('b', '', v))
    box.append(pair)
  }
  return box
}

export function chart(
  root: HTMLElement,
  data: Performance,
  choose?: (key: NonNullable<Bar['persona']>) => void,
  options: ChartOptions = {},
) {
  const rotation = (options.rotation ??= { angle: Math.PI / 4 })
  // Sessions without a workflow link should still open on useful evidence.
  const preferred = (p: Performance): Axis =>
    p.split?.linked === 0 && p.split.total > 0
      ? p.provider.bars.length
        ? 'provider'
        : p.session.bars.length
          ? 'session'
          : 'phase'
      : 'phase'
  const available = (key: Axis) => (key !== 'provider' && key !== 'model') || data[key].bars.length > 0
  let axis: Axis = options.axis && available(options.axis) ? options.axis : preferred(data)
  let picked = options.axis === axis
  let unassigned = false
  let chosen: Bar['persona']
  let mode: Mode = options.mode ?? '3D'
  let selection = 0
  function selectLead() {
    selection = Math.max(
      0,
      data[axis].bars.findIndex((b) => b.key === data[axis].lead),
    )
  }
  selectLead()
  if (picked && axis !== 'session' && options.barKey) {
    const previous = data[axis].bars.findIndex((bar) => bar.key === options.barKey)
    if (previous >= 0) selection = previous
  }
  function draw(restore?: string) {
    const labels: Record<Axis, string> = {
      phase: t('段階', 'Phase'),
      role: t('役割', 'Role'),
      session: t('セッション', 'Session'),
      provider: t('提供元', 'Provider'),
      model: t('モデル', 'Model'),
    }
    const group = data[axis]
    const bars = unassigned ? [] : group.bars
    const person = bars[selection]?.persona
    if (restore?.startsWith('bar')) picked = true
    if (person && restore?.startsWith('bar')) {
      chosen = undefined
      choose?.(person)
    }
    options.axis = picked ? axis : undefined
    options.barKey = picked && axis !== 'session' ? bars[selection]?.key : undefined
    options.mode = mode
    options.persona = chosen ?? (choose && axis === 'role' ? person : undefined)
    const offset = Math.floor(selection / 5) * 5
    const slice = bars.slice(offset, offset + 5)
    const panel = el('div', 'chart')
    function button(id: string, text: string, pressed: boolean | undefined, act: () => void) {
      const node = document.createElement('button')
      node.type = 'button'
      node.textContent = text
      node.dataset.key = id
      if (pressed != null) node.setAttribute('aria-pressed', String(pressed))
      node.addEventListener('click', () => {
        act()
        draw(id)
      })
      return node
    }
    const axes = el('div', 'axes')
    axes.setAttribute('role', 'group')
    axes.setAttribute('aria-label', t('集計軸', 'Usage breakdown'))
    for (const key of Object.keys(labels) as Axis[]) {
      if (!available(key)) continue
      axes.append(
        button(key, labels[key], axis === key, () => {
          picked = true
          axis = key
          chosen = undefined
          unassigned = false
          selectLead()
        }),
      )
    }
    panel.append(axes)
    const legend = el('div', 'legend')
    const host = axis === 'provider' || axis === 'model'
    const scoped = axis === 'phase' && data.split
    legend.append(
      el(
        'span',
        'meter',
        scoped ? t('分類済み ', 'Assigned ') + scoped.linked.toLocaleString(locale())
          : t('実測 ', 'Measured ') + (data.measured ?? t('不明', 'Unknown')),
      ),
    )
    if (!host && data.estimated != null) legend.append(el('span', 'estimate', t('推定 ', 'Estimated ') + data.estimated))
    if (axis === 'model') legend.append(el('span', 'chart-hint', t('モデル系列別', 'By model family')))
    panel.append(legend)
    const controls = el('div', 'chart-tools')
    const modes = el('div', 'modes')
    modes.setAttribute('role', 'group')
    modes.setAttribute('aria-label', t('グラフの形式', 'Chart style'))
    for (const key of ['3D', '2D', 'data'] as const)
      modes.append(
        button(key, key === 'data' ? t('データ', 'Data') : key, mode === key, () => {
          mode = key
        }),
      )
    controls.append(el('span', '', mode === 'data' ? t('トークン · 詳細', 'Tokens · Details') : t('トークン · 線形目盛', 'Tokens · Linear scale')), modes)
    panel.append(controls)
    if (axis === 'session' && bars.length) panel.append(el('p', 'chart-hint', t('番号は現在のスナップショット内でのみ有効です。', 'Numbers apply only to this snapshot.')))
    if (!bars.length || !bars.some((b) => b.measured != null || b.estimate != null)) {
      const hasTotal = data.measured != null || data.estimated != null
      panel.append(
        el(
          'p',
          'chart-hint',
          unassigned
            ? t('この役割に割り当てられる使用量はありません。', 'No usage is attributed to this role.')
            : hasTotal
              ? t('使用量はありますが、' + labels[axis] + '別に分類できません。',
                  'Usage is recorded, but a breakdown by ' + labels[axis].toLowerCase() + ' is unavailable.')
              : t('この集計軸で計測できるトークンはありません。', 'No measurable tokens for this breakdown yet.'),
        ),
      )
    }
    if (mode === 'data') {
      const table = el('div', 'data-list')
      for (const [i, b] of bars.entries()) {
        if (!choose) {
          table.append(facts(b))
          continue
        }
        const item = button('bar' + i, '', selection === i, () => {
          selection = i
          mode = '3D'
        })
        item.className = 'select-row'
        item.append(facts(b))
        table.append(item)
      }
      panel.append(table)
    } else if (
      bars.length &&
      ((!choose && !data.split) || bars.some((b) => b.measured != null || b.estimate != null))
    ) {
      panel.append(
        plot(
          slice,
          selection - offset,
          mode === '3D',
          (i) => {
            selection = i + offset
            draw('bar' + selection)
          },
          rotation,
        ),
      )
      if (mode === '3D') panel.append(el('p', 'chart-hint', t('左右にドラッグしてグラフを回転', 'Drag sideways to rotate the chart')))
      const keys = el('div', 'bar-keys')
      keys.setAttribute('role', 'group')
      keys.setAttribute('aria-label', t(labels[axis] + 'を選択して正確な使用量を表示',
        'Choose a ' + labels[axis].toLowerCase() + ' for exact usage'))
      slice.forEach((b, i) => {
        const n = i + offset
        const key = button('bar' + n, barCaption(axis, b), n === selection, () => {
          selection = n
        })
        key.title = b.title
        key.setAttribute(
          'aria-label',
          b.title +
            t('、', ', ') +
            values(b)
              .map((v) => v.join(' '))
              .join(t('、', ', ')),
        )
        key.addEventListener('keydown', (e) => {
          const dest = { ArrowRight: n + 1, ArrowLeft: n - 1, Home: 0, End: bars.length - 1 }[e.key]
          if (dest == null) return
          e.preventDefault()
          selection = (dest + bars.length) % bars.length
          draw('bar' + selection)
        })
        keys.append(key)
      })
      panel.append(keys)
      if (bars.length > 5) {
        const pages = el('div', 'chart-tools')
        pages.append(
          button('previous', t('前のグループ', 'Previous group'), undefined, () => {
            selection = offset ? offset - 5 : Math.floor((bars.length - 1) / 5) * 5
          }),
          el('span', '', offset + 1 + '–' + (offset + slice.length) + ' / ' + bars.length),
          button('next', t('次のグループ', 'Next group'), undefined, () => {
            selection = offset + 5 >= bars.length ? 0 : offset + 5
          }),
        )
        panel.append(pages)
      }
      const active = facts(bars[selection])
      active.setAttribute('role', 'status')
      panel.append(active)
      const plotArea = panel.querySelector('svg')
      plotArea?.addEventListener('pointermove', (e) => {
        if (e.buttons) return
        const rect = plotArea.getBoundingClientRect()
        const i = Math.floor(((((e.clientX - rect.left) / rect.width) * 321 - 53) * slice.length) / 260)
        const bar = slice[i] ?? bars[selection]
        active.replaceChildren(...Array.from(facts(bar).childNodes))
      })
      plotArea?.addEventListener('pointerleave', () =>
        active.replaceChildren(...Array.from(facts(bars[selection]).childNodes)),
      )
    }
    if (
      group.unknown &&
      [group.unknown.measured, group.unknown.estimate, group.unknown.document, group.unknown.requests].some(
        (x) => x != null,
      )
    )
      panel.append(facts(group.unknown))
    if (axis === 'session' && data.hidden)
      panel.append(el('p', 'chart-hint', t('ほか' + data.hidden + '件のセッションを省略しています。', data.hidden + (data.hidden === 1 ? ' more session is hidden.' : ' more sessions are hidden.'))))
    root.replaceChildren(panel)
    if (restore) {
      const items = Array.from(panel.querySelectorAll('button'))
      const target = items.find((b) => b.dataset.key === restore) ?? items.find((b) => b.dataset.key === axis)
      target?.focus({ preventScroll: true })
    }
  }
  function update(next: Performance, persona?: Bar['persona']) {
    persona ??= chosen
    if (persona) {
      chosen = persona
      axis = 'role'
      picked = true
      data = next
      const hasData = (b: Bar) => b.persona === persona && (b.measured != null || b.estimate != null)
      selection = data.role.bars.findIndex(hasData)
      if (selection < 0 && data.phase.bars.some(hasData)) {
        axis = 'phase'
        selection = data.phase.bars.findIndex(hasData)
      }
      unassigned = selection < 0
      selection = Math.max(0, selection)
      draw()
      return
    }
    const active = document.activeElement
    const focus = active instanceof HTMLElement && root.contains(active) ? active.dataset.key : undefined
    const key = data[axis].bars[selection]?.key
    data = next
    if (!picked || !available(axis)) {
      axis = preferred(data)
      selectLead()
      draw(focus)
      return
    }
    selection = axis === 'session' ? 0 : data[axis].bars.findIndex((b) => b.key === key)
    if (selection < 0) selectLead()
    draw(focus)
  }
  if (options.persona) update(data, options.persona)
  else draw()
  return update
}
