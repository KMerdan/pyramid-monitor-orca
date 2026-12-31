import { locale, t } from './i18n.ts'
import { reports } from './measurements.ts'
import { projectEvents } from './activity.ts'
import { readings } from './summary.ts'
import { issues } from './indicators.ts'
import { blocker } from './coverage.ts'
import { artwork, join } from './art.ts'
import { html, svg, glyph, card, row, section, pathLabel, hint, facts, time } from './markup.ts'
import type { PlanItem, Snapshot } from './plan-types.ts'

function levels() {
  return [
    ['gates', t('ゲート通過', 'Gates passed'), 'gate', t('受け入れゲート', 'Acceptance gates'),
      t('ゲートごとに独立した受け入れ判定が必要です。', 'Each gate requires a separate acceptance decision.')],
    ['verified', t('計画の検証', 'Plan checks'), 'diamond', t('計画の検証', 'Plan checks'),
      t('主計画のタスク、目標、ゲートが対象です。', 'Includes tasks, goals and gates in the main plan.')],
    ['implemented', t('タスク実装', 'Implemented'), 'layers', t('タスクの実装状況', 'Task implementation'),
      t('受け入れタスクを含む実行可能なタスクのうち、実装済みとして登録された件数です。',
        'Counts executable tasks recorded as implemented, including acceptance tasks.')],
  ]
}

const symbols: Record<string, string> = {
  outcome: 'flag',
  intent: 'flag',
  audit: 'gate',
  implementation: 'box',
  integration: 'merge',
  contract: 'file',
  research: 'layers',
}

const label = (n: PlanItem) => {
  if (n.execution === 'paused') return t('一時停止中', 'Paused')
  if (n.verification === 'failed') return t('不合格', 'Failed')
  if (n.verification === 'passed') return t('検証済み', 'Verified')
  if (n.health === 'blocked') return t('進行不能', 'Blocked')
  if (n.health === 'at-risk') return t('リスクあり', 'At risk')
  if (n.execution === 'working') return t('進行中', 'In progress')
  if (n.execution === 'implemented') return t('検証待ち', 'Pending')
  return ''
}

export function nodeRow(n: PlanItem) {
  const passed = n.verification === 'passed'
  const failed = n.verification === 'failed'
  return row(
    'node:' + n.id,
    passed ? 'check' : failed ? 'conflict' : (symbols[n.kind] ?? 'box'),
    n.title,
    label(n) || t('未着手', 'To do'),
    passed ? 'success' : failed ? 'risk' : '',
  )
}

function get(view: Snapshot, key: string | null) {
  return view.monitor.items.find((n) => n.id === key)
}

function related(view: Snapshot, ids: string[]) {
  return ids.map((key) => get(view, key)).filter((t): t is PlanItem => !!t)
}

function counts(view: Snapshot, key: string) {
  const p = view.monitor.progress
  if (key === 'gates') return [p.passed_gates, p.gates]
  if (key === 'verified') return [p.verified, p.primary]
  return [p.implemented, p.executable]
}

export function progress(view: Snapshot, key: string, filter: string) {
  const [ok, total] = counts(view, key)
  const [, , symbol, title, copy] = levels().find((l) => l[0] === key)!
  const todo = filter !== 'ok' && !!(total - ok)
  const items = view.monitor.items.filter((n) =>
    key === 'gates' ? n.kind === 'audit' : key === 'verified' || n.executable,
  )
  const done = (n: PlanItem) =>
    key === 'implemented' ? n.execution === 'implemented' : n.verification === 'passed'
  const unit = Math.min(32, total)
  return html`<div class="metric" data-level="${key}">
    <div class="headline">
      ${glyph(symbol)}
      <h2>${title}</h2>
    </div>
    <div class="formula">
      <div class="number">${total ? ok : '—'}<small> / ${total}</small></div>
      <div class="segments" aria-hidden="true">
        ${Array.from(
          { length: unit },
          (_, i) => html`<i class="${i < Math.round((unit * ok) / total) ? 'full' : ''}"></i>`,
        )}
      </div>
    </div>
    <div class="block">
      <p class="copy">${copy}</p>
      ${total
        ? html`<div class="filters" role="group" aria-label="${t('完了状況で絞り込む', 'Filter by completion')}">
              <button data-filter="todo" aria-pressed="${String(todo)}" ${!(total - ok) ? 'disabled' : ''}>
                ${t('未完了', 'Open')} ${total - ok}
              </button>
              <button data-filter="ok" aria-pressed="${String(!todo)}" ${!ok ? 'disabled' : ''}>
                ${t('完了', 'Done')} ${ok}
              </button>
            </div>
            <div class="rows">${items.filter((item) => done(item) !== todo).map(nodeRow)}</div>`
        : hint(t('この計画に該当する項目はありません。', 'This plan has no matching items.'))}
    </div>
  </div>`
}

