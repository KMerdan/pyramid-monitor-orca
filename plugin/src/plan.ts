import { t } from './i18n.ts'
import { check, fields, key } from './wire.ts'
import { workerUsage, number } from './outcome.ts'
import { workTime } from './indicators.ts'
import type { Reading } from './protocol.ts'
import type { Activity, Coverage, Snapshot, Inspection } from './plan-types.ts'

type Node = {
  id: string
  title: string
  kind: string
  execution: string
  verification: string
  health?: 'blocked' | 'at-risk'
  proof?: 'current' | 'stale' | 'missing'
  blocked?: boolean
  counts?: [number, number]
  requires?: string[]
  requirements?: string[]
  criteria?: string[]
  evidence?: string[]
  scopes?: string[]
  pause?: { mode: string; deadline?: string }
}
export type Plan = {
  measurements?: Snapshot['measurements']
  title: string
  nodes: Node[]
  groups?: string[][]
  serial?: string[]
  conflicts?: Snapshot['conflicts']
  gate?: string
  outcome?: string
  events?: { at: string; type: string; node?: string }[]
  omitted?: number
  moreProofs?: number
  coverage?: 'required' | 'off' | 'unspecified'
}

const caption = (x: unknown) =>
  typeof x === 'string' && x.trim() && x.length <= 4096 && !/[\p{Cc}\p{Cf}]/u.test(x)
const strings = (x: unknown) => Array.isArray(x) && x.every(caption)
const optionalCount = (x: unknown) =>
  x === undefined || (typeof x === 'number' && Number.isSafeInteger(x) && x >= 0)

function validateMeasurements(value: unknown, ids: Set<string>, instant: (s: unknown) => unknown) {
  fields(value, [], ['runs', 'history', 'partial', 'issue'])
  check(Object.keys(value).length && (value.partial === undefined || value.partial === true))
  check(value.issue === undefined || ['invalid', 'stale', 'size'].some((s) => s === value.issue))
  const count = (x: unknown): x is number => typeof x === 'number' && optionalCount(x) && x <= 1_000_000_000
  const counts = (t: Record<string, unknown>) =>
    check(count(t.passed) && count(t.failed) && count(t.skipped) && t.passed + t.failed + t.skipped > 0)
  if (value.history !== undefined) {
    check(Array.isArray(value.history) && value.history.length && value.history.length <= 128)
    const rounds = new Set<string>()
    for (const h of value.history) {
      fields(h, ['task', 'round', 'passed', 'failed', 'skipped'])
      check(key(h.task) && ids.has(h.task) && count(h.round) && h.round > 0)
      const label = h.task + '/' + h.round
      check(!rounds.has(label))
      rounds.add(label)
      counts(h)
    }
  }
  if (value.runs === undefined) return
  check(!value.issue && Array.isArray(value.runs) && value.runs.length && value.runs.length <= 32)
  const seen = new Set<string>()
  let prev = Infinity
  for (const r of value.runs) {
    fields(r, ['id', 'attempt', 'at'], ['task', 'tests', 'coverage'])
    check(key(r.id) && !seen.has(r.id) && count(r.attempt) && r.attempt > 0 && r.attempt <= 1_000_000)
    check(typeof r.at === 'string' && instant(r.at) && Date.parse(r.at) <= prev)
    prev = Date.parse(r.at)
    seen.add(r.id)
    check(r.task === undefined || (key(r.task) && ids.has(r.task)))
    check(r.tests !== undefined || r.coverage !== undefined)
    if (r.tests !== undefined) {
      fields(r.tests, ['format', 'passed', 'failed', 'skipped'])
      check(r.tests.format === 'junit' || r.tests.format === 'vitest')
      counts(r.tests)
    }
    const c = r.coverage
    if (c === undefined) continue
    fields(c, ['scope', 'files', 'covered', 'total'], ['base', 'uncovered'])
    check(count(c.files) && c.files > 0 && c.files <= 2048)
    check(count(c.covered) && count(c.total) && c.covered <= c.total)
    check(
      (c.scope === 'project' && c.base === undefined) ||
        (c.scope === 'changed' && typeof c.base === 'string' && /^[0-9a-f]{12}$/.test(c.base)),
    )
    if (c.uncovered === undefined) continue
    check(
      Array.isArray(c.uncovered) &&
        c.uncovered.length <= Math.min(20, c.total - c.covered) &&
        new Set(c.uncovered).size === c.uncovered.length,
    )
    for (const path of c.uncovered) {
      check(
        typeof path === 'string' &&
          caption(path) &&
          path.length <= 240 &&
          !path.startsWith('~') &&
          /^[^:\\]+:[1-9][0-9]*$/.test(path),
      )
      check(
        path
          .split(':')[0]
          .split('/')
          .every((part) => part && part !== '.' && part !== '..'),
      )
    }
  }
}

