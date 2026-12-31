import { t } from './i18n.ts'
import { glyph, hint, html, pathLabel, plural, row, section, time } from './markup.ts'
import type { ReportRun, Snapshot, TestCounts } from './plan-types.ts'

function tests(counts: TestCounts) {
  return html`<div class="test-counts">
    <span>${t('成功', 'Passed')}<b>${plural(counts.passed)}</b></span>
    <span>${t('失敗', 'Failed')}<b class="${counts.failed ? 'miss' : ''}">${plural(counts.failed)}</b></span>
    <span>${t('スキップ', 'Skipped')}<b>${plural(counts.skipped)}</b></span>
  </div>`
}

function lineCoverage(c: NonNullable<ReportRun['coverage']>, id: string) {
  const changed = c.scope === 'changed'
  const rate = c.total ? Math.floor((10000 * c.covered) / c.total) / 100 : null
  return html`<div class="measured-lines">
    <div class="between">
      <b>${changed ? t('変更行カバレッジ', 'Changed-line coverage') : t('行カバレッジ', 'Line coverage')}</b>
      <strong>${rate === null ? t('対象行なし', 'No eligible lines') : rate + '%'}</strong>
    </div>
    ${rate === null
      ? ''
      : html`<progress aria-label="${t('実行済みの行', 'Covered lines')}" max="${c.total}" value="${c.covered}"></progress>`}
    <div class="between tiny">
      <span>LCOV · ${t(`${c.files}ファイル`, `${c.files} ${c.files === 1 ? 'file' : 'files'}`)}
        ${changed ? t('· 基準 ', '· Base ') + c.base : ''}</span
      ><span>${plural(c.covered)} / ${plural(c.total)}${t('行', c.total === 1 ? ' line' : ' lines')}</span>
    </div>
    ${c.uncovered?.length
      ? html`<details class="missed-${id}">
          <summary>${t('未実行行の例', 'Uncovered lines (sample)')} · ${c.uncovered.length}${glyph('next')}</summary>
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
        <time datetime="${r.at}" title="${r.at}">${time(r.at, true)}</time><span>${t(`${r.attempt}回目`, `Attempt ${r.attempt}`)}</span>
      </div>
      ${!task && r.task ? row('node:' + r.task, 'box', name(r.task)) : ''}
      ${r.coverage ? lineCoverage(r.coverage, r.id) : ''}
      ${r.tests
        ? html`<h3>${r.tests.format === 'junit' ? 'JUnit' : 'Vitest'} ${t('テスト結果', 'test results')}</h3>
            ${tests(r.tests)}`
        : ''}
      <small>${r.task ? t('タスクのレポート', 'Task report') : t('作業ツリーのレポート', 'Worktree report')} · ${r.id}</small>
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
          <span>${task ? t('テスト履歴', 'Test history') : name(id)}</span><b>${t(`${rows.length}回`, `${rows.length} ${rows.length === 1 ? 'round' : 'rounds'}`)}</b>${glyph('next')}
        </summary>
        ${!task ? row('node:' + id, 'file', t('タスクと証拠を見る', 'View task and evidence')) : ''}
        <table aria-label="${t('実行ごとのテスト結果', 'Test results by round')}">
          <thead>
            <tr>
              <th>${t('回', 'Round')}</th>
              <th>${t('成功', 'Passed')}</th>
              <th>${t('失敗', 'Failed')}</th>
              <th>${t('スキップ', 'Skipped')}</th>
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
      invalid: t('検証に失敗したレポートを除外しました。', 'The report failed validation and was excluded.'),
      stale: t('現在の計画、タスクグラフ、コミットのいずれかと一致しないため、レポートを非表示にしました。', 'The report is hidden because its plan, task graph or commit has changed.'),
      size: t('レポートがスナップショットのサイズ上限を超えたため、表示できません。', 'The report exceeds the snapshot size limit and cannot be displayed.'),
    }[m.issue]
  return html`${issue ? hint(issue, 'conflict') : ''}
  ${current.length
    ? section(
        t('個別の計測', 'Independent results'),
        html`${current.map(show)}
          <p class="tiny">${t('計測時点の結果です。受け入れ判定には使いません。未コミットの変更が反映されていない場合があります。', 'Results reflect the reported time and may exclude uncommitted changes. They do not count toward acceptance.')}</p>
          ${prior.length
            ? html`<details class="prior-runs">
                <summary>${t('その他のレポート', 'Other reports')} · ${prior.length}${glyph('next')}</summary>
                ${prior.map(show)}
              </details>`
            : ''}`,
      )
    : ''}
  ${!task && !issue && !latestCoverage && !view.coverage
    ? hint(t('行カバレッジのデータはありません。プロジェクト全体または変更行の LCOV レポートを取り込めます。', 'No line coverage yet. Import an LCOV report for the project or changed lines.'))
    : ''}
  ${history.length
    ? section(
        task ? t('テストログ', 'Test log') : t(
          `テスト履歴 · ${groups.size}タスク · ${history.length}回`,
          `Test history · ${groups.size} ${groups.size === 1 ? 'task' : 'tasks'} · ${history.length} ${history.length === 1 ? 'round' : 'rounds'}`,
        ),
        html` <p class="tiny">${t('タスクの証拠に記録された順に表示します。再実行や想定内の失敗を含むため、各回の結果は合算しません。', 'Shown in the order recorded in the task evidence. Rounds can include retries and expected failures, so counts stay separate.')}</p>
          <div class="log-groups">${historyRows}</div>`,
      )
    : ''}
  ${!task && m?.partial ? hint(t('一部のテストログは、読み取りエラーまたは表示上限のため省略しました。', 'Some logs could not be read or exceeded the display limit.')) : ''}`
}
