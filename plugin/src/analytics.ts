import { t } from './i18n.ts'
import { projectEvents, timeline } from './activity.ts'
import { duration, issues } from './indicators.ts'
import { reports } from './measurements.ts'
import { coverage } from './coverage.ts'
import type { Snapshot, Persona } from './plan-types.ts'
import { portrait } from './art.ts'
import { html, svg, glyph, row, section, facts, hint } from './markup.ts'
import type { Quality } from './view.ts'
import { nodeRow } from './workflow.ts'

function rolesForDisplay() {
  return [
    ['plan', t('計画', 'Planner'), t('要件の追跡', 'Requirement traceability'),
      t('実行可能なタスクと受け入れゲートの両方に関連付けた要件を数えます。',
        'Counts requirements linked to both an executable task and an acceptance gate.')],
    ['execute', t('実装', 'Implementer'), t('初回監査に合格', 'Passed on first audit'),
      t('実装、統合、リスク対策のタスクが対象です。保留中の判定は除きます。',
        'Covers implementation, integration and risk mitigation. Deferred audits are excluded.')],
    ['check', t('検証', 'Verifier'), t('判定済みの監査', 'Audits with a verdict'),
      t('合格または不合格の監査を数えます。総数には保留中の監査も含みます。',
        'Counts audits that passed or failed. The total includes deferred audits.')],
    ['advise', t('助言', 'Advisor'), t('助言の依頼', 'Advisor calls'),
      t('記録された依頼のみを数えます。助言を採用したかどうかは不明です。',
        'Counts recorded calls. The records do not show whether the advice was used.')],
    ['independent', t('独立検証', 'Independent review'), t('受け入れ要件の充足', 'Defined acceptance criteria'),
      t('受け入れ条件と必要な証拠が定義されているかを確認します。モデルは呼び出しません。',
        'Checks for defined acceptance criteria and evidence requirements without calling a model.')],
  ] as const
}

function heading(view: Snapshot, title: string) {
  return html`<div class="between report-head">
    <h1>${title}</h1>
    <button class="tiny" data-nav="project">
      <span class="project-name">${view.project}</span>${glyph('next')}
    </button>
  </div>`
}

function metric(view: Snapshot, selection: string, personas: ReturnType<typeof rolesForDisplay>) {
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
  const unknown = [
    t('未定義', 'Not set'), t('未判定', 'No verdict'), t('監査なし', 'No audits'),
    t('記録なし', 'No records'), t('タスクなし', 'No tasks'),
  ][i]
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
      ? html`<button class="tiny" data-role-volume="${key}">${t(`${name}の使用量を見る`, `View usage for ${name}`)}${glyph('next')}</button>`
      : ''}
    <div class="between role-links">
      <button data-nav="${destination}">
        ${key === 'independent' ? t('不足項目を見る', 'View missing details') : t('品質を見る', 'View quality')}${glyph('next')}
      </button>
      <button data-related="${key}">${key === 'plan' ? t('計画の履歴', 'Plan activity') : t('関連タスクと履歴', 'Tasks and activity')}${glyph('next')}</button>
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
  const personas = rolesForDisplay()
  const name = personas.find(([k]) => k === key)![1]
  const short = { plan: 'Plan', execute: 'Build', check: 'Verify', advise: 'Advise', independent: 'Review' }
  const crew = html`<div class="between role-head">
      <h1>${t('ロール別の実績', 'Role performance')}</h1>
      <span class="tiny project-name">${view.project}</span>
    </div>
    <div class="crew" role="group" aria-label="${t('ロール', 'Roles')}">
      ${personas.map(
        ([k, label], i) =>
          html`<button aria-pressed="${String(key === k)}" data-persona="${k}" title="${label}"
            aria-label="${t(label, short[k] + ' · ' + label)}">
            ${svg(portrait(i))}${t(label, short[k])}
          </button>`,
      )}
    </div>
    ${metric(view, key, personas)}`
  return html`${workTime.medianMs !== null
      ? html`<details class="timing">
          <summary>
            <span>${glyph('clock')}${t('提出までの時間の中央値', 'Median time to submission')}</span><b>${duration(workTime.medianMs)}</b>${glyph('next')}
          </summary>
          <p class="copy">
            ${t(
              `着手から提出までの記録${workTime.count}件が対象です。一時停止や計画の改訂をまたぐ記録は除き、待ち時間は含めます。`,
              `Based on ${workTime.count} complete claim-to-submission intervals, including wait time. Paused attempts and attempts spanning plan revisions are excluded.`,
            )}
          </p>
        </details>`
      : ''}
    <section class="crew-panel">${crew}</section>
    <section class="block usage" tabindex="-1">
      <div class="between">
        <h2>${t('トークン使用量', 'Token usage')}</h2>
        <button class="tiny" data-return="${key}">${glyph('back')}${t('ロールに戻る', 'Back to roles')}</button>
      </div>
      <div id="role-chart"></div>
      ${hint(view.usageNote)}
    </section>

    <section class="block related" tabindex="-1">
      <div class="between">
        <h2>${name} · ${independent ? t('不足項目', 'Missing details') : key === 'plan' ? t('計画の履歴', 'Plan activity') : t('関連タスクと履歴', 'Tasks and activity')}</h2>
        <button class="tiny" data-return="${key}">${glyph('back')}${t('ロールに戻る', 'Back to roles')}</button>
      </div>
      ${tasks.length
        ? html`<div class="rows">${tasks.map(nodeRow)}</div>`
        : independent
          ? hint(t('受け入れ条件や証拠の要件が欠けているタスクはありません。', 'No tasks lack acceptance criteria or evidence requirements.'))
          : key !== 'plan'
            ? hint(t('関連タスクはありません。', 'No related tasks yet.'))
            : ''}
      ${related.length || tasks.length || key === 'plan' ? timeline(view, related) : ''}
    </section>
    ${projectEvents(view)} ${view.omitted ? hint(t(`以前のイベント${view.omitted}件を省略しました。`, `Earlier events omitted · ${view.omitted}`)) : ''}`
}

