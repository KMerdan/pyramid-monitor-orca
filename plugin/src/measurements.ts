import { glyph, hint, html, pathLabel, plural, row, section, time } from './markup.ts'
import type { ReportRun, Snapshot, TestCounts } from './plan-types.ts'

function tests(t: TestCounts) {
  return html`<div class="test-counts">
    <span>通过<b>${plural(t.passed)}</b></span>
    <span>失败<b class="${t.failed ? 'miss' : ''}">${plural(t.failed)}</b></span>
    <span>跳过<b>${plural(t.skipped)}</b></span>
  </div>`
}

function lineCoverage(c: NonNullable<ReportRun['coverage']>, id: string) {
  const changed = c.scope === 'changed'
  const rate = c.total ? Math.floor((10000 * c.covered) / c.total) / 100 : null
  return html`<div class="measured-lines">
    <div class="between">
      <b>${changed ? '变更行覆盖率' : '报告行覆盖率'}</b>
      <strong>${rate === null ? '无可统计行' : rate + '%'}</strong>
    </div>
    ${rate === null
      ? ''
      : html`<progress aria-label="已覆盖行" max="${c.total}" value="${c.covered}"></progress>`}
    <div class="between tiny">
      <span>LCOV · ${c.files} 个文件 ${changed ? '· 基准 ' + c.base : ''}</span
      ><span>${plural(c.covered)} / ${plural(c.total)} 行</span>
    </div>
    ${c.uncovered?.length
      ? html`<details class="missed-${id}">
          <summary>未覆盖行示例 · ${c.uncovered.length}${glyph('next')}</summary>
          ${c.uncovered.map((path) => pathLabel(path))}
        </details>`
      : ''}
  </div>`
}

// Test and coverage reports may come from different runs. Keep the time,
// scope and attempt attached to each, including earlier attempts in logs.
export function reports(view: Snapshot, task?: string) {
  const m = view.measurements
  const runs = m?.runs?.filter((r) => !task || task === r.task) ?? []
  const history = m?.history?.filter((h) => !task || task === h.task) ?? []
  if (task && !runs.length && !history.length) return ''
  const names = new Map(view.monitor.items.map((n) => [n.id, n.title]))
  const name = (id: string) => names.get(id) ?? id
  const show = (r: ReportRun) =>
    html`<article class="report-run">
      <div class="between tiny">
        <time datetime="${r.at}" title="${r.at}">${time(r.at, true)}</time><span>第 ${r.attempt} 次运行</span>
      </div>
      ${!task && r.task ? row('node:' + r.task, 'box', name(r.task)) : ''}
      ${r.coverage ? lineCoverage(r.coverage, r.id) : ''}
      ${r.tests
        ? html`<h3>${r.tests.format === 'junit' ? 'JUnit' : 'Vitest'} 测试结果</h3>
            ${tests(r.tests)}`
        : ''}
      <small>${r.task ? '任务报告' : '工作树报告'} · ${r.id}</small>
    </article>`
  const latestTests = runs.find((r) => r.tests)
  const latestCoverage = runs.find((r) => r.coverage)
  const current = runs.filter((r) => r === latestTests || r === latestCoverage)
  const prior = runs.filter((r) => !current.includes(r))
  const groups = new Map<string, typeof history>()
  for (const h of history) {
    if (!groups.has(h.task)) groups.set(h.task, [])
    groups.get(h.task)!.push(h)
  }
  const historyRows = Array.from(
    groups,
    ([id, rows]) =>
      html`<details class="test-log log-${id}">
        <summary>
          <span>${task ? '历史测试记录' : name(id)}</span><b>${rows.length} 轮</b>${glyph('next')}
        </summary>
        ${!task ? row('node:' + id, 'file', '查看任务与证据') : ''}
        <table aria-label="逐轮测试结果">
          <thead>
            <tr>
              <th>轮次</th>
              <th>通过</th>
              <th>失败</th>
              <th>跳过</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map(
              (h) =>
                html`<tr>
                  <th scope="row">${h.round}</th>
                  <td>${plural(h.passed)}</td>
                  <td class="${h.failed ? 'miss' : ''}">${plural(h.failed)}</td>
                  <td>${plural(h.skipped)}</td>
                </tr>`,
            )}
          </tbody>
        </table>
      </details>`,
  )
  const issue =
    m?.issue &&
    {
      invalid: '报告校验失败，已忽略该文件。',
      stale: '报告与当前计划、任务图或提交不匹配，已隐藏旧数据。',
      size: '报告超出快照大小限制，本次未展示。',
    }[m.issue]
  return html`${issue ? hint(issue, 'conflict') : ''}
  ${current.length
    ? section(
        '独立测量',
        html`${current.map(show)}
          <p class="tiny">按报告时间展示，不参与验收判定。未提交的改动可能与报告不同。</p>
          ${prior.length
            ? html`<details class="prior-runs">
                <summary>其他报告 · ${prior.length}${glyph('next')}</summary>
                ${prior.map(show)}
              </details>`
            : ''}`,
      )
    : ''}
  ${!task && !issue && !latestCoverage && !view.coverage
    ? hint('尚无行覆盖率数据。可导入项目或变更行的 LCOV 报告。')
    : ''}
  ${history.length
    ? section(
        task ? '测试日志' : '历史测试 · ' + groups.size + ' 个任务 · ' + history.length + ' 轮',
        html` <p class="tiny">按任务证据中的记录顺序展示。可能包含重跑和预期失败，各轮不累加。</p>
          <div class="log-groups">${historyRows}</div>`,
      )
    : ''}
  ${!task && m?.partial ? hint('部分测试日志未能读取或超出显示上限。') : ''}`
}
