import { reports } from './measurements.ts'
import { projectEvents } from './activity.ts'
import { readings } from './summary.ts'
import { issues } from './indicators.ts'
import { blocker } from './coverage.ts'
import { artwork, join } from './art.ts'
import { html, svg, glyph, card, row, section, pathLabel, hint, facts, time } from './markup.ts'
import type { PlanItem, Snapshot } from './plan-types.ts'

const levels = [
  ['gates', '关卡通过', 'gate', '验收关卡', '每个关卡都需要独立验收。'],
  ['verified', '计划验证', 'diamond', '计划验证', '统计主计划中的任务、目标和关卡。'],
  ['implemented', '任务实现', 'layers', '任务实现', '按可执行任务的实现登记统计，包含验收任务。'],
]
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
  if (n.execution === 'paused') return '已暂停'
  if (n.verification === 'failed') return '未通过'
  if (n.verification === 'passed') return '已验证'
  if (n.health === 'blocked') return '已受阻'
  if (n.health === 'at-risk') return '有风险'
  if (n.execution === 'working') return '进行中'
  if (n.execution === 'implemented') return '待验证'
  return '待处理'
}

export function nodeRow(n: PlanItem) {
  const passed = n.verification === 'passed'
  const failed = n.verification === 'failed'
  return row(
    'node:' + n.id,
    passed ? 'check' : failed ? 'conflict' : (symbols[n.kind] ?? 'box'),
    n.title,
    label(n),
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
  const [, , symbol, title, copy] = levels.find((l) => l[0] === key)!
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
        ? html`<div class="filters" role="group" aria-label="按完成状态筛选">
              <button data-filter="todo" aria-pressed="${String(todo)}" ${!(total - ok) ? 'disabled' : ''}>
                待处理 ${total - ok}
              </button>
              <button data-filter="ok" aria-pressed="${String(!todo)}" ${!ok ? 'disabled' : ''}>
                已完成 ${ok}
              </button>
            </div>
            <div class="rows">${items.filter((item) => done(item) !== todo).map(nodeRow)}</div>`
        : hint('当前计划没有这类项目。')}
    </div>
  </div>`
}

function chart(view: Snapshot) {
  return html`<div class="overview" role="group" aria-label="当前计划进度">
    <div class="sky">${svg(artwork)}</div>
    <div class="stats">
      ${levels.map(([key, title]) => {
        const [ok, total] = counts(view, key)
        return html`<button
          class="stat"
          data-level="${key}"
          data-nav="${key}"
          aria-label="${title} ${ok} 项，共 ${total} 项，查看明细"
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
              >${tags && label(n) !== '待处理' ? label(n) : glyph('next')}</span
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
      <h2>${gate ? '关卡前置任务' : '当前任务'}</h2>
      ${gate && tasks.length
        ? html`<span class="tiny"
            >${glyph(waiting.length ? 'lock' : 'check')}${waiting.length
              ? '等待 ' + waiting.length + ' 项验证'
              : '前置验证通过'}</span
          >`
        : ''}
    </div>
    <div class="flow">
      ${display.length ? pair(display) : ''}
      ${gate
        ? html`${display.length === 2 ? svg(join) : ''}
            <button class="gate" data-nav="node:${gate.id}">
              ${glyph('gate')}${gate.title}
              ${tasks.length > 2 ? html`<em>全部 ${tasks.length} 项</em>` : ''}${glyph('next')}
            </button>`
        : ''}
    </div>`
}

const why: Record<string, string> = {
  'write-scope-overlap': '写入范围有重叠',
  'dependency-coupling': '任务存在依赖',
  'shared-assets-without-batch-refresh': '共用资源需分别检查',
  'broad-write-scope': '写入范围过大或指向项目外',
  'open-scope-drift': '写入范围发生变化',
  'missing-write-scope-for-writing-effect': '缺少写入范围',
  'missing-impact-coverage': '缺少影响范围评估',
  'agent-budget-below-two': '可用名额不足',
  'no-parallel-safe-peer-in-wave': '本轮没有可配对的任务',
}
function reason(code: string) {
  return why[code.split(':')[0]] ?? '需要在 Pyramid 中检查'
}

export function next(view: Snapshot) {
  const actions: string[][] = []
  const { failed: failure, pending } = issues(view.monitor)
  if (view.lifecycle === 'active') {
    const issue = blocker(view.coverage)
    const planned = view.coverage?.reason === 'not_run'
    if (issue && !planned) actions.push(['quality', 'conflict', issue, '查看质量'])
    if (view.paused.length) actions.push(['paused', 'pause', view.paused.length + ' 项任务暂停', '查看交接'])
    if (failure.length) actions.push(['quality', 'conflict', failure.length + ' 项验证未通过', '查看质量'])
    const open = view.monitor.items.filter((n) => n.execution === 'working')
    const working =
      open.find((n) => n.health === 'blocked') ?? open.find((n) => n.health === 'at-risk') ?? open[0]
    if (working)
      actions.push([
        'node:' + working.id,
        working.health ? 'conflict' : 'person',
        working.health
          ? working.health === 'blocked'
            ? '任务受阻'
            : '任务有风险'
          : working.owner
            ? working.owner + ' 已领取'
            : '任务已领取',
        '看任务',
      ])
    if (issue && planned) actions.push(['quality', 'clock', issue, '查看质量'])
    if (view.conflicts.length)
      actions.push(['conflict', 'conflict', reason(view.conflicts[0].reasons[0] ?? ''), '查看冲突'])
    if (view.suggested.length)
      actions.push(['parallel', 'parallel', '建议并行 ' + view.suggested.length + ' 项', '查看分组'])
    if (pending.length && !failure.length)
      actions.push(['quality', 'diamond', pending.length + ' 项待验证', '查看要求'])
    if (view.serial.some((t) => !view.conflicts.some((c) => c.tasks.includes(t.id))))
      actions.push(['serial', 'layers', '分开执行的任务', '查看原因'])
    if (view.blocked) actions.push(['locked', 'lock', view.blocked + ' 项等待前置任务', '查看依赖'])
  }
  if (view.lifecycle === 'paused' && view.paused.length)
    actions.push(['paused', 'pause', '计划已暂停', '查看交接'])
  if (!actions.length)
    actions.push([
      'verified',
      view.lifecycle === 'completed' ? 'check' : 'diamond',
      view.lifecycle === 'active'
        ? '当前计划进度'
        : view.lifecycle === 'completed'
          ? '计划已完成'
          : view.lifecycle === 'paused'
            ? '计划已暂停'
            : '计划已归档',
      view.lifecycle === 'completed' ? '查看成果' : '查看明细',
    ])
  return actions
}

function claims(view: Snapshot, primary: string) {
  const working = view.monitor.items.filter((n) => n.execution === 'working' && 'node:' + n.id !== primary)
  if (!working.length) return ''
  const claim = (n: PlanItem) => row('node:' + n.id, 'person', n.title, n.owner || '领取人未知')
  return html`<section class="claims">
    <div class="section-head">
      <h2>${primary.startsWith('node:') ? '其他已领取' : '已领取'} · ${working.length}</h2>
      <span class="tiny">代理在线状态未知</span>
    </div>
    <div class="rows">${working.slice(0, 2).map(claim)}</div>
    ${working.length > 2
      ? html`<details class="more-claims">
          <summary>其余 ${working.length - 2} 项 ${glyph('next')}</summary>
          <div class="rows">${working.slice(2).map(claim)}</div>
        </details>`
      : ''}
  </section>`
}

// Attach a concrete target to the top action. Counts alone are ambiguous
// when a project has both a failed audit and tasks waiting on prerequisites.
export function priority(view: Snapshot) {
  const [[route, ic, label, action], ...others] = next(view)
  const c = view.coverage
  let detail = ''
  if (view.lifecycle === 'completed') {
    const finish = view.monitor.activity.find((e) => e.type === 'plan.completed')
    if (finish)
      detail = new Date(finish.at).toLocaleDateString('zh-CN', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
  } else if (route === 'quality' && c && blocker(c) === label) {
    if (
      c.reason === 'below_minimum' &&
      c.tests !== 'failed' &&
      c.status === 'failed' &&
      c.total &&
      c.covered !== null
    ) {
      const delta = Math.ceil((c.minimum * c.total) / 100) - c.covered
      detail = '至少再覆盖 ' + delta + ' 行'
    } else if (c.status === 'stale') detail = '重新运行测试以确认覆盖率'
    else if (c.tests === 'failed') detail = '先修复未通过的测试'
    else if (c.reason === 'not_run') detail = '验收前需运行测试'
    else detail = '检查测试和覆盖报告'
  } else if (route === 'quality') {
    const failed = view.monitor.items.find((n) => n.verification === 'failed')
    const review =
      failed ?? view.monitor.items.find((n) => n.execution === 'implemented' && n.verification !== 'passed')
    if (review) detail = (failed ? '复查' : '核验') + ' · ' + review.title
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
      <h2>已验收的任务</h2>
      <button class="tiny" data-nav="verified">查看全部${glyph('next')}</button>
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
          ${view.live ? '监听中' : '手动刷新'}</span
        >
        <button data-nav="week">${glyph('calendar')}周报</button>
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
          return hint('声明中有多个分隔符，请分别查看两项任务的写入范围。')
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
      })}${card('parallel', '分开执行', 'Pyramid 未将这两个任务排入同一组。点击任务可以检查各自的范围。')}
    </div>`
  })
}

function handoff(view: Snapshot, key: string) {
  const h = view.paused.find((h) => h.node === key)
  const detail = h?.detail
  if (!h || !detail)
    return html`${hint('当前快照未提供正式交接记录。')}${row('node:' + key, 'frame', '查看任务与验收条件')}`
  return html`<div class="block">
      ${card('flag', '交接时保存的下一步', detail.step)} ${hint('暂停后的文件改动尚未核对。', 'conflict')}
    </div>
    ${section(
      '交接记录',
      facts([
        ['负责人', h.owner === 'Unassigned' ? '未分配' : h.owner],
        ['暂停方式', detail.mode === 'hold' ? '保留任务' : '移交'],
        ['保留至', detail.deadline ? time(detail.deadline, true) : '无期限'],
      ]),
    )}
    ${row('node:' + key, 'frame', '查看任务与验收条件')}`
}

function task(view: Snapshot, n: PlanItem) {
  const detail = view.definitions.find((entry) => entry.id === n.id)
  const deps = related(view, n.requires)
  const action: Record<string, string> = {
    blocked: '准备受阻',
    reuse: '可复用记录',
    refresh: '需重新检查',
    collect: '待收集',
    unknown: '要求的证据',
  }
  return html`<p class="ident">${n.id}</p>
    ${facts([
      [
        '执行状态',
        (
          {
            working: '进行中',
            planned: '未开始',
            implemented: '已实现',
            paused: '已暂停',
            'needs-rework': '需要返工',
            superseded: '已替代',
          } as Record<string, string>
        )[n.execution] ?? n.execution,
      ],
      [
        '验证结果',
        (
          { passed: '通过', failed: '未通过', unverified: '未验证', pending: '待验证' } as Record<
            string,
            string
          >
        )[n.verification] ?? n.verification,
      ],
    ])}
    ${n.execution === 'working'
      ? html`${facts([['领取人', n.owner || '未提供']])}${hint(
          '已记录任务归属，代理在线状态未知。',
          'person',
        )}`
      : ''}
    ${n.health && n.verification !== 'failed'
      ? hint(
          n.health === 'blocked'
            ? '任务已标记受阻，请与领取人核对阻塞原因。'
            : '任务存在风险，请与领取人确认进展。',
          'conflict',
        )
      : ''}
    ${n.executable && !n.proof && view.evidenceNote.includes('未展开')
      ? hint('当前快照未列出此节点的证据状态。')
      : ''}
    ${n.proof
      ? hint(
          '节点证据 · ' +
            ({ current: '当前有效', missing: '缺少记录', stale: '记录已过期' } as Record<string, string>)[
              n.proof
            ],
        )
      : ''}
    ${reports(view, n.id)}
    ${deps.length ? section('前置任务', html`<div class="rows">${deps.map(nodeRow)}</div>`) : ''}
    ${!detail || detail.pending
      ? hint('这份快照只包含任务目录，需单独读取验收条件和证据。')
      : html` ${detail.criteria.length
          ? section(
              '验收条件',
              detail.criteria.map((text) => html`<p class="copy">${text}</p>`),
            )
          : ''}
        ${detail.evidence.length
          ? section(
              '质量与证据',
              detail.evidence.map((e) =>
                card('file', e.audited ? '已审计记录 ' + e.audited : (action[e.action] ?? '待核实'), e.title),
              ),
            )
          : hint('没有声明证据要求。')}
        ${detail.scopes.length
          ? section(
              '允许写入的范围',
              detail.scopes.map((p) => pathLabel(p)),
            )
          : ''}`}
    ${n.execution === 'paused' ? row('handoff:' + n.id, 'pause', '查看交接') : ''}`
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
      return item ? html`${head(item.title)}${task(view, item)}` : hint('该项目已变更。')
    case 'handoff':
      return html`${head(item?.title ?? '暂停交接')}${handoff(view, id)}`
    case 'paused':
      return html`${head('等待交接')}${view.paused.map((p) =>
        row('handoff:' + p.node, 'pause', get(view, p.node)?.title ?? p.node, p.owner),
      )}`
    case 'conflict':
      return html`${head('任务冲突')}${conflict(view)}`
    case 'parallel':
      return html`${head('Pyramid 建议分组')}
      ${[view.suggested, ...view.otherGroups].map((group, i) =>
        section(
          '第 ' + (i + 1) + ' 组',
          group.map((t) => row('node:' + t.id, 'box', t.title)),
        ),
      )}
      ${hint('预览按 ' + view.slots + ' 个总名额计算。尚未检查主机容量。')}`
    case 'serial':
      return html`${head('分开执行')}${view.conflicts.length
        ? row('conflict', 'conflict', '查看任务冲突')
        : ''}${view.serial.map((t) =>
        section(
          t.title,
          html`${[...new Set(t.reasons.map(reason))].map((r) => hint(r))}${row(
            'node:' + t.id,
            'file',
            '查看任务',
          )}`,
        ),
      )}`
    case 'locked':
      return html`${head('等待前置任务')}${view.blocked > (view.locked?.length ?? 0)
        ? hint('当前快照只列出部分等待项。')
        : ''}${view.locked?.map((n) =>
        section(
          n.title,
          html` ${n.requires.length ? related(view, n.requires).map(nodeRow) : hint('暂时无法开始。')}
          ${row('node:' + n.id, 'file', '查看任务')}`,
        ),
      ) ?? hint('正在读取依赖…')}`
    default:
      return html`${head(view.title)}${facts([
        ['项目', view.project],
        ['Git 分支', view.branch],
        ['当前提交', view.commit ?? '暂无提交'],
        ['计划', view.planId],
        ['计划修订', view.revision],
        ['图版本', view.graph],
        ['Token 用量', view.usage ?? '未收到可核对的计量'],
        ['读取方式', '本机 Monitor · 只读订阅'],
        ['读取时间', time(view.checked, true)],
      ])}
      ${hint('同一工作树的会话共享计划。切换工作树会重新读取。', 'eye')} `
  }
}
