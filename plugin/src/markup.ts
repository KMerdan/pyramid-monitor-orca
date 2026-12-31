import { locale } from './i18n.ts'
import { icon } from './art.ts'

// All dynamic values, including plan titles, paths and model-authored text,
// are inert text unless they are static markup produced by the view itself.
class Markup {
  readonly value: string
  constructor(value: string) {
    this.value = value
  }
}
export const svg = (content: string) => new Markup(content)
export const glyph = (name: string, style = '') => svg(icon(name, style))
function escape(value: unknown): string {
  if (value instanceof Markup) return value.value
  if (Array.isArray(value)) return value.map(escape).join('')
  if (value == null || value === false) return ''
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}
export function html(parts: TemplateStringsArray, ...values: unknown[]) {
  return new Markup(parts.reduce((text, part, i) => text + escape(values[i - 1]) + part))
}
export const hint = (message: string, type = 'info') =>
  html`<p class="hint ${type === 'conflict' ? 'caution' : ''}">${glyph(type)}<span>${message}</span></p>`
export const section = (title: string, contents: unknown) =>
  html`<section class="block">
    <h2>${title}</h2>
    ${contents}
  </section>`
export const row = (route: string, symbol: string, title: string, status = '', tone = '') =>
  html`<button class="row" data-nav="${route}">
    ${glyph(symbol, tone)}<span>${title}</span><small class="mini">${status}</small>${glyph('next')}
  </button>`
export const card = (symbol: string, label: string, copy: string) =>
  html`<div class="callout">
    <div class="tiny">${glyph(symbol)}${label}</div>
    <p>${copy}</p>
  </div>`
export const pathLabel = (path: string, common = false) =>
  html`<div class="path ${common ? 'common' : ''}">${glyph('file')}<code>${path}</code></div>`
export const facts = (values: [string, string | number][]) =>
  html`<div>${values.map(([k, v]) => html`<div class="kv"><span>${k}</span><b>${v}</b></div>`)}</div>`
export const plural = (n: number) => n.toLocaleString(locale())
export const time = (at: string | number, full = false) =>
  new Date(at).toLocaleString(locale(), {
    ...(full ? { month: 'short', day: 'numeric' } : {}),
    hourCycle: 'h23',
    hour: '2-digit',
    minute: '2-digit',
  })