function chart(view: Snapshot) {
  return html`<div class="overview" role="group" aria-label="${t('計画の進捗', 'Plan progress')}">
    <div class="sky">${svg(artwork)}</div>
    <div class="stats">
      ${levels().map(([key, title]) => {
        const [ok, total] = counts(view, key)
        return html`<button
          class="stat"
          data-level="${key}"
          data-nav="${key}"
          aria-label="${t(`${title} 全${total}件中${ok}件。詳細を見る`, `${title} ${ok} of ${total}. View details`)}"
        >
          <span class="rowtext"
            ><span class="name">${title}</span>
            <span class="count">${total ? ok : '—'}<small> / ${total}</small></span></span
          >
          <span class="meter" aria-hidden="true"
            ><i style="width:${total ? (100 * ok) / total : 0}%"></i></span
          >${glyph('next')}
        </button>`
      })}
    </div>
  </div>`
}

function pair(nodes: PlanItem[], tags = true) {
  return html`<div class="pair ${nodes.length === 1 ? 'solo' : ''}">
    ${nodes.map(
      (n, i) =>
        html`<button class="work" data-task="${i % 2 ? 'b' : 'a'}" data-nav="node:${n.id}">
          <span class="between"
            >${glyph(symbols[n.kind] ?? 'box', 'symbol')}
            <span class="tag ${n.verification === 'passed' ? 'done' : 'highlight'}"
              >${(tags && label(n)) || glyph('next')}</span
            > </span
          ><span class="ttl">${n.title}</span>
        </button>`,
    )}
  </div>`
}

function relation(view: Snapshot) {
  const gate = get(view, view.gate)
  const tasks = gate
    ? related(view, gate.requires)
    : related(
        view,
        [
          ...(view.conflicts[0]?.tasks ?? []),
          ...view.suggested.map((t) => t.id),
          ...view.serial.map((t) => t.id),
        ].filter((n, i, all) => all.indexOf(n) === i),
      )
  const priority = new Set([...(view.conflicts[0]?.tasks ?? []), ...view.suggested.map((t) => t.id)])
  const rank = (t: PlanItem) =>
    t.execution === 'paused' || t.verification === 'failed'
      ? 0
      : t.verification === 'passed'
        ? 4
        : t.execution === 'working'
          ? 1
          : priority.has(t.id)
            ? 2
            : 3
  const waiting = tasks.filter((t) => t.verification !== 'passed')
  const display = tasks.sort((a, b) => rank(a) - rank(b)).slice(0, 2)
  if (!gate && !display.length) return ''
  return html`<div class="section-head">
      <h2>${gate ? t('ゲートの前提タスク', 'Gate prerequisites') : t('現在のタスク', 'Current tasks')}</h2>
      ${gate && tasks.length
        ? html`<span class="tiny"
            >${glyph(waiting.length ? 'lock' : 'check')}${waiting.length
              ? t(`検証待ち ${waiting.length}件`, `Awaiting checks · ${waiting.length}`)
              : t('前提タスクは検証済み', 'Prerequisites verified')}</span
          >`
        : ''}
    </div>
    <div class="flow">
      ${display.length ? pair(display) : ''}
      ${gate
        ? html`${display.length === 2 ? svg(join) : ''}
            <button class="gate" data-nav="node:${gate.id}">
              ${glyph('gate')}${gate.title}
              ${tasks.length > 2 ? html`<em>${t(`全${tasks.length}件`, `All ${tasks.length}`)}</em>` : ''}${glyph('next')}
            </button>`
        : ''}
    </div>`
}

