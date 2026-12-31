import { projectEvents, timeline } from './activity.ts'
import { duration, issues } from './indicators.ts'
import { reports } from './measurements.ts'
import { coverage } from './coverage.ts'
import type { Snapshot, Persona } from './plan-types.ts'
import { portrait } from './art.ts'
import { html, svg, glyph, row, section, facts, hint } from './markup.ts'
import type { Quality } from './view.ts'
import { nodeRow } from './workflow.ts'

const personas = [
  ['plan', '规划', '需求追踪', '需求同时关联了可执行任务和验收关卡。'],
  ['execute', '执行', '首次审计通过', '统计实现、集成和风险控制任务，暂缓不计。'],
  ['check', '检查', '已判定的审计', '按通过或失败次数统计，审计总次数含暂缓。'],
  ['advise', '建议', '顾问调用', '只统计已记录的顾问调用，无法确认采纳情况。'],
  ['independent', '独立核查', '验收定义完整', '核对验收条件和证据要求，不调用模型。'],
] as const

function heading(view: Snapshot, title: string) {
  return html`<div class="between report-head">
    <h1>${title}</h1>
    <button class="tiny" data-nav="project">
      <span class="project-name">${view.project}</span>${glyph('next')}
    </button>
  </div>`
}

function metric(view: Snapshot, selection: string) {
  const { qa, progress } = view.monitor
  const ratios: Record<Persona | 'independent', [number, number | null]> = {
    plan: [qa.traced, qa.requirements],
    execute: [qa.firstPass, qa.judged],
    check: [qa.passes + qa.failures, qa.passes + qa.failures + qa.pending],
    advise: [view.attempts ?? 0, null],
    independent: [progress.executable - qa.coverageGaps.length, progress.executable],
  }
  const i = personas.findIndex(([key]) => key === selection)
  const [key, name, title, description] = personas[i]
  const [count, total] = ratios[key]
  const measured = !!total || (key === 'advise' && view.attempts != null)
  const unknown = ['未声明', '尚无判定', '暂无审计', '暂无记录', '暂无任务'][i]
  const destination =
    key === 'independent'
      ? 'quality:gaps'
      : key === 'plan' && qa.traced < qa.requirements
        ? 'quality:trace'
        : 'quality'
  return html`<div class="insight role-metric role-${i}">
    <div class="between">
      <b>${title}</b>
      ${measured
        ? html`<span class="number">${count}${total ? html`<small> / ${total}</small>` : ''}</span>`
        : html`<span class="tiny">${unknown}</span>`}
    </div>
    ${total ? html`<div class="track"><i style="width:${(100 * count) / total}%"></i></div>` : ''}
    <p class="tiny">${description}</p>
    ${key !== 'independent'
      ? html`<button class="tiny" data-role-volume="${key}">查看${name}用量${glyph('next')}</button>`
      : ''}
    <div class="between role-links">
      <button data-nav="${destination}">
        ${key === 'independent' ? '查看定义缺口' : '查看质量'}${glyph('next')}
      </button>
      <button data-related="${key}">${key === 'plan' ? '计划动态' : '关联任务与动态'}${glyph('next')}</button>
    </div>
  </div>`
}

export function performance(view: Snapshot, key: Persona | 'independent') {
  const { roles, qa, items, workTime } = view.monitor
  const activity = view.events.slice().reverse()
  const independent = key === 'independent'
  const ids = independent ? qa.coverageGaps : roles[key as Persona].tasks
  const tasks = items.filter((n) => ids.includes(n.id))
  const related = activity.filter(
    (event) =>
      (key === 'plan' && (event.type.startsWith('plan.') || event.type === 'task.expanded')) ||
      (event.node && ids.includes(event.node)),
  )
  const name = personas.find(([k]) => k === key)![1]
  const crew = html`<div class="between role-head">
      <h1>角色表现</h1>
      <span class="tiny project-name">${view.project}</span>
    </div>
    <div class="crew" role="group" aria-label="角色">
      ${personas.map(
        ([k, label], i) =>
          html`<button aria-pressed="${String(key === k)}" data-persona="${k}">
            ${svg(portrait(i))}${label}
          </button>`,
      )}
    </div>
    ${metric(view, key)}`
  return html`${workTime.medianMs !== null
      ? html`<details class="timing">
          <summary>
            <span>${glyph('clock')}提交用时中位数</span><b>${duration(workTime.medianMs)}</b>${glyph('next')}
          </summary>
          <p class="copy">
            按 ${workTime.count} 次完整的领取到提交记录计算，排除暂停和跨计划修订的尝试。包含等待时间。
          </p>
        </details>`
      : ''}
    <section class="crew-panel">${crew}</section>
    <section class="block usage" tabindex="-1">
      <div class="between">
        <h2>Token 用量</h2>
        <button class="tiny" data-return="${key}">${glyph('back')}返回角色</button>
      </div>
      <div id="role-chart"></div>
      ${hint(view.usageNote)}
    </section>

    <section class="block related" tabindex="-1">
      <div class="between">
        <h2>${name} · ${independent ? '定义缺口' : key === 'plan' ? '计划动态' : '关联任务与动态'}</h2>
        <button class="tiny" data-return="${key}">${glyph('back')}返回角色</button>
      </div>
      ${tasks.length
        ? html`<div class="rows">${tasks.map(nodeRow)}</div>`
        : independent
          ? hint('未发现缺少验收条件或证据要求的任务。')
          : key !== 'plan'
            ? hint('暂无可核对的关联任务。')
            : ''}
      ${related.length || tasks.length || key === 'plan' ? timeline(view, related) : ''}
    </section>
    ${projectEvents(view)} ${view.omitted ? hint('更早的 ' + view.omitted + ' 条动态未展开。') : ''}`
}