export function quality(view: Snapshot, filter: string, verdict?: Quality) {
  const { qa, items, progress: p } = view.monitor
  const { failed, pending, gaps } = issues(view.monitor)
  const missing = qa.requirements - qa.traced
  const tabs = [
    { key: 'failed', name: t('不合格', 'Failed'), items: failed },
    { key: 'pending', name: t('検証待ち', 'Pending'), items: pending },
    { key: 'gaps', name: t('定義不足', 'Incomplete'), items: gaps },
  ]
  const selected = tabs.find((t) => t.key === filter) ?? tabs.find((t) => t.items.length) ?? tabs[0]
  const total = qa.passes + qa.failures + qa.pending
  const tests = verdict?.knownTests ?? []
  const stages = verdict?.knownSteps ?? []
  return html`${heading(view, t('品質と受け入れ', 'Quality and acceptance'))} ${view.coverage ? coverage(view.coverage) : ''}
    ${view.coverageNote ? hint(view.coverageNote) : ''}
    ${tests.length ? section(t('受け入れテストの結果', 'Acceptance test results'), facts(tests)) : ''} ${reports(view)}
    ${!tests.length && !view.measurements?.runs?.some((r) => r.tests) && !view.measurements?.issue
      ? hint(t('今回のテストレポートはありません。JUnit XML または Vitest JSON を取り込めます。', 'No test report for this run. Import JUnit XML or Vitest JSON.'))
      : ''}
    ${stages.length ? section(t('受け入れ状況', 'Acceptance status'), facts(stages)) : ''}
    <button class="insight quality" data-nav="gates">
      ${glyph('gate')}<b>${t('受け入れゲート', 'Acceptance gates')}</b
      ><span class="number">${p.gates ? html`${p.passed_gates}<small> / ${p.gates}</small>` : t('未設定', 'Not set')}</span
      >${glyph('next')}
    </button>
    ${missing
      ? html`<details class="trace-report" ${filter === 'trace' ? 'open' : ''}>
          <summary>
            ${glyph('target')}${t('要件の追跡', 'Requirement traceability')} <b>${qa.traced} / ${qa.requirements}</b>${glyph('next')}
          </summary>
          <p>
            ${t(
              `${missing}件の要件にタスクまたはゲートの関連付けがありません。`,
              `Requirements missing a task or gate link · ${missing}`,
            )}
            ${missing > qa.missingLinks.length
              ? t(`最初の${qa.missingLinks.length}件を表示しています。`, `Showing the first ${qa.missingLinks.length}.`)
              : ''}
          </p>
          ${qa.missingLinks.map(
            (link) =>
              html`<div class="missing-link">
                <code>${link.id}</code
                ><span>${[!link.work && t('タスクなし', 'Missing task'), !link.gate && t('ゲートなし', 'Missing gate')]
                  .filter(Boolean).join(' · ')}</span>
              </div>`,
          )}
        </details>`
      : ''}
    ${failed.length || pending.length || gaps.length || ['failed', 'pending', 'gaps'].includes(filter)
      ? html`
          <div class="quality-queue">
            <div class="filters issue-picker" role="group" aria-label="${t('品質の問題を絞り込む', 'Filter quality issues')}">
              ${tabs.map(
                (t) =>
                  html`<button data-filter="${t.key}" aria-pressed="${String(selected.key === t.key)}">
                    <b>${t.items.length}</b>${t.name}
                  </button>`,
              )}
            </div>
            ${selected.key === 'gaps' && gaps.length ? hint(t('受け入れ条件や証拠の要件が不足している実行可能なタスクです。', 'These executable tasks lack acceptance criteria or evidence requirements.')) : ''}
            <div class="rows">
              ${selected.items.length
                ? selected.items.map(
                    (n) => html`
                      ${nodeRow(n)}
                      ${selected.key === 'gaps'
                        ? html`<p class="tiny gap-note">
                            ${[!n.criteria && t('受け入れ条件なし', 'Missing criteria'),
                              !n.evidence && t('証拠の要件なし', 'Missing evidence requirements')]
                              .filter(Boolean).join(' · ')}
                          </p>`
                        : ''}
                    `,
                  )
                : html`<p class="empty-filter">${glyph('check')}${t('該当する項目はありません。', 'No matching items.')}</p>`}
            </div>
          </div>
        `
      : ''}
    ${section(
      t('監査履歴', 'Audit history'),
      total
        ? html`<div class="auditbar" aria-hidden="true">
              ${[qa.passes, qa.failures, qa.pending].map((n, i) =>
                n ? html`<i class="s${i}" style="flex:${n}"></i>` : '',
              )}
            </div>
            <div class="legend">
              ${[t('合格', 'Passed'), t('不合格', 'Failed'), t('保留', 'Deferred')].map(
                (title, i) =>
                  html`<span><i class="s${i}"></i>${title} ${[qa.passes, qa.failures, qa.pending][i]}</span>`,
              )}
            </div>
            <p class="mini">${t('判定ごとの集計です。同じタスクに複数の監査が含まれる場合があります。', 'Counts each verdict. A task can be audited more than once.')}</p>`
        : hint(t('この計画にはまだ監査記録がありません。', 'No audits recorded for this plan.')),
    )}
    ${section(
      t('独立検証', 'Independent review'),
      facts([
        [t('追跡可能な要件', 'Traceable requirements'), qa.requirements ? qa.traced + ' / ' + qa.requirements : t('未定義', 'Not defined')],
        [t('受け入れ条件あり', 'With acceptance criteria'), items.filter((t) => t.executable && t.criteria).length + ' / ' + p.executable],
        [t('証拠の要件あり', 'With evidence requirements'), items.filter((t) => t.executable && t.evidence).length + ' / ' + p.executable],
        [t('初回監査に合格した実装タスク', 'Implementation tasks passing first audit'), qa.judged ? qa.firstPass + ' / ' + qa.judged : t('未判定', 'No verdict')],
        [t('再オープン回数', 'Reopens'), qa.reopens],
      ]),
    )}
    ${hint(view.evidenceNote)} ${row('implemented', 'layers', t('タスクの受け入れ要件を見る', 'View task acceptance requirements'))}
    ${view.monitor.audits.length
      ? html`<details class="project-events">
          <summary>${t('最近の監査と再オープン', 'Recent audits and reopens')} ${glyph('next')}</summary>
          ${timeline(view, view.monitor.audits)}
        </details>`
      : ''}`
}