const why: Record<string, [string, string]> = {
  'write-scope-overlap': ['書き込み範囲が重複', 'Write scopes overlap'],
  'dependency-coupling': ['タスク間に依存関係あり', 'Tasks depend on each other'],
  'shared-assets-without-batch-refresh': ['共有リソースの個別確認が必要', 'Shared assets need separate checks'],
  'broad-write-scope': ['書き込み範囲が広すぎるか、プロジェクト外を含んでいます', 'Write scope is too broad or outside the project'],
  'open-scope-drift': ['書き込み範囲が変更済み', 'Write scope changed'],
  'missing-write-scope-for-writing-effect': ['書き込み範囲が未定義', 'Write scope is missing'],
  'missing-impact-coverage': ['影響範囲が未評価', 'Impact assessment is missing'],
  'agent-budget-below-two': ['空き枠が不足', 'Too few slots available'],
  'no-parallel-safe-peer-in-wave': ['今回は並行実行できるタスクなし', 'No compatible task in this round'],
}
function reason(code: string) {
  const labels = why[code.split(':')[0]]
  return Array.isArray(labels) ? t(...labels) : t('Pyramid で要確認', 'Check in Pyramid')
}

export function next(view: Snapshot) {
  const actions: string[][] = []
  const { failed: failure, pending } = issues(view.monitor)
  if (view.lifecycle === 'active') {
    const issue = blocker(view.coverage)
    const planned = view.coverage?.reason === 'not_run'
    if (issue && !planned) actions.push(['quality', 'conflict', issue, t('品質を見る', 'View quality'), 'coverage'])
    if (view.paused.length) actions.push(['paused', 'pause', t(`一時停止中 ${view.paused.length}件`, `Paused tasks · ${view.paused.length}`), t('引き継ぎを見る', 'Handoffs')])
    if (failure.length) actions.push(['quality', 'conflict', t(`検証失敗 ${failure.length}件`, `Failed checks · ${failure.length}`), t('品質を見る', 'View quality')])
    const open = view.monitor.items.filter((n) => n.execution === 'working')
    const working =
      open.find((n) => n.health === 'blocked') ?? open.find((n) => n.health === 'at-risk') ?? open[0]
    if (working)
      actions.push([
        'node:' + working.id,
        working.health ? 'conflict' : 'person',
        working.health
          ? working.health === 'blocked'
            ? t('タスクが進行不能', 'Task blocked')
            : t('タスクにリスクあり', 'Task at risk')
          : working.owner
            ? t(`${working.owner} が担当`, `Claimed by ${working.owner}`)
            : t('担当決定済み', 'Task claimed'),
        t('タスクへ', 'View task'),
      ])
    if (issue && planned) actions.push(['quality', 'clock', issue, t('品質を見る', 'View quality'), 'coverage'])
    if (view.conflicts.length)
      actions.push(['conflict', 'conflict', reason(view.conflicts[0].reasons[0] ?? ''), t('競合を見る', 'Conflicts')])
    if (view.suggested.length)
      actions.push(['parallel', 'parallel', t(`${view.suggested.length}件を並行実行できます`, `Suggested in parallel · ${view.suggested.length}`), t('グループへ', 'Groups')])
    if (pending.length && !failure.length)
      actions.push(['quality', 'diamond', t(`検証待ち ${pending.length}件`, `Awaiting checks · ${pending.length}`), t('要件を見る', 'Requirements')])
    if (view.serial.some((t) => !view.conflicts.some((c) => c.tasks.includes(t.id))))
      actions.push(['serial', 'layers', t('個別に実行するタスク', 'Run separately'), t('理由を見る', 'Why')])
    if (view.blocked) actions.push(['locked', 'lock', t(`先行タスク待ち ${view.blocked}件`, `Waiting on prerequisites · ${view.blocked}`), t('依存関係へ', 'Dependencies')])
  }
  if (view.lifecycle === 'paused' && view.paused.length)
    actions.push(['paused', 'pause', t('計画は一時停止中です', 'Plan paused'), t('引き継ぎを見る', 'Handoffs')])
  if (!actions.length)
    actions.push([
      'verified',
      view.lifecycle === 'completed' ? 'check' : 'diamond',
      view.lifecycle === 'active'
        ? t('計画の進捗', 'Plan progress')
        : view.lifecycle === 'completed'
          ? t('計画が完了しました', 'Plan complete')
          : view.lifecycle === 'paused'
            ? t('計画は一時停止中です', 'Plan paused')
            : t('アーカイブ済みの計画', 'Plan archived'),
      view.lifecycle === 'completed' ? t('成果を見る', 'Results') : t('詳細を見る', 'Details'),
    ])
  return actions
}

