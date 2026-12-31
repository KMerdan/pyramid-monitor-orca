import { glyph, html, pathLabel, plural } from './markup.ts'
import type { Coverage } from './plan-types.ts'

const messages: Record<string, string> = {
  not_run: '请在当前工作树运行计划要求的测试。',
  source_changed: '代码已变化，请重新运行测试。',
  invalid_report: '报告无效，请检查覆盖率工具的输出。',
  missing_report: '未找到覆盖率报告，请重新生成。',
  no_tests: '没有测试记录，请检查测试范围。',
  tests_failed: '请修复失败的测试后重试。',
  runner_failed: '测试命令执行失败，请检查运行日志。',
  below_minimum: '请为未覆盖的代码补充测试。',
  no_changes: '范围内没有变更。',
  no_executable_lines: '范围内没有可执行行。',
  unavailable: '无法核对报告，请检查本地运行时。',
}

export function coverageLabel(c: Coverage) {
  if (c.status === 'stale') return '报告已过期'
  if (c.tests === 'failed') return '测试失败'
  if (c.status === 'not_applicable') return '不适用'
  if (c.status === 'pending') return '待检测'
  if (c.status === 'passed') return '已达标'
  if (c.reason === 'below_minimum') return '未达标'
  return '未通过'
}

export function blocker(c?: Coverage) {
  if (!c || c.status === 'passed' || c.status === 'not_applicable') return ''
  return c.status === 'failed' && c.reason === 'below_minimum' && c.tests !== 'failed'
    ? '覆盖率未达 ' + c.minimum + '%'
    : '覆盖率 · ' + coverageLabel(c)
}

export function coveragePercent({ status, total, covered }: Coverage) {
  return status !== 'stale' && total !== null && total > 0 && covered !== null
    ? Math.floor((covered * 10000) / total) / 100
    : null
}

export function coverage(c?: Coverage) {
  if (!c)
    return html`<div class="between no-coverage">
      <span>代码覆盖率</span><span class="tiny">本计划未配置</span>
    </div>`
  const { total, covered, minimum, status } = c
  const percent = coveragePercent(c)
  const measured = percent !== null && total !== null && covered !== null
  // Never round a near miss up to the threshold. The runtime owns the verdict.
  const missing = measured ? Math.ceil((minimum * total) / 100) - covered : null
  const tests = status === 'stale' ? 'unknown' : c.tests
  const result =
    tests !== 'unknown' && c.testsTotal && c.testsPassed != null
      ? c.testsPassed + '/' + c.testsTotal + ' 通过'
      : { passed: '通过', failed: '失败', unknown: '结果未知' }[tests]
  return html`<section class="insight coverage" data-status="${status}">
    <div class="between">
      <h2>代码覆盖率</h2>
      <b>${coverageLabel(c)}</b>
    </div>
    <div class="between">
      <span class="number">${percent === null ? '—' : percent + '%'}</span>
      <span class="tiny">${c.scope === 'changed' ? '变更行' : '全项目'} · 门槛 ${minimum}%</span>
    </div>
    ${measured
      ? html`<div class="track" aria-hidden="true">
            <i style="width:${percent}%"></i><em style="left:${minimum}%"></em>
          </div>
          <div class="between">
            <span>已覆盖 ${plural(covered)} / ${plural(total)} 行</span>
            ${missing && missing > 0 ? html`<b>还差 ${plural(missing)} 行</b>` : ''}
          </div>`
      : total === 0 && status !== 'stale'
        ? html`<span>适用行数 0</span>`
        : ''}
    ${tests === 'unknown'
      ? ''
      : html`<div class="between">
          <span>必需测试</span>
          <span>${result}</span>
        </div>`}
    ${messages[c.reason] ? html`<p class="tiny">${messages[c.reason]}</p>` : ''}
    ${measured && c.uncovered.length
      ? html`<details class="uncovered">
          <summary>
            ${total - covered > c.uncovered.length ? '查看未覆盖行示例' : '查看未覆盖行'} ${glyph('next')}
          </summary>
          ${c.uncovered.map((item) => pathLabel(item))}
        </details>`
      : ''}
  </section>`
}