export function quality(view: Snapshot, filter: string, verdict?: Quality) {
  const { qa, items, progress: p } = view.monitor
  const { failed, pending, gaps } = issues(view.monitor)
  const missing = qa.requirements - qa.traced
  const tabs = [
    { key: 'failed', name: '未通过', items: failed },
    { key: 'pending', name: '待验证', items: pending },
    { key: 'gaps', name: '缺少定义', items: gaps },
  ]
  const selected = tabs.find((t) => t.key === filter) ?? tabs.find((t) => t.items.length) ?? tabs[0]
  const total = qa.passes + qa.failures + qa.pending
  const tests = verdict?.tests.filter(([, value]) => !value.startsWith('未知')) ?? []
  const stages =
    verdict?.steps.filter(([name, value]) => name !== '已实现' && !['未知', '未确认'].includes(value)) ?? []
  return html`${heading(view, '质量与验收')} ${view.coverage ? coverage(view.coverage) : ''}
    ${view.coverageNote ? hint(view.coverageNote) : ''}
    ${tests.length ? section('验收测试结果', facts(tests)) : ''} ${reports(view)}
    ${!tests.length && !view.measurements?.runs?.some((r) => r.tests) && !view.measurements?.issue
      ? hint('尚无本次测试报告。可导入 JUnit XML 或 Vitest JSON。')
      : ''}
    ${stages.length ? section('验收状态', facts(stages)) : ''}
    <button class="insight quality" data-nav="gates">
      ${glyph('gate')}<b>验收关卡</b
      ><span class="number">${p.gates ? html`${p.passed_gates}<small> / ${p.gates}</small>` : '未设置'}</span
      >${glyph('next')}
    </button>
    ${missing
      ? html`<details class="trace-report" ${filter === 'trace' ? 'open' : ''}>
          <summary>
            ${glyph('target')}需求追踪 <b>${qa.traced} / ${qa.requirements}</b>${glyph('next')}
          </summary>
          <p>
            ${missing}
            项需求未同时关联任务和关卡${missing > qa.missingLinks.length
              ? '，仅列前 ' + qa.missingLinks.length + ' 项'
              : ''}。
          </p>
          ${qa.missingLinks.map(
            (link) =>
              html`<div class="missing-link">
                <code>${link.id}</code
                ><span>缺少${[!link.work && '任务', !link.gate && '关卡'].filter(Boolean).join('及')}</span>
              </div>`,
          )}
        </details>`
      : ''}
    ${failed.length || pending.length || gaps.length || ['failed', 'pending', 'gaps'].includes(filter)
      ? html`
          <div class="quality-queue">
            <div class="filters issue-picker" role="group" aria-label="筛选质量问题">
              ${tabs.map(
                (t) =>
                  html`<button data-filter="${t.key}" aria-pressed="${String(selected.key === t.key)}">
                    <b>${t.items.length}</b>${t.name}
                  </button>`,
              )}
            </div>
            ${selected.key === 'gaps' && gaps.length ? hint('缺少验收条件或证据要求的可执行任务。') : ''}
            <div class="rows">
              ${selected.items.length
                ? selected.items.map(
                    (n) => html`
                      ${nodeRow(n)}
                      ${selected.key === 'gaps'
                        ? html`<p class="tiny gap-note">
                            缺少${[!n.criteria && '验收条件', !n.evidence && '证据要求']
                              .filter(Boolean)
                              .join('、')}
                          </p>`
                        : ''}
                    `,
                  )
                : html`<p class="empty-filter">${glyph('check')}当前没有这类项目。</p>`}
            </div>
          </div>
        `
      : ''}
    ${section(
      '审计历史',
      total
        ? html`<div class="auditbar" aria-hidden="true">
              ${[qa.passes, qa.failures, qa.pending].map((n, i) =>
                n ? html`<i class="s${i}" style="flex:${n}"></i>` : '',
              )}
            </div>
            <div class="legend">
              ${['通过', '失败', '暂缓'].map(
                (title, i) =>
                  html`<span><i class="s${i}"></i>${title} ${[qa.passes, qa.failures, qa.pending][i]}</span>`,
              )}
            </div>
            <p class="mini">按判定次数统计。同一任务可多次审计。</p>`
        : hint('这个计划还没有审计记录。'),
    )}
    ${section(
      '独立核查',
      facts([
        ['可追溯需求', qa.requirements ? qa.traced + ' / ' + qa.requirements : '未声明'],
        ['已有验收条件', items.filter((t) => t.executable && t.criteria).length + ' / ' + p.executable],
        ['已有证据要求', items.filter((t) => t.executable && t.evidence).length + ' / ' + p.executable],
        ['首次审计通过的实施任务', qa.judged ? qa.firstPass + ' / ' + qa.judged : '尚无判定'],
        ['重新打开次数', qa.reopens],
      ]),
    )}
    ${hint(view.evidenceNote)} ${row('implemented', 'layers', '查看任务验收要求')}
    ${view.monitor.audits.length
      ? html`<details class="project-events">
          <summary>最近审计与重开 ${glyph('next')}</summary>
          ${timeline(view, view.monitor.audits)}
        </details>`
      : ''}`
}
