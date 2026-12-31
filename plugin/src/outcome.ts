import { locale, t } from './i18n.ts'
import type { Details } from './insights.ts'
import type { Metric, Reading } from './protocol.ts'
import type { Disclosure, DisplayRow, View } from './view.ts'

type Metrics = Map<string, Metric>
// A worker subtotal has no request identifiers. Keep it separate even if
// the host happened to observe every one of those same turns.
export function workerUsage(m: Metrics) {
  const total = m.get('worker.total_tokens')
  const n = (key: string) => m.get('worker.' + key)?.value
  const turns = n('turns')
  const input = n('input_tokens')
  const output = n('output_tokens')
  const cached = n('cached_input_tokens')
  const reasoning = n('reasoning_output_tokens')
  if (total?.value == null || turns == null || turns < 1 || turns > 4096 ||
      input == null || output == null || input + output !== total.value ||
      cached == null || cached > input || reasoning == null || reasoning > output) return
  return { total, turns, input, output, cached, reasoning }
}

export function number(m: Metrics, key: string) {
  const v = m.get(key)
  return v?.value == null ? t('不明', 'Unknown')
    : v.value.toLocaleString(locale()) + (v.state === 'partial' ? t('（一部）', ' (partial)') : '')
}

export function ratio(m: Metrics, label: string, done: string, total: string, rate?: string): DisplayRow {
  const denom = m.get(total)?.value
  const n = m.get(done)?.value
  const bp = rate ? m.get(rate)?.value : undefined
  return { label, value: n == null || denom == null ? number(m, done) : number(m, done) + ' / ' + number(m, total),
    percent: n != null && denom && n <= denom ? (bp == null ? 100 * n / denom : bp / 100) : undefined }
}

function utc(at: string, year = false) {
  return new Date(at).toLocaleString(locale(), {
    timeZone: 'UTC', year: year ? 'numeric' : undefined, month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  })
}

function history(d: Details, missing: number): Disclosure {
  const events = {
    'plan.created': t('計画を作成', 'Plan created'), 'plan.replanned': t('再計画', 'Plan revised'),
    'plan.restored': t('計画を復元', 'Plan restored'), 'plan.completed': t('計画が完了', 'Plan completed'),
    'plan.archived': t('計画をアーカイブ', 'Plan archived'), 'task.implemented': t('実装を提出', 'Implementation submitted'),
    'task.taken': t('作業開始', 'Task started'), 'task.paused': t('一時停止', 'Task paused'),
    'task.resumed': t('作業再開', 'Task resumed'), 'task.reopened': t('再オープン', 'Task reopened'),
    'task.blocked': t('ブロック発生', 'Task blocked'), 'audit.pending': t('監査待ち', 'Audit pending'),
    'audit.pass': t('監査合格', 'Audit passed'), 'audit.fail': t('監査不合格', 'Audit failed'),
  }
  const lines: [string, string][] = (d.events ?? []).map(e =>
    [utc(e.at), [events[e.kind], e.task].filter(Boolean).join(' · ')])
  return {
    key: 'history', title: missing ? t('表示可能な最近のイベント', 'Recent visible events') : t('最近のイベント', 'Recent events'),
    hint: lines.length ? lines.length + t('件 · UTC', lines.length === 1 ? ' event · UTC' : ' events · UTC') : t('記録なし', 'No records'),
    lines: lines.length ? lines : [[t('イベント', 'Events'), t('表示できる記録はありません', 'No records to show')]],
  }
}

