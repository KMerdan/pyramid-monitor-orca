import { locale, t } from './i18n.ts'
import type { Dimension, Series } from './insights.ts'
import type { Reading } from './protocol.ts'
import { number, workerUsage } from './outcome.ts'
import type { Bar, View } from './view.ts'

function titles(dimension: Dimension): Record<string, string> {
  if (dimension === 'phase') return {
    plan: t('計画', 'Planning'),
    execute: t('実装', 'Implementation'),
    test: t('テスト', 'Testing'),
    audit: t('監査', 'Audit'),
    advise: t('助言', 'Advice'),
  }
  const role = {
    plan: t('計画', 'Planner'),
    execute: t('実装', 'Implementer'),
    check: t('検証', 'Verifier'),
    advise: t('助言', 'Advisor'),
  }
  return {
    ...role, planner: role.plan, executor: role.execute, tester: role.check, advisor: role.advise,
    auditor: t('独立検証', 'Independent review'),
  }
}
const format = (x: number) => x.toLocaleString(locale())
const headline = (x: number) =>
  x < 10_000_000
    ? format(x)
    : t('約', 'About ') + new Intl.NumberFormat(locale(), { notation: 'compact', maximumSignificantDigits: 4 }).format(x)

// Metric keys are never rendered directly. Private endpoints, unexpected
// models and free text cannot become a chart label.
const providers = { codex: 'Codex', claude: 'Claude Code', opencode: 'OpenCode' }
const families = () => ({
  'gpt-5-codex': 'GPT-5 Codex',
  'gpt-5': 'GPT-5',
  'gpt-4': 'GPT-4',
  'claude-opus': 'Opus',
  'claude-sonnet': 'Sonnet',
  'claude-haiku': 'Haiku',
  gemini: 'Gemini',
  deepseek: 'DeepSeek',
  qwen: 'Qwen',
  other: t('その他', 'Other'),
  unknown: t('不明', 'Unknown'),
})

function measuredGroup(data: Reading, prefix: string, names: Record<string, string>) {
  const bars: Bar[] = []
  for (const [key, title] of Object.entries(names)) {
    const m = data.metrics.get(prefix + '.' + key)
    if (m?.value != null) bars.push({ key, title, measured: m.value, measuredPartial: m.state === 'partial' })
  }
  bars.sort((a, b) => b.measured! - a.measured!)
  return { bars, lead: bars[0]?.key }
}

function build(dimension: Dimension, data: Reading) {
  const { metrics: m, insights: facts } = data
  const rows = facts?.series?.filter((s) => s.dimension === dimension) ?? []
  const names = titles(dimension)
  const keys = Object.keys(names)
  const named = rows.filter((r) => r.label !== 'unclassified')
  const labels =
    dimension === 'phase'
      ? keys
      : dimension === 'role'
        ? keys.filter((key) =>
            named.length
              ? named.some((s) => s.label === key)
              : ['plan', 'execute', 'check', 'advise'].includes(key),
          )
        : named.map((s) => s.label)
  function bar(label: string): Bar {
    const row: Partial<Series> = rows.find((s) => s.label === label) ?? {}
    const isUnknown = label === 'unclassified'
    const suffix = dimension === 'phase' ? '.' + label : '.role.' + label
    const measured = isUnknown || dimension === 'session' ? undefined : m.get('measured_tokens' + suffix)
    const estimated = isUnknown || dimension === 'session' ? undefined : m.get('estimated_tokens' + suffix)
    const outcome =
      row.samples && row.successes != null
        ? row.successes + ' / ' + row.samples + (row.partial ? t('（一部）', ' (partial)') : '')
        : undefined
    const title = isUnknown
      ? t('未分類', 'Unassigned')
      : dimension === 'session'
        ? t('セッション ', 'Session ') + label
        : names[label]
    return {
      key: label,
      title,
      ...(dimension !== 'session' && !isUnknown
        ? {
            persona: (
              {
                plan: 'plan',
                planner: 'plan',
                execute: 'execute',
                executor: 'execute',
                check: 'check',
                tester: 'check',
                test: 'check',
                audit: 'check',
                auditor: 'check',
                advise: 'advise',
                advisor: 'advise',
              } as Record<string, Bar['persona']>
            )[label],
          }
        : {}),
      partial: row.partial,
      measured: row.measured ?? measured?.value ?? undefined,
      estimate: row.estimated ?? estimated?.value ?? undefined,
      measuredPartial: row.partial || measured?.state === 'partial',
      estimatePartial: row.estimatePartial || estimated?.state === 'partial',
      document: row.document,
      requests: row.requests,
      retries: row.retries,
      attempts: row.attempts,
      success: outcome,
      omitted: row.omitted,
    }
  }
  const bars = labels.map(bar)
  const unknown = rows.some((s) => s.label === 'unclassified') ? bar('unclassified') : undefined
  // Rank only like-for-like amounts. Never aggregate across evidence sources.
  const high = (k: 'measured' | 'estimate') =>
    bars.filter((b) => (b[k] ?? 0) > 0).sort((a, b) => b[k]! - a[k]!)[0]
  const lead = high('measured') ?? high('estimate')
  return { bars, unknown, lead: lead?.key }
}

