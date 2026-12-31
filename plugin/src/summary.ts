import { t } from './i18n.ts'
import { coverageLabel, coveragePercent } from './coverage.ts'
import { duration, qualitySignal } from './indicators.ts'
import { glyph, html } from './markup.ts'
import type { Snapshot } from './plan-types.ts'

function ring(percent: number | null) {
  return html`<svg class="reading-ring" viewBox="0 0 36 36" aria-hidden="true">
    <circle cx="18" cy="18" r="14" />
    ${percent !== null
      ? html`<circle
          cx="18"
          cy="18"
          r="14"
          pathLength="100"
          stroke-dasharray="${percent} 100"
          transform="rotate(-90 18 18)"
        />`
      : ''}
  </svg>`
}

function assurance(view: Snapshot, qualityHighlighted: boolean) {
  const c = view.coverage
  const observed = view.measurements?.runs?.find((r) => r.coverage)
  const lines = observed?.coverage
  if (!c && lines && lines.total) {
    const percent = Math.floor((1000 * lines.covered) / lines.total) / 10
    return html`<button class="reading assurance" data-tone="neutral" data-nav="quality">
      <span class="reading-title"
        >${glyph('gate')}${lines.scope === 'changed' ? t('変更行カバレッジ', 'Changed-line coverage') : t('行カバレッジ', 'Line coverage')}${glyph('next')}</span
      >
      <span class="reading-core"
        ><b>${percent}<small>%</small></b
        >${ring(percent)}</span
      >
      <span class="reading-note"
        >${observed?.task ? t('タスクのレポート', 'Task report') : t('個別の計測', 'Independent results')} · ${lines.covered} / ${lines.total}${t('行', ' lines')}</span
      >
    </button>`
  }
  const signal = qualitySignal(view, qualityHighlighted)
  const percent = c ? coveragePercent(c) : null
  const measured = c && percent !== null
  const label = c ? t('コードカバレッジ', 'Code coverage') : signal.label
  const value = c ? (measured ? percent : coverageLabel(c)) : signal.value
  const unit = measured ? '%' : c ? '' : signal.denominator ? ' / ' + signal.denominator : signal.unit
  const note = c ? (measured ? coverageLabel(c) + ' · ' : '') + t('基準 ', 'Target ') + c.minimum + '%' : signal.note
  const tone = c
    ? c.status === 'failed'
      ? 'risk'
      : c.status === 'stale'
        ? 'attention'
        : 'neutral'
    : signal.tone
  const ratio = signal.denominator ? (100 * Number(signal.value)) / signal.denominator : null
  return html`<button
    class="reading assurance"
    data-tone="${tone}"
    data-nav="${c ? 'quality' : signal.route}"
  >
    <span class="reading-title">${glyph('gate')}${label}${glyph('next')}</span>
    <span class="reading-core"
      ><b>${value}<small>${unit}</small></b
      >${c
        ? measured
          ? ring(percent)
          : ''
        : ratio !== null
          ? ring(ratio)
          : tone === 'neutral'
            ? ''
            : glyph('conflict')}</span
    >
    <span class="reading-note">${note}</span>
  </button>`
}

function resources(view: Snapshot) {
  const timing = view.monitor.workTime
  const isTime = !view.usage && timing.medianMs !== null
  const label = isTime ? t('所要時間の中央値', 'Median time') : t('トークン使用量', 'Token usage')
  const value = view.usage ?? (isTime ? duration(timing.medianMs!) : t('役割別', 'By role'))
  const note = isTime ? t(`着手から提出まで ${timing.count}件`, `Claim to submission · ${timing.count}`) : view.usage ? t('使用量の内訳', 'View breakdown') : t('使用量の記録なし', 'No usage recorded')
  return html`<button class="reading resources" data-nav="performance">
    <span class="reading-title">${glyph(isTime ? 'clock' : 'bars')}${label}${glyph('next')}</span>
    <span class="reading-core"><b>${value}</b></span>
    <span class="reading-note">${note}</span>
  </button>`
}

export function readings(view: Snapshot, qualityHighlighted: boolean) {
  return html`<div class="readings" role="group" aria-label="${t('品質と効率', 'Quality and performance')}">
    ${assurance(view, qualityHighlighted)}${resources(view)}
  </div>`
}