export function outcome({ insights: d, metrics: m, freshness }: Reading): View | undefined {
  if (!d?.plan || freshness !== 'current') return
  const action = d.action ?? 'waiting'
  const n = (k: string) => number(m,k)
  const missing = m.get('missing_versions')?.value ?? 0
  const target = d.task ?? t('タスク指定なし', 'No task selected')
  const unknown = t('不明', 'Unknown')
  const implementation = t('実装', 'Implementation')
  const actions = {
    batch: [t('並列実行の準備完了', 'Ready in parallel'), t('並列実行できます', 'Run tasks in parallel'), implementation],
    serial: [t('次の作業', 'Next step'), t('順番に実行', 'Run in sequence'), implementation],
    working: [t('作業中', 'In progress'), t('タスクの結果待ち', 'Waiting for task results'), implementation],
    resolve: [t('要対応', 'Action needed'), t('ブロックを解消', 'Unblock the task'), implementation],
    paused: [t('一時停止中', 'Paused'), t('引き継ぎ条件を確認', 'Check handoff conditions'), implementation],
    resume: [t('ソース確認済み', 'Source verified'), t('再開の手順を確認', 'Review how to resume'), implementation],
    review: [t('レビュー可能', 'Ready for review'), t('提出された証拠を確認', 'Review submitted evidence'), t('監査', 'Audit')],
    close: [t('完了準備', 'Closing'), t('納品条件を確認', 'Check delivery requirements'), t('検収', 'Acceptance')],
    complete: [t('完了', 'Complete'), t('計画が完了しました', 'Plan completed'), t('完了', 'Complete')],
    archived: [t('アーカイブ済み', 'Archived'), t('アーカイブを確認', 'Review the archive'), t('アーカイブ', 'Archive')],
    waiting: [t('待機中', 'Waiting'), t('前提条件を確認', 'Check prerequisites'), t('待機', 'Waiting')],
  }
  const [caption, headline, current] = actions[action]
  const blockers = {
    conflict: t('書き込み範囲が競合しています。推奨されたグループに分けて実行してください。', 'Write scopes overlap. Run the suggested groups separately.'),
    prerequisite: t('前提タスクが未完了です。依存関係を確認してください。', 'Prerequisites are incomplete. Check the dependencies.'),
    capacity: t('並列実行の上限に達しました。空きが出るまでお待ちください。', 'All workers are busy. Wait for a slot to open.'),
    blocked: t('開発セッションでこのタスクが進められない原因を確認してください。', 'Check the development session for the cause of this block.'),
    unknown: t('ブロックの原因は不明です。', 'The cause of the block is unknown.'),
  }
  const blocker = d.blocker ? blockers[d.blocker] : undefined
  const reason = blocker ?? ({
    batch: t('このグループでは' + n('batch_size') + '件を並列実行できます。', 'Tasks ready to run in parallel · ' + n('batch_size')),
    serial: t('推奨順にタスクを一つずつ進めてください。', 'Follow the suggested order, one task at a time.'),
    resume: t('現在のソースを確認済みです。再開の手順を確認してください。', 'The source is verified. Review the suggested steps to resume.'),
    paused: t('引き継ぎ記録は参考情報です。再開前に現在のソースを確認してください。', 'The handoff is for reference. Verify the current source before resuming.'),
    review: t('監査を開始できます。', 'The runtime confirmed that the audit can start.'),
    working: t(n('working') + '件が実行中です。結果をお待ちください。', 'Waiting for results. Tasks in progress · ' + n('working')),
    complete: t('実行環境で完了を確認しました。', 'The runtime confirmed completion.'),
    archived: t('アーカイブ済みのため、実行待ちのタスクはありません。', 'This plan is archived with no tasks waiting to run.'),
    close: t('計画を完了する準備が整いました。', 'The runtime confirmed the plan can be closed.'),
    waiting: t('現在、推奨できるタスクはありません。', 'No recommended task is confirmed yet.'),
    resolve: t('開発セッションでブロックの原因を確認してください。', 'Check the development session for the cause of the block.'),
  })[action]
  const disclosures: Disclosure[] = [{
    key: 'frontier', title: t('依存関係と実行順', 'Dependencies and scheduling'),
    hint: d.blocker ? t('要対応', 'Action needed') : t('準備完了 ', 'Ready ') + n('ready'),
    lines: [[t('推奨タスク', 'Recommended task'), target], [t('準備完了 / 一時停止', 'Ready / paused'), n('ready') + ' / ' + n('paused')],
      [t('ブロック / 競合', 'Blocked / conflicts'), n('blocked') + ' / ' + n('conflicts')],
      ...(m.has('holds') ? [[t('明示的な保留', 'Explicit holds'), n('holds')] as [string, string]] : []),
      [t('関連タスク', 'Related task'), d.related ?? t('指定なし', 'Not provided')],
      [t('推奨事項', 'Runtime guidance'), reason]],
  }]
  if (d.savedTask || d.handoff || d.checkpoint || action === 'resume' || action === 'paused') {
    const source = { current: t('確認済み', 'Verified'), stale: t('ソース変更あり', 'Source changed'), unknown: t('未確認', 'Not checked') }
    const savedNext = { resume: t('作業を再開', 'Resume'), verify: t('証拠を確認', 'Verify evidence'),
      resolve: t('ブロックを解消', 'Resolve block'), review: t('レビュー', 'Review') }
    const owners = { planner: t('計画', 'Planner'), executor: t('実装', 'Implementer'), tester: t('検証', 'Verifier'),
      advisor: t('助言', 'Advisor'), auditor: t('独立検証', 'Independent review') }
    const lines: [string,string][] = [
      [t('以前のタスク', 'Previous task'), d.savedTask ?? unknown],
      [t('チェックポイント / 引き継ぎ', 'Checkpoints / handoffs'), (d.checkpoint ?? unknown) + ' / ' + (d.handoff ?? unknown)],
      [t('保存された次の作業', 'Saved next step'), d.savedNext ? savedNext[d.savedNext] : t('指定なし', 'Not provided')],
    ]
    if (d.owner) lines.push([t('許可された役割', 'Authorized role'), owners[d.owner]])
    if (d.deadline) lines.push([t('期限 · UTC', 'Deadline · UTC'), utc(d.deadline, true)])
    lines.push([t('現在のソース', 'Current source'), source[d.sourceCheck ?? 'unknown']])
    disclosures.push({ key: 'saved', title: t('過去の引き継ぎ', 'Previous handoff'), hint: source[d.sourceCheck ?? 'unknown'], lines })
  }
  const joint = {
    waiting: t('前提タスク待ち', 'Waiting for prerequisites'), passed: t('合格', 'Passed'), failed: t('不合格', 'Failed'),
    absent: t('未設定', 'Not set'), unavailable: unknown,
  }
  disclosures.push({
    key: 'revision', title: t('バージョンと監査', 'Versions and audit'), hint: d.commit?.slice(0,8) ?? t('コミット不明', 'Unknown commit'),
    lines: [[t('計画の改訂', 'Plan revision'), d.revision ? 'R' + d.revision : unknown],
      [t('グラフのバージョン', 'Graph version'), String(d.version ?? unknown)],
      ['Git HEAD', d.commit ?? unknown],
      [t('今回のレビュー', 'Current review'), d.review === 'ready' ? t('開始可能', 'Ready') : d.review === 'waiting' ? t('条件待ち', 'Waiting') : unknown],
      ...(missing ? [[t('欠落バージョン', 'Missing versions'), n('missing_versions')] as [string, string]] : []),
      [t('過去の合格 / 不合格', 'Past passes / failures'), n('passed') + ' / ' + n('failed')],
      [t('合同検収', 'Joint acceptance'), joint[d.joint ?? 'unavailable']]],
  }, history(d, missing))
  return {
    caption, headline: action === 'resolve' && d.blocker === 'prerequisite' && d.related
      ? t('先に ' + d.related + ' を完了', 'Complete ' + d.related + ' first')
      : action === 'resolve' && d.blocker === 'prerequisite' ? t('前提条件を確認', 'Check prerequisites') : headline,
    note: reason, marker: d.task,
    emphasis: d.blocker || ['resume', 'paused', 'resolve'].includes(action) ? 'attention' : 'normal',
    section: d.outcome ? t('目標 ', 'Goal ') + d.outcome : t('納品の進捗', 'Delivery progress'), rows: [
      ratio(m, t('ゲートの記録', 'Gate records'), 'recorded_passes', 'gates'),
      ratio(m, t('検証済み', 'Verified'), 'verified', 'primary', 'verification_bp'),
      ratio(m, t('実装済み', 'Implemented'), 'implemented', 'executable', 'implementation_bp'),
    ],
    workflow: { current, summary: d.revision ? 'R' + d.revision : t('改訂番号不明', 'Unknown revision') },
    disclosures,
  }
}
