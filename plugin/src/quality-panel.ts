import { t } from './i18n.ts'
import type { Quality } from './view.ts'

function tag(name: string, text = '', cls = '') {
  const el = document.createElement(name)
  el.textContent = text
  if (cls) el.className = cls
  return el
}

// The marker is an agreed target. Color comes from a supplied verdict,
// independently of the numerical comparison.
function dial(q: Quality) {
  const root = tag('div', '', 'dial')
  const ns = 'http://www.w3.org/2000/svg'
  const plot = document.createElementNS(ns,'svg')
  plot.setAttribute('viewBox','0 0 100 100')
  plot.setAttribute('aria-hidden','true')
  const circle = (name: string) => {
    const shape = document.createElementNS(ns,'circle')
    shape.setAttribute('class',name)
    shape.setAttribute('cx','50')
    shape.setAttribute('cy','50')
    shape.setAttribute('r','41')
    shape.setAttribute('fill','none')
    shape.setAttribute('stroke-width','8')
    plot.append(shape)
    return shape
  }
  circle('rail')
  if (q.bp != null) {
    const bar = circle('arc')
    bar.setAttribute('pathLength','10000')
    bar.setAttribute('stroke-dasharray',q.bp + ' 10000')
    bar.setAttribute('transform','rotate(-90 50 50)')
  }
  if (q.target != null && !['disabled','not_applicable'].includes(q.gate)) {
    const marker = document.createElementNS(ns,'path')
    marker.setAttribute('d','M50 1V17')
    marker.setAttribute('stroke-width','2.2')
    marker.setAttribute('transform','rotate(' + (q.target * .036) + ' 50 50)')
    plot.append(marker)
  }
  root.append(plot,tag('b', q.percent))
  return root
}

export function showQuality(q: Quality, root: HTMLElement) {
  const field = tag('div','','measurement')
  field.dataset.gate = q.gate
  field.setAttribute('role','group')
  field.setAttribute('aria-label',t('行カバレッジ', 'Line coverage'))
  field.append(dial(q))
  const values = tag('div')
  for (const [key,value] of [[t('カバー済みの行', 'Covered lines'),q.lines],[t('基準値', 'Threshold'),q.threshold]]) {
    const row = tag('div')
    row.append(tag('span',key),tag('b',value))
    values.append(row)
  }
  field.append(values)
  root.append(field)
  for (const [key, name, entries] of [
    ['tests', t('テスト結果', 'Test results'), q.tests],
    ['checks', t('検収状況', 'Acceptance status'), q.steps],
  ] as const) {
    const group = tag('div', '', key)
    group.setAttribute('role','group')
    group.setAttribute('aria-label',name)
    for (const [key,value] of entries) {
      const cell = tag('div')
      cell.append(tag('span',key),tag('b',value))
      group.append(cell)
    }
    const section = tag('div','','quality-group')
    section.append(tag('h2',name),group)
    root.append(section)
  }
}