export function performanceView(data: Reading): View | undefined {
  const { metrics: m, insights: facts, freshness } = data
  if (!facts && !m.has('measured_tokens.plan') && !m.has('requests') && !m.has('pyramid_tokens') && !m.has('worker.total_tokens')) return
  const phases = build('phase', data)
  const n = (k: string) => number(m, k)
  const host = m.get('measured_tokens')
  const worker = workerUsage(m)
  const fallback = host?.value == null && worker
  const measured = fallback ? fallback.total : host
  const tokens = (key: string) => n((fallback ? 'worker.' : '') + key)
  const estimate = m.get('estimated_tokens')
  const primary = measured?.value != null ? measured : estimate
  const mark = measured?.value != null ? t('実測', 'Measured') : estimate?.value != null ? t('推定', 'Estimated') : t('使用量不明', 'Unknown usage')
  const main = primary?.value
  const top = phases.bars.find((b) => b.key === phases.lead)
  const topValue = measured?.value != null ? top?.measured : top?.estimate
  const partial = primary?.state === 'partial'
  const attribution = n('unassigned_tokens')
  const total = host?.value
  const linked = m.get('pyramid_tokens')?.value
  const rest = m.get('unassigned_tokens')?.value
  // Only show a partition confirmed by the daemon. Older responses can
  // still carry measured amounts without the current-plan subtotal.
  const split =
    total != null && linked != null && rest != null && linked + rest === total
      ? { total, linked, rest }
      : undefined
  const provider = fallback
    ? { bars: [{ key: 'codex', title: 'Codex', measured: fallback.total.value!, measuredPartial: partial }], lead: 'codex' }
    : measuredGroup(data, 'provider', providers)
  const model = measuredGroup(data, 'model', families())
  const sources: [string, string][] = []
  const history = Object.entries(providers)
    .filter(([key]) => m.get('history.' + key)?.value === 1)
    .map(([, title]) => title)
  const hook = m.get('meter.codex')?.value === 1
  const receipts = m.get('meter.receipts')?.value === 1
  const incomplete = m.get('meter.incomplete')?.value === 1
  const disabled = t('無効', 'Disabled')
  const workerLabel = t('この計画の Codex 実行', 'Codex workers for this plan')
  const requests = m.get('requests')?.value
  const turns = worker ? n('worker.turns') + t(' ターン', worker.turns === 1 ? ' turn' : ' turns') : undefined
  if (history.length || hook || receipts) {
    sources.push(
      [t('セッション履歴', 'Session history'), history.join(' · ') || disabled],
      [t('リクエスト集計', 'Request counts'), hook ? t('Codex の集計を選択済み', 'Codex counts selected') : disabled],
      [t('計画の実行記録', 'Plan receipts'), receipts ? t('有効', 'Enabled') : disabled],
    )
    if (incomplete) sources.push([t('一部の記録を除外', 'Some records excluded'), t('読み取りに失敗した記録や競合があります', 'Some records were unreadable or conflicted')])
  }
  if (worker) {
    sources.push([workerLabel, n('worker.total_tokens') + t(' トークン', worker.total.value === 1 ? ' token' : ' tokens') + ' · ' + turns])
    sources.push([t('集計範囲', 'Scope'), fallback ? t('この計画で計測した実行ターンのみ', 'Only measured worker turns in this plan')
      : t('リクエスト集計と重複する可能性があるため、合計には加えません', 'Shown separately to avoid counting requests twice')])
  } else if (m.get('meter.worker')?.value === 1) {
    sources.push([workerLabel, t('実行時の使用量はまだ届いていません', 'No worker usage received yet')])
  }
  if (hook && host?.value == null && !history.length)
    sources.push([t('通常のチャット', 'Regular chats'), t('Codex の /hooks で Pyramid Monitor の信頼設定を確認し、新しいリクエストをお待ちください。', 'Check Pyramid Monitor trust in Codex /hooks and wait for a new request.')])
  const scope = fallback ? t('この計画の Codex 実測値', 'Measured Codex usage for this plan')
    : hook && !history.length ? t('Codex リクエストの実測値', 'Measured Codex requests') : t('作業ツリーの実測値', 'Measured worktree usage')
  const lead =
    top && topValue != null && topValue > 0
      ? t(top.title + 'の' + mark + '値が最大', 'Highest ' + mark.toLowerCase() + ' usage in ' + top.title) + ' · ' + headline(topValue)
      : t('比較できる段階はまだありません', 'No comparable phases yet')
  return {
    caption:
      freshness !== 'current'
        ? t('過去の使用量', 'Historical usage') + ' · ' + mark
        : main == null
          ? t('未計測', 'Not measured')
          : (measured?.value == null ? t('推定使用量', 'Estimated usage') : scope) + (partial ? t(' · 一部', ' · Partial') : ''),
    marker: fallback ? turns : requests == null ? undefined : n('requests') + t(' リクエスト', requests === 1 ? ' request' : ' requests'),
    headline: main == null ? t('トークン数は不明', 'Unknown token count') : headline(main) + t(' トークン', main === 1 ? ' token' : ' tokens'),
    note: fallback
      ? t('この計画で計測した実行ターンのみを集計しています。', 'Only measured worker turns in this plan are included.')
      : main == null && incomplete
        ? t('一部の記録を読み取れません。集計元を確認してください。', 'Some records are missing. Check the usage sources.')
        : split
          ? split.linked === 0 && split.total > 0
            ? sources.length && !receipts
              ? t('計画の実行記録が無効なため、段階別に集計できません。', 'Plan receipts are disabled. No phase breakdown is available.')
              : t('計測済みですが、現在の計画と照合できていません。', 'Measured usage has no match to this plan yet.')
            : split.total === 0
              ? t('観測したリクエストの使用量はゼロです。', 'Observed requests used zero tokens.')
              : lead
          : lead + (rest == null ? '' : t(' · 未分類 ', ' · Unassigned ') + attribution),
    emphasis: 'normal',
    section: t('使用量の内訳', 'Usage breakdown'),
    rows: [],
    performance: {
      provider,
      model,
      split,
      phase: phases,
      role: build('role', data),
      session: build('session', data),
      hidden: facts?.hiddenSessions,
      estimated: estimate?.value == null ? undefined : n('estimated_tokens'),
      measured: measured?.value == null ? undefined : fallback ? n('worker.total_tokens') : n('measured_tokens'),
    },
    disclosures: [
      {
        key: 'sources',
        title: t('使用量の集計元', 'Usage sources'),
        hint: t('集計範囲を確認', 'View scope'),
        lines: [
          ...sources,
          ...(split
            ? ([
                [t('対象範囲', 'Scope'), t('現在の作業ツリーで観測したリクエスト', 'Requests observed in this worktree')],
                ['Pyramid', t('現在の計画にのみ一致する実測値', 'Measured usage matched only to this plan')],
                [t('未分類', 'Unassigned'), t('通常のチャット、または計画を特定できないリクエスト', 'Regular chats or requests without a unique match')],
              ] as [string, string][])
            : []),
          [worker ? t('リクエストの実測トークン', 'Measured request tokens') : t('実測トークン', 'Measured tokens'), n('measured_tokens')],
          [t('推定トークン', 'Estimated tokens'), n('estimated_tokens')],
          [t('文書量', 'Document size'), n('document_tokens')],
          [t('未分類の実測値', 'Unassigned measured usage'), attribution],
          ...(m.has('unassigned_tokens.shared_turn')
            ? [[t('共有ターン', 'Shared turns'), n('unassigned_tokens.shared_turn')] as [string, string]]
            : []),
          ...(m.has('unassigned_tokens.foreign_plan')
            ? [[t('他の計画に関連', 'Linked to other plans'), n('unassigned_tokens.foreign_plan')] as [string, string]]
            : []),
          [t('集計方法', 'Counting method'), t('実測値、推定値、文書量は別々に集計します。未分類の実測値は実測合計に含まれます。', 'Measured, estimated and document counts are separate. Measured totals include unassigned usage.')],
        ],
      },
      {
        key: 'tokens',
        title: fallback ? t('この計画の実行時の入出力', 'Worker input and output for this plan') : t('入力と出力', 'Input and output'),
        hint: t('キャッシュと推論', 'Cache and reasoning'),
        lines: [
          [t('入力', 'Input'), tokens('input_tokens')],
          [t('うちキャッシュ読込', 'Of which cached'), tokens('cached_input_tokens')],
          [t('出力', 'Output'), tokens('output_tokens')],
          [t('うち推論', 'Of which reasoning'), tokens('reasoning_output_tokens')],
          [t('集計方法', 'Counting method'), t('入力はキャッシュ読み込み分を、出力は推論分を含みます。不明は記録がないことを示します。', 'Input includes cache reads. Output includes reasoning. Unknown means the record is missing.')],
        ],
      },
      {
        key: 'sampling',
        title: t('効率とサンプル数', 'Performance and samples'),
        hint: t('再試行 ', 'Retries ') + n('retries'),
        lines: [
          [t('リクエスト', 'Requests'), n('requests')],
          [t('会話ターン', 'Chat turns'), n('turns')],
          [t('再試行', 'Retries'), n('retries')],
          [t('タスク', 'Tasks'), n('usage_tasks')],
          [t('実行記録', 'Receipts'), n('receipts')],
          [t('自動チェック', 'Automated checks'), n('automated_checks')],
          [t('独立検証', 'Independent review'), t('役割が明示された結果のみを表示します。自動チェックはモデル呼び出しを意味しません。', 'Only explicit role outcomes are shown. An automated check alone does not confirm a model call.')],
          [t('モデル処理時間（ミリ秒）', 'Model time (ms)'), n('model_ms')],
          [t('タスク経過時間（ミリ秒）', 'Task time (ms)'), n('wall_ms')],
        ],
      },
    ],
  }
}