export function readPlan(value: unknown, instant: (s: unknown) => unknown): Plan {
  fields(
    value,
    ['nodes', 'title'],
    [
      'gate',
      'outcome',
      'groups',
      'serial',
      'conflicts',
      'events',
      'omitted',
      'moreProofs',
      'coverage',
      'measurements',
    ],
  )
  check(caption(value.title) && optionalCount(value.omitted) && optionalCount(value.moreProofs))
  check(value.coverage === undefined || ['off', 'required', 'unspecified'].some((s) => s === value.coverage))
  check(Array.isArray(value.nodes) && value.nodes.length && value.nodes.length <= 3000)
  const ids = new Set<string>()
  for (const n of value.nodes) {
    fields(
      n,
      ['id', 'title', 'kind', 'verification', 'execution'],
      [
        'counts',
        'requires',
        'requirements',
        'criteria',
        'evidence',
        'scopes',
        'health',
        'proof',
        'blocked',
        'pause',
      ],
    )
    check(key(n.id) && !ids.has(n.id) && key(n.kind) && caption(n.title))
    ids.add(n.id)
    check(
      ['planned', 'working', 'paused', 'implemented', 'needs-rework', 'superseded'].some(
        (s) => s === n.execution,
      ),
    )
    check(['unverified', 'pending', 'passed', 'failed'].some((s) => s === n.verification))
    check(n.health === undefined || n.health === 'at-risk' || n.health === 'blocked')
    check(n.proof === undefined || n.proof === 'current' || n.proof === 'missing' || n.proof === 'stale')
    check(n.blocked === undefined || typeof n.blocked === 'boolean')
    for (const field of ['requirements', 'criteria', 'evidence', 'scopes'])
      check(!(field in n) || strings(n[field]))
    if (n.requirements !== undefined) check(Array.isArray(n.requirements) && n.requirements.every(key))
    if (n.counts !== undefined)
      check(
        Array.isArray(n.counts) &&
          n.counts.length === 2 &&
          n.counts.every((x) => Number.isSafeInteger(x) && x >= 0) &&
          !n.criteria &&
          !n.evidence &&
          !n.scopes,
      )
    if (n.pause !== undefined) {
      fields(n.pause, ['mode'], ['deadline'])
      check(n.execution === 'paused' && (n.pause.mode === 'hold' || n.pause.mode === 'handoff'))
      check(n.pause.deadline === undefined || instant(n.pause.deadline))
    }
  }
  const refs = (rows: unknown) => Array.isArray(rows) && rows.every((id) => ids.has(id))
  for (const row of value.nodes) check(row.requires === undefined || refs(row.requires))
  for (const id of [value.gate, value.outcome]) check(id === undefined || (key(id) && ids.has(id)))
  check(value.serial === undefined || refs(value.serial))
  check(value.groups === undefined || (Array.isArray(value.groups) && value.groups.every(refs)))
  if (value.gate !== undefined) check(value.nodes.some((n) => n.id === value.gate && n.kind === 'audit'))
  if (value.conflicts !== undefined) {
    check(Array.isArray(value.conflicts))
    for (const c of value.conflicts) {
      fields(c, ['tasks', 'reasons'])
      check(refs(c.tasks) && strings(c.reasons))
    }
  }
  if (value.events !== undefined) {
    check(Array.isArray(value.events) && value.events.length <= 512)
    for (const e of value.events) {
      fields(e, ['type', 'at'], ['node'])
      check(instant(e.at) && key(e.type) && (e.node === undefined || (key(e.node) && ids.has(e.node))))
    }
  }
  if (value.measurements !== undefined) validateMeasurements(value.measurements, ids, instant)
  return value as Plan
}