function claims(view: Snapshot, primary: string) {
  const working = view.monitor.items.filter((n) => n.execution === 'working' && 'node:' + n.id !== primary)
  if (!working.length) return ''
  const claim = (n: PlanItem) => row('node:' + n.id, 'person', n.title, n.owner || t('担当者不明', 'Owner unknown'))
  return html`<section class="claims">
    <div class="section-head">
      <h2>${primary.startsWith('node:') ? t('その他の担当決定済みタスク', 'Other claimed tasks') : t('担当決定済み', 'Claimed tasks')} · ${working.length}</h2>
      <span class="tiny">${t('エージェントの接続状態は不明', 'Agent status unknown')}</span>
    </div>
    <div class="rows">${working.slice(0, 2).map(claim)}</div>
    ${working.length > 2
      ? html`<details class="more-claims">
          <summary>${t(`残り${working.length - 2}件`, `${working.length - 2} more`)} ${glyph('next')}</summary>
          <div class="rows">${working.slice(2).map(claim)}</div>
        </details>`
      : ''}
  </section>`
}

// Attach a concrete target to the top action. Counts alone are ambiguous
// when a project has both a failed audit and tasks waiting on prerequisites.
export function priority(view: Snapshot) {
  const [[route, ic, label, action, subject], ...others] = next(view)
  const c = view.coverage
  let detail = ''
  if (view.lifecycle === 'completed') {
    const finish = view.monitor.activity.find((e) => e.type === 'plan.completed')
    if (finish)
      detail = new Date(finish.at).toLocaleDateString(locale(), {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
  } else if (route === 'quality' && c && subject === 'coverage') {
    if (
      c.reason === 'below_minimum' &&
      c.tests !== 'failed' &&
      c.status === 'failed' &&
      c.total &&
      c.covered !== null
    ) {
      const delta = Math.ceil((c.minimum * c.total) / 100) - c.covered
      detail = t(`あと${delta}行以上のテストが必要です`, `Cover at least ${delta} more ${delta === 1 ? 'line' : 'lines'}`)
    } else if (c.status === 'stale') detail = t('テストを再実行してカバレッジを確認してください', 'Rerun tests to check coverage')
    else if (c.tests === 'failed') detail = t('先に失敗したテストを修正してください', 'Fix failing tests first')
    else if (c.reason === 'not_run') detail = t('受け入れ前にテストが必要です', 'Run tests before acceptance')
    else detail = t('テストとカバレッジのレポートを確認してください', 'Check test and coverage reports')
  } else if (route === 'quality') {
    const failed = view.monitor.items.find((n) => n.verification === 'failed')
    const review =
      failed ?? view.monitor.items.find((n) => n.execution === 'implemented' && n.verification !== 'passed')
    if (review) detail = (failed ? t('再確認', 'Review') : t('検証', 'Verify')) + ' · ' + review.title
  } else if (route === 'paused') detail = get(view, view.paused[0]?.node)?.title ?? ''
  else if (route.startsWith('node:')) {
    const node = get(view, route.slice(5))
    if (node) detail = (node.health && node.owner ? node.owner + ' · ' : '') + node.title
  } else if (route === 'conflict')
    detail = related(view, view.conflicts[0].tasks)
      .map((n) => n.title)
      .slice(0, 2)
      .join(' / ')
  else if (route === 'parallel') detail = view.suggested.map((n) => n.title).join(' / ')
  else if (route === 'serial') detail = view.serial[0]?.title ?? ''
  return { route, ic, label, action, detail, others }
}

function results(view: Snapshot) {
  const all = view.monitor.items.filter(
    (n) => n.executable && n.kind !== 'audit' && n.verification === 'passed',
  )
  if (!all.length) return ''
  return html`<div class="section-head">
      <h2>${t('受け入れ済みのタスク', 'Accepted tasks')}</h2>
      <button class="tiny" data-nav="verified">${t('すべて表示', 'View all')}${glyph('next')}</button>
    </div>
    <div class="result-list">
      ${all
        .slice(0, 3)
        .map(
          (n) =>
            html`<button data-nav="node:${n.id}">
              ${glyph('check')}<span>${n.title}</span>${glyph('next')}
            </button>`,
        )}
    </div>`
}

export function overview(view: Snapshot) {
  const { route, ic, label, action, detail, others } = priority(view)
  const outcome = get(view, view.outcome)
  return html`<div class="goal">
      <div class="goal-tools between">
        <span class="tiny"
          ><i class="${view.live ? 'live' : 'quiet'}"></i><span class="project-name">${view.project}</span> ·
          ${view.live ? t('監視中', 'Live') : t('手動更新', 'Manual refresh')}</span
        >
        <button data-nav="week">${glyph('calendar')}${t('週報', 'Weekly')}</button>
      </div>
      <h1>
        <button data-nav="${outcome ? 'node:' + outcome.id : 'project'}">
          <span>${outcome?.title ?? view.title}</span>${glyph('next')}
        </button>
      </h1>
    </div>
    <div class="delivery">
      <button class="priority" data-nav="${route}">
        <span class="issue"
          >${glyph(ic)}<span>${label}${detail ? html`<small>${detail}</small>` : ''}</span></span
        >
        <span class="cta">${action}${glyph('arrow')}</span>
      </button>
      ${chart(view)}
    </div>
    ${readings(view, route === 'quality')}
    ${view.lifecycle === 'active' ? html`${claims(view, route)}${relation(view)}` : results(view)}
    ${others.length ? html`<div class="rows queue">${others.map(([r, i, t]) => row(r, i, t))}</div>` : ''}
    ${projectEvents(view, true)}`
}

function conflict(view: Snapshot) {
  return view.conflicts.map((c) => {
    const items = related(view, c.tasks)
    return html`<div class="block">
      ${pair(items, false)}${c.reasons.map((code) => {
        if (!code.startsWith('write-scope-overlap:')) return hint(reason(code))
        const paths = code.slice('write-scope-overlap:'.length).split('<->')
        if (paths.length !== 2 || items.length !== 2)
          return hint(t('区切り文字が複数あります。各タスクの書き込み範囲を個別に確認してください。', 'The declaration has multiple separators. Check each task’s write scope separately.'))
        const same = paths[0] === paths[1]
        return html`<div class="flow tower">
          ${svg(join)}
          ${same
            ? pathLabel(paths[0], true)
            : paths.map(
                (p, i) =>
                  html`<div class="scope">
                    <span class="ident">${items[i].id}</span>${pathLabel(p, true)}
                  </div>`,
              )}
        </div>`
      })}${card('parallel', t('個別に実行', 'Run separately'), t('Pyramid はこの2件を別のグループに分けました。各タスクを選ぶと書き込み範囲を確認できます。', 'Pyramid placed these tasks in separate groups. Select a task to check its write scope.'))}
    </div>`
  })
}

function handoff(view: Snapshot, key: string) {
  const h = view.paused.find((h) => h.node === key)
  const detail = h?.detail
  if (!h || !detail)
    return html`${hint(t('このスナップショットには正式な引き継ぎ記録がありません。', 'This snapshot contains no formal handoff record.'))}${row('node:' + key, 'frame', t('タスクと受け入れ条件を見る', 'View task and acceptance criteria'))}`
  return html`<div class="block">
      ${card('flag', t('引き継ぎ時の次の手順', 'Next step at handoff'), detail.step)} ${hint(t('一時停止後のファイル変更は未確認です。', 'File changes since the pause have not been checked.'), 'conflict')}
    </div>
    ${section(
      t('引き継ぎ記録', 'Handoff record'),
      facts([
        [t('担当者', 'Owner'), h.owner],
        [t('一時停止時の扱い', 'Pause mode'), detail.mode === 'hold' ? t('担当を維持', 'Hold task') : t('引き継ぎ', 'Handoff')],
        [t('保留期限', 'Hold until'), detail.deadline ? time(detail.deadline, true) : t('無期限', 'No expiry')],
      ]),
    )}
    ${row('node:' + key, 'frame', t('タスクと受け入れ条件を見る', 'View task and acceptance criteria'))}`
}

function task(view: Snapshot, n: PlanItem) {
  const detail = view.definitions.find((entry) => entry.id === n.id)
  const deps = related(view, n.requires)
  const action: Record<string, string> = {
    blocked: t('準備を進められません', 'Preparation blocked'),
    reuse: t('再利用可能な記録', 'Reusable record'),
    refresh: t('再確認が必要', 'Recheck required'),
    collect: t('収集待ち', 'To collect'),
    unknown: t('必要な証拠', 'Required evidence'),
  }
  return html`<p class="ident">${n.id}</p>
    ${facts([
      [
        t('実行状況', 'Execution status'),
        (
          {
            working: t('進行中', 'In progress'),
            planned: t('未着手', 'Not started'),
            implemented: t('実装済み', 'Implemented'),
            paused: t('一時停止中', 'Paused'),
            'needs-rework': t('要修正', 'Needs rework'),
            superseded: t('置き換え済み', 'Superseded'),
          } as Record<string, string>
        )[n.execution] ?? n.execution,
      ],
      [
        t('検証結果', 'Verification'),
        (
          { passed: t('合格', 'Passed'), failed: t('不合格', 'Failed'), unverified: t('未検証', 'Unverified'), pending: t('検証待ち', 'Pending') } as Record<
            string,
            string
          >
        )[n.verification] ?? n.verification,
      ],
    ])}
    ${n.execution === 'working'
      ? html`${facts([[t('担当者', 'Assignee'), n.owner || t('情報なし', 'Not provided')]])}${hint(
          t('タスクの担当は記録済みです。エージェントの接続状態は不明です。', 'The task assignment is recorded. Agent availability is unknown.'),
          'person',
        )}`
      : ''}
    ${n.health && n.verification !== 'failed'
      ? hint(
          n.health === 'blocked'
            ? t('タスクを進められません。原因を担当者に確認してください。', 'This task is blocked. Ask the assignee about the blocker.')
            : t('タスクにリスクがあります。進捗を担当者に確認してください。', 'This task is at risk. Check progress with the assignee.'),
          'conflict',
        )
      : ''}
    ${n.executable && !n.proof && view.moreProofs
      ? hint(t('このスナップショットにはこの項目の証拠の状態がありません。', 'This snapshot omits the evidence status for this item.'))
      : ''}
    ${n.proof
      ? hint(
          t('証拠 · ', 'Evidence · ') +
            ({ current: t('有効', 'Current'), missing: t('記録なし', 'Missing'), stale: t('期限切れ', 'Stale') } as Record<string, string>)[
              n.proof
            ],
        )
      : ''}
    ${reports(view, n.id)}
    ${deps.length ? section(t('先行タスク', 'Prerequisites'), html`<div class="rows">${deps.map(nodeRow)}</div>`) : ''}
    ${!detail || detail.pending
      ? hint(t('このスナップショットにはタスクの一覧のみが含まれます。受け入れ条件と証拠は別途読み込みます。', 'This snapshot lists tasks only. Acceptance criteria and evidence load separately.'))
      : html` ${detail.criteria.length
          ? section(
              t('受け入れ条件', 'Acceptance criteria'),
              detail.criteria.map((text) => html`<p class="copy">${text}</p>`),
            )
          : ''}
        ${detail.evidence.length
          ? section(
              t('品質と証拠', 'Quality and evidence'),
              detail.evidence.map((e) =>
                card('file', e.audited ? t(`監査済みの記録 ${e.audited}件`, `Audited records · ${e.audited}`) : (action[e.action] ?? t('要確認', 'To verify')), e.title),
              ),
            )
          : hint(t('証拠の要件は定義されていません。', 'No evidence requirements declared.'))}
        ${detail.scopes.length
          ? section(
              t('書き込み可能な範囲', 'Allowed write scope'),
              detail.scopes.map((p) => pathLabel(p)),
            )
          : ''}`}
    ${n.execution === 'paused' ? row('handoff:' + n.id, 'pause', t('引き継ぎを見る', 'Handoffs')) : ''}`
}

export function workflow(view: Snapshot, route: string, filter: string) {
  const [key, ...parts] = route.split(':')
  const id = parts.join(':')
  const item = get(view, id)
  const head = (title: string) => html`<div class="headline"><h2>${title}</h2></div>`
  switch (key) {
    case 'monitor':
      return overview(view)
    case 'implemented':
    case 'verified':
    case 'gates':
      return progress(view, key, filter)
    case 'node':
      return item ? html`${head(item.title)}${task(view, item)}` : hint(t('この項目は変更されました。', 'This item has changed.'))
    case 'handoff':
      return html`${head(item?.title ?? t('一時停止時の引き継ぎ', 'Handoff at pause'))}${handoff(view, id)}`
    case 'paused':
      return html`${head(t('引き継ぎ待ち', 'Awaiting handoff'))}${view.paused.map((p) =>
        row('handoff:' + p.node, 'pause', get(view, p.node)?.title ?? p.node, p.owner),
      )}`
    case 'conflict':
      return html`${head(t('タスクの競合', 'Task conflicts'))}${conflict(view)}`
    case 'parallel':
      return html`${head(t('Pyramid の推奨グループ', 'Suggested groups'))}
      ${[view.suggested, ...view.otherGroups].map((group, i) =>
        section(
          t(`グループ ${i + 1}`, `Group ${i + 1}`),
          group.map((t) => row('node:' + t.id, 'box', t.title)),
        ),
      )}
      ${hint(t(
        `合計${view.slots}枠でのプレビューです。ホストの空き容量は未確認です。`,
        `Preview for ${view.slots} total slots. Host capacity has not been checked.`,
      ))}`
    case 'serial':
      return html`${head(t('個別に実行', 'Run separately'))}${view.conflicts.length
        ? row('conflict', 'conflict', t('タスクの競合を見る', 'View task conflicts'))
        : ''}${view.serial.map((item) =>
        section(
          item.title,
          html`${[...new Set(item.reasons.map(reason))].map((r) => hint(r))}${row(
            'node:' + item.id,
            'file',
            t('タスクを見る', 'View task'),
          )}`,
        ),
      )}`
    case 'locked':
      return html`${head(t('先行タスク待ち', 'Waiting on prerequisites'))}${view.blocked > (view.locked?.length ?? 0)
        ? hint(t('このスナップショットには待機中のタスクの一部だけを表示しています。', 'This snapshot lists only some waiting tasks.'))
        : ''}${view.locked?.map((n) =>
        section(
          n.title,
          html` ${n.requires.length ? related(view, n.requires).map(nodeRow) : hint(t('まだ開始できません。', 'Cannot start yet.'))}
          ${row('node:' + n.id, 'file', t('タスクを見る', 'View task'))}`,
        ),
      ) ?? hint(t('依存関係を読み込み中…', 'Loading dependencies…'))}`
    default:
      return html`${head(view.title)}${facts([
        [t('プロジェクト', 'Project'), view.project],
        [t('Git ブランチ', 'Git branch'), view.branch],
        [t('現在のコミット', 'Current commit'), view.commit ?? t('コミットなし', 'No commits')],
        [t('計画', 'Plan'), view.planId],
        [t('計画の改訂番号', 'Plan revision'), view.revision],
        [t('グラフのバージョン', 'Graph version'), view.graph],
        [t('トークン使用量', 'Token usage'), view.usage ?? t('確認できる計測値なし', 'No verifiable counts')],
        [t('読み取り方法', 'Read mode'), t('ローカル Monitor · 読み取り専用', 'Local Monitor · read-only subscription')],
        [t('取得時刻', 'Read at'), time(view.checked, true)],
      ])}
      ${hint(t('同じ作業ツリーのセッションで計画を共有します。作業ツリーの切り替え時に再読み込みします。', 'Sessions in the same worktree share a plan. Switching worktrees reloads the plan.'), 'eye')} `
  }
}
