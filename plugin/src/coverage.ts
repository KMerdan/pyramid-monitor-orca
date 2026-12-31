import { t } from './i18n.ts'
import { glyph, html, pathLabel, plural } from './markup.ts'
import type { Coverage } from './plan-types.ts'

function message(reason: string) {
  const messages: Record<string, string> = {
    not_run: t('現在の作業ツリーで計画に必要なテストを実行してください。', 'Run the required tests in the current worktree.'),
    source_changed: t('コードが変更されました。テストを再実行してください。', 'The code changed. Run the tests again.'),
    invalid_report: t('レポートが無効です。カバレッジツールの出力を確認してください。', 'Invalid report. Check the coverage tool output.'),
    missing_report: t('カバレッジレポートが見つかりません。再生成してください。', 'Coverage report missing. Generate a new one.'),
    no_tests: t('テスト記録がありません。対象範囲を確認してください。', 'No test records. Check the test scope.'),
    tests_failed: t('失敗したテストを修正して再実行してください。', 'Fix the failing tests and run them again.'),
    runner_failed: t('テストコマンドが失敗しました。実行ログを確認してください。', 'The test command failed. Check the run log.'),
    below_minimum: t('未カバーのコードにテストを追加してください。', 'Add tests for uncovered code.'),
    no_changes: t('対象範囲に変更はありません。', 'No changes in scope.'),
    no_executable_lines: t('対象範囲に実行可能な行はありません。', 'No executable lines in scope.'),
    unavailable: t('レポートを確認できません。ローカルの実行環境を確認してください。', 'Cannot verify the report. Check the local runtime.'),
  }
  return messages[reason]
}

export function coverageLabel(c: Coverage) {
  if (c.status === 'stale') return t('期限切れ', 'Stale report')
  if (c.tests === 'failed') return t('テスト失敗', 'Tests failed')
  if (c.status === 'not_applicable') return t('対象外', 'Not applicable')
  if (c.status === 'pending') return t('計測待ち', 'Pending')
  if (c.status === 'passed') return t('基準達成', 'Threshold met')
  if (c.reason === 'below_minimum') return t('基準未達', 'Below threshold')
  return t('不合格', 'Failed')
}

export function blocker(c?: Coverage) {
  if (!c || c.status === 'passed' || c.status === 'not_applicable') return ''
  return c.status === 'failed' && c.reason === 'below_minimum' && c.tests !== 'failed'
    ? t('カバレッジが基準の' + c.minimum + '%未満', 'Coverage below ' + c.minimum + '%')
    : t('カバレッジ', 'Coverage') + ' · ' + coverageLabel(c)
}

export function coveragePercent({ status, total, covered }: Coverage) {
  return status !== 'stale' && total !== null && total > 0 && covered !== null
    ? Math.floor((covered * 10000) / total) / 100
    : null
}

export function coverage(c?: Coverage) {
  if (!c)
    return html`<div class="between no-coverage">
      <span>${t('コードカバレッジ', 'Code coverage')}</span><span class="tiny">${t('計画に設定なし', 'Not configured')}</span>
    </div>`
  const { total, covered, minimum, status } = c
  const percent = coveragePercent(c)
  const measured = percent !== null && total !== null && covered !== null
  // Never round a near miss up to the threshold. The runtime owns the verdict.
  const missing = measured ? Math.ceil((minimum * total) / 100) - covered : null
  const tests = status === 'stale' ? 'unknown' : c.tests
  const note = message(c.reason)
  const result =
    tests !== 'unknown' && c.testsTotal && c.testsPassed != null
      ? c.testsPassed + '/' + c.testsTotal + t(' 成功', ' passed')
      : { passed: t('成功', 'Passed'), failed: t('失敗', 'Failed'), unknown: t('不明', 'Unknown') }[tests]
  return html`<section class="insight coverage" data-status="${status}">
    <div class="between">
      <h2>${t('コードカバレッジ', 'Code coverage')}</h2>
      <b>${coverageLabel(c)}</b>
    </div>
    <div class="between">
      <span class="number">${percent === null ? '—' : percent + '%'}</span>
      <span class="tiny">${c.scope === 'changed' ? t('変更行', 'Changed lines') : t('プロジェクト全体', 'Entire project')} · ${t('基準', 'Target')} ${minimum}%</span>
    </div>
    ${measured
      ? html`<div class="track" aria-hidden="true">
            <i style="width:${percent}%"></i><em style="left:${minimum}%"></em>
          </div>
          <div class="between">
            <span>${t('カバー済み', 'Covered')} ${plural(covered)} / ${plural(total)} ${t('行', total === 1 ? 'line' : 'lines')}</span>
            ${missing && missing > 0 ? html`<b>${t('あと' + plural(missing) + '行', plural(missing) + (missing === 1 ? ' line short' : ' lines short'))}</b>` : ''}
          </div>`
      : total === 0 && status !== 'stale'
        ? html`<span>${t('対象行なし', 'No applicable lines')}</span>`
        : ''}
    ${tests === 'unknown'
      ? ''
      : html`<div class="between">
          <span>${t('必須テスト', 'Required tests')}</span>
          <span>${result}</span>
        </div>`}
    ${note ? html`<p class="tiny">${note}</p>` : ''}
    ${measured && c.uncovered.length
      ? html`<details class="uncovered">
          <summary>
            ${total - covered > c.uncovered.length ? t('未カバー行の例を表示', 'Show sample uncovered lines') : t('未カバー行を表示', 'Show uncovered lines')} ${glyph('next')}
          </summary>
          ${c.uncovered.map((item) => pathLabel(item))}
        </details>`
      : ''}
  </section>`
}