const executable = new Set(['implementation', 'integration', 'risk-control', 'contract', 'research', 'audit'])

function usageStatus({ metrics: m }: Reading) {
  const hook = m.get('meter.codex')?.value === 1
  const receipts = m.get('meter.receipts')?.value === 1
  const history = Array.from(m).some(([key, metric]) => key.startsWith('history.') && metric.value === 1)
  const measured = m.get('measured_tokens')
  const requests = m.get('requests')?.value
  const n = m.get('receipts')?.value
  const pieces: string[] = []
  const worker = workerUsage(m)
  if (worker) {
    const total = number(m, 'worker.total_tokens')
    const [input, cache, output, reasoning] = [worker.input, worker.cached, worker.output, worker.reasoning]
      .map(value => value.toLocaleString('en-US'))
    pieces.push(t(
      `この計画の Codex 実行 ${worker.turns} ターンで ${total} トークンを計測しました。`,
      `Measured ${total} tokens across ${worker.turns} Codex worker turns in this plan.`,
    ))
    pieces.push(t(
      `入力 ${input}（キャッシュ ${cache} を含む）、出力 ${output}（推論 ${reasoning} を含む）。`,
      `Input ${input} (including ${cache} cached), output ${output} (including ${reasoning} reasoning).`,
    ))
    if (measured?.value != null) pieces.push(t('リクエストの集計と重複する可能性があるため、別に表示します。', 'These counts may overlap with request totals and are shown separately.'))
  } else if (m.get('meter.worker')?.value === 1) {
    pieces.push(t('この計画の Codex 実行からは、まだ使用量が届いていません。', 'No usage has arrived from Codex workers in this plan.'))
  }
  if (measured?.value != null) {
    pieces.push(requests != null
      ? t(`観測した ${requests} 件のリクエストを集計しました。`, `Observed requests counted: ${requests}.`)
      : t('観測したリクエストのみを集計します。', 'Only observed requests are counted.'))
    if (m.get('unassigned_tokens')?.value) pieces.push(t('この計画に結び付かない使用量は未分類です。', 'Usage without a match to this plan stays unassigned.'))
  } else if (hook || history) {
    pieces.push(t('この作業ツリーのリクエスト数はまだ確認できません。', 'No verifiable request counts for this worktree yet.'))
  } else if (!worker) {
    pieces.push(t('リクエスト計測と使用履歴は無効です。', 'Request counting and usage history are off.'))
  }
  if (hook) {
    pieces.push(t('Codex の計測データに接続しました。', 'Connected to the Codex counter directory.'))
    if (!history && measured?.value == null)
      pieces.push(t('Codex の /hooks で Pyramid Monitor の信頼設定を確認し、この作業ツリーでの次のリクエストをお待ちください。', 'Check trust for Pyramid Monitor in Codex /hooks, then wait for the next request in this worktree.'))
  }
  if (receipts) pieces.push(n != null
    ? t(`計画の実行記録を ${n} 件読み込みました。`, `Loaded ${n} plan receipts.`)
    : t('計画の実行記録は有効です。', 'Plan receipts are enabled.'))
  if (measured?.state === 'partial' || m.get('meter.incomplete')?.value === 1)
    pieces.push(t('一部の使用量を確認できませんでした。', 'Some usage could not be verified.'))
  return pieces.join(t('', ' '))
}

export function presentPlan(data: Reading, plan: Plan, branch: string): Snapshot {
  const facts = data.insights!
  const count = (key: string) =>
    data.metrics.get(key)?.state === 'known' ? (data.metrics.get(key)?.value ?? undefined) : undefined
  const items = plan.nodes.map((n) => ({
    id: n.id,
    title: n.title,
    execution: n.execution,
    verification: n.verification,
    kind: n.kind,
    executable: executable.has(n.kind),
    health: n.health,
    proof: n.proof,
    requires: n.requires ?? [],
    criteria: n.counts?.[0] ?? n.criteria?.length ?? 0,
    evidence: n.counts?.[1] ?? n.evidence?.length ?? 0,
  }))
  const byID = new Map(items.map((n) => [n.id, n]))
  const task = (id: string) => ({ id, title: byID.get(id)!.title })
  const progress = {
    primary: items.length,
    executable: items.filter((n) => n.executable).length,
    verified: items.filter((n) => n.verification === 'passed').length,
    implemented: items.filter((n) => n.executable && n.execution === 'implemented').length,
    gates: items.filter((n) => n.kind === 'audit').length,
    passed_gates: items.filter((n) => n.kind === 'audit' && n.verification === 'passed').length,
  }
  for (const [name, total] of Object.entries(progress)) {
    const reported = count(name === 'passed_gates' ? 'recorded_passes' : name)
    check(reported === undefined || reported === total)
  }
  const requirements = new Map<string, { id: string; gate: boolean; work: boolean }>()
  for (const n of plan.nodes)
    for (const id of n.requirements ?? []) {
      const link = requirements.get(id) ?? { id, gate: false, work: false }
      if (n.kind === 'audit') link.gate = true
      else if (executable.has(n.kind)) link.work = true
      requirements.set(id, link)
    }
  const missingLinks = Array.from(requirements.values()).filter((r) => !r.work || !r.gate)
  const events: Activity[] = (plan.events ?? []).map((e) => ({ ...e, node: e.node ?? null }))
  const tasks = new Set(
    items.filter((n) => ['implementation', 'integration', 'risk-control'].includes(n.kind)).map((n) => n.id),
  )
  const first = new Map<string, string>()
  const audits = events.filter((e) => e.type.startsWith('audit.') || e.type === 'task.reopened')
  if (!plan.omitted)
    for (const { type, node } of audits) {
      if (node && tasks.has(node) && !first.has(node) && (type === 'audit.pass' || type === 'audit.fail'))
        first.set(node, type)
    }
  const qa = {
    requirements: requirements.size,
    traced: requirements.size - missingLinks.length,
    missingLinks,
    firstPass: [...first.values()].filter((t) => t === 'audit.pass').length,
    judged: first.size,
    passes: count('passed') ?? audits.filter((e) => e.type === 'audit.pass').length,
    failures: count('failed') ?? audits.filter((e) => e.type === 'audit.fail').length,
    pending: count('pending') ?? audits.filter((e) => e.type === 'audit.pending').length,
    reopens: count('reopened') ?? audits.filter((e) => e.type === 'task.reopened').length,
    coverageGaps: items.filter((n) => n.executable && (!n.criteria || !n.evidence)).map((n) => n.id),
  }
  // The same roles that Pyramid Task gives each kind of work.
  const role = (tasks: string[]) => ({ nodes: tasks.length, tasks })
  const reviewed = new Set(audits.map((e) => e.node))
  const roles = {
    plan: role(items.filter((n) => !n.executable || n.kind === 'contract').map((n) => n.id)),
    execute: role([...tasks]),
    check: role(items.filter((n) => n.kind === 'audit' || reviewed.has(n.id)).map((n) => n.id)),
    advise: role(items.filter((n) => n.kind === 'research').map((n) => n.id)),
  }
  const groups = (plan.groups ?? []).map((g) => g.map(task))
  const locked = plan.nodes
    .filter((n) => n.blocked)
    .map((n) => ({
      ...task(n.id),
      requires: (n.requires ?? []).filter((id) => byID.get(id)?.verification !== 'passed'),
    }))
  const proofs = items.filter((n) => n.proof)
  const proof = (state: string) => proofs.filter((n) => n.proof === state).length
  const evidenceNote = proofs.length
    ? t(
        `証拠 ${proofs.length} 件のうち、有効 ${proof('current')} 件、不足 ${proof('missing')} 件、期限切れ ${proof('stale')} 件。`,
        `Evidence records ${proofs.length} · Current ${proof('current')} · Missing ${proof('missing')} · Stale ${proof('stale')}.`,
      ) + (plan.moreProofs
        ? t(`ほかに ${plan.moreProofs} 件が省略されているため、充足率は計算できません。`, ` Completeness is unknown because ${plan.moreProofs} records were omitted.`)
        : '')
    : t('個別の証拠の状態は提供されていません。', 'No per-item evidence status is available.')
  const minimum = count('threshold_bp')
  const coverage: Coverage | undefined =
    facts.scope && minimum != null && plan.coverage === 'required'
      ? {
          scope: facts.scope === 'project_lines' ? 'project' : 'changed',
          minimum: minimum / 100,
          status:
            !facts.gate || facts.gate === 'disabled' || facts.gate === 'unavailable' ? 'pending' : facts.gate,
          covered: count('covered_lines') ?? null,
          total: count('total_lines') ?? null,
          reason: facts.gate === 'stale' ? 'source_changed' : '',
          uncovered: [],
          tests: count('qa_failed')
            ? 'failed'
            : count('qa_passed') && count('qa_failed') === 0 && count('qa_skipped') === 0
              ? 'passed'
              : 'unknown',
          testsPassed: count('qa_passed'),
          testsTotal:
            count('qa_failed') == null || count('qa_passed') == null
              ? undefined
              : count('qa_failed')! + count('qa_passed')!,
        }
      : undefined
  const host = data.metrics.get('measured_tokens')
  const worker = host?.value == null && workerUsage(data.metrics)
  const reading = worker ? worker.total : host
  const measured = reading?.value
  const estimate = data.metrics.get('estimated_tokens')?.value
  return {
    kind: 'plan',
    planId: facts.plan!,
    commit: facts.commit,
    project: plan.title,
    title: plan.title,
    branch,
    revision: facts.revision!,
    graph: facts.version!,
    lifecycle: facts.lifecycle!,
    checked: Date.parse(data.asOf),
    live: true,
    outcome: plan.outcome ?? null,
    gate: plan.gate ?? null,
    events,
    omitted: plan.omitted ?? 0,
    suggested: groups[0] ?? [],
    otherGroups: groups.slice(1),
    slots: 3,
    conflicts: plan.conflicts ?? [],
    serial: (plan.serial ?? []).map((id) => ({ ...task(id), reasons: [] })),
    blocked: count('blocked') ?? locked.length,
    locked,
    paused: plan.nodes
      .filter((n) => n.execution === 'paused')
      .map((n) => ({
        node: n.id,
        owner: t('情報なし', 'Not provided'),
        detail: n.pause && {
          title: n.title,
          mode: n.pause.mode,
          deadline: n.pause.deadline ?? null,
          step: t('正式な引き継ぎ手順は提供されていません。', 'No formal handoff steps in this snapshot.'),
        },
      })),
    definitions: plan.nodes.map((n) => ({
      id: n.id,
      pending: !!n.counts,
      scopes: n.scopes ?? [],
      criteria: n.criteria ?? [],
      evidence: (n.evidence ?? []).map((title) => ({ title, action: 'unknown', audited: 0 })),
    })),
    monitor: {
      items,
      progress,
      qa,
      roles,
      activity: events.slice(-12).reverse(),
      audits: audits.slice(-6).reverse(),
      workTime: workTime(events, tasks),
    },
    coverage,
    moreProofs: plan.moreProofs,
    evidenceNote,
    measurements: plan.measurements,
    usageNote: usageStatus(data),
    attempts:
      count('attempts.advisor') ??
      facts.series?.find(
        (s) => s.dimension === 'role' && ['advisor', 'advise'].includes(s.label) && !s.partial,
      )?.attempts,
    usage:
      measured != null
        ? (worker ? t('本体 · ', 'Core · ') : '') + (reading?.state === 'partial' ? t('一部 · ', 'Partial · ') : '') + measured.toLocaleString('en-US')
        : estimate != null
          ? '≈ ' + estimate.toLocaleString('en-US')
          : undefined,
    coverageNote:
      plan.coverage === 'off'
        ? t('計画の行カバレッジ基準は無効です。', 'The plan disables the line coverage gate.')
        : plan.coverage === 'unspecified'
          ? t('計画に行カバレッジの基準がありません。', 'No line coverage gate is defined for this plan.')
          : coverage
            ? ''
            : t('カバレッジの対象範囲は不明です。', 'The scope of coverage is unknown.'),
  }
}

// Project an optional inspection only onto the node in the initiating view.
// The worker keeps the cursor and native lookup keys out of the frame.
export function inspectResult(
  x: unknown,
  selection: string,
  plan: Plan,
  instant: (s: unknown) => unknown,
): Inspection {
  const ids = new Set(plan.nodes.map((n) => n.id))
  const ref = (id: unknown) => key(id) && ids.has(id)
  if (selection === 'frontier' || selection === 'locked') {
    fields(x, [], selection === 'locked' ? ['links'] : ['links', 'conflicts'])
    const links = x.links ?? []
    const conflicts = x.conflicts ?? []
    check(Array.isArray(links) && Array.isArray(conflicts))
    for (const link of links) {
      fields(link, ['id', 'values'])
      check(
        ref(link.id) && Array.isArray(link.values) && link.values.every(selection === 'locked' ? ref : key),
      )
    }
    for (const conflict of conflicts) {
      fields(conflict, ['tasks', 'reasons'])
      check(Array.isArray(conflict.tasks) && conflict.tasks.length === 2 && conflict.tasks.every(ref))
      check(Array.isArray(conflict.reasons) && conflict.reasons.every(key))
    }
    return { links, conflicts }
  }
  const [kind, id] = selection.split(':')
  const node = plan.nodes.find((n) => n.id === id)
  check(node)
  if (kind === 'handoff') {
    fields(x, ['step'])
    check(node.pause && typeof x.step === 'string' && caption(x.step))
    return { step: x.step }
  }
  fields(x, ['definition'], ['proofs'])
  const inspected = readPlan(
    { title: plan.title, nodes: plan.nodes.map((n) => (n === node ? x.definition : n)) },
    instant,
  )
  const next = inspected.nodes[plan.nodes.indexOf(node)]
  check(
    kind === 'node' &&
      id === next.id &&
      node.title === next.title &&
      !next.counts &&
      (node.counts?.[0] ?? node.criteria?.length ?? 0) === (next.criteria?.length ?? 0) &&
      (node.counts?.[1] ?? node.evidence?.length ?? 0) === (next.evidence?.length ?? 0),
  )
  const evidence = (next.evidence ?? []).map((title) => ({ title, action: 'unknown', audited: 0 }))
  const proofs = x.proofs ?? []
  check(Array.isArray(proofs))
  const seen = new Set<number>()
  for (const row of proofs) {
    fields(row, ['index', 'action', 'audited'])
    const { index, action, audited } = row
    check(typeof index === 'number' && Number.isSafeInteger(index) && evidence[index] && !seen.has(index))
    check(
      typeof action === 'string' && ['collect', 'refresh', 'reuse', 'unknown', 'blocked'].includes(action),
    )
    check(typeof audited === 'number' && optionalCount(audited))
    seen.add(index)
    evidence[index] = { ...evidence[index], action, audited }
  }
  return { definition: { id, criteria: next.criteria ?? [], scopes: next.scopes ?? [], evidence } }
}
