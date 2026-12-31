import { t } from './i18n.ts'
import type { Reading } from './protocol.ts'
import { number, ratio } from './outcome.ts'
import type { View } from './view.ts'

const percent = (bp: number) => Number((bp / 100).toFixed(2)) + '%'

export function quality({ metrics: m, insights: facts, freshness }: Reading): View | undefined {
  if (!facts && freshness === 'current' && !m.has('coverage_bp')) return
  const gates = {
    disabled: t('カバレッジ基準は未設定', 'No coverage threshold'),
    not_applicable: t('今回は対象外', 'Coverage does not apply'),
    unavailable: t('カバレッジは未確認', 'Coverage unconfirmed'),
    stale: t('カバレッジの再計測が必要', 'Measure coverage again'),
    failed: t('カバレッジ基準に未達', 'Below coverage threshold'),
    passed: t('カバレッジ基準を達成', 'Coverage threshold met'),
  }
  const audits = {
    passed: t('合格', 'Passed'), failed: t('不合格', 'Failed'),
    pending: t('確認待ち', 'Pending'), unavailable: t('不明', 'Unknown'),
  }
  const joint = {
    ...audits, absent: t('未設定', 'Not set'), waiting: t('前提待ち', 'Waiting on tasks'),
  }
  const gaps = {
    failed: t('対象タスクでテストされていない分岐を確認してください。', 'Check untested branches in the affected tasks.'),
    stale: t('ソースが変更されたため、過去の結果では今回の検収を判断できません。', 'The source changed. Earlier results cannot confirm acceptance now.'),
    disabled: t('この計画ではカバレッジ基準を設けていません。', 'This plan has no required coverage threshold.'),
    not_applicable: t('今回はカバレッジの確認が不要です。', 'This run does not require a coverage check.'),
    unavailable: t('現在のスナップショットにカバレッジの判定がありません。', 'The current snapshot has no coverage verdict.'),
    passed: t('この判定は今回のカバレッジ確認にのみ適用されます。', 'This verdict applies only to this coverage check.'),
  }
  const current = freshness === 'current'
  const d = current ? facts ?? {} : {}
  const gate = freshness === 'stale' ? 'stale' : d.gate ?? 'unavailable'
  const incompleteHistory = (m.get('missing_versions')?.value ?? 0) > 0
  const n = (key: string) => number(m, key)
  const bp = (key: string) => {
    const v = m.get(key)
    return v?.state === 'known' && v.value != null && v.value <= 10000 ? v.value : undefined
  }
  const extent = d.scope === 'changed_lines' ? t('変更行', 'Changed lines')
    : d.scope === 'project_lines' ? t('プロジェクト全体', 'Entire project') : t('範囲不明', 'Unknown scope')
  const threshold = bp('threshold_bp')
  const observed = bp('coverage_bp')
  const proof = d.proof ?? t('参照なし', 'No reference')
  const state = d.joint ?? 'unavailable'
  const audit = audits[d.audit ?? 'unavailable']
  const target = threshold == null ? t('指定なし', 'Not specified') : percent(threshold)
  const progress = (label: string, key: string) => {
    const value = bp(key)
    return { label, value: value == null ? t('不明', 'Unknown') : percent(value), percent: value == null ? undefined : value / 100 }
  }
  // The plan view omits absent observations. Keep explicit zeroes and pending verdicts.
  const results = [
    [t('成功', 'Passed'), 'qa_passed'], [t('失敗', 'Failed'), 'qa_failed'], [t('スキップ', 'Skipped'), 'qa_skipped'],
  ]
  const tests: [string, string][] = results.map(([label, key]) => [label, n(key)])
  const states = [
    [t('結果', 'Results'), d.returned === 'received' ? t('受信済み', 'Received')
      : d.returned === 'pending' ? t('待機中', 'Pending') : t('不明', 'Unknown'), d.returned],
    [t('実装済み', 'Implemented'), n('implemented'), undefined],
    [t('独立検証', 'Independent review'), audits[d.verification ?? 'unavailable'], d.verification],
    [t('合同検収', 'Joint acceptance'), joint[state], state],
  ] as const
  const steps: [string, string][] = states.map(([label, value]) => [label, value])
  return {
    caption: gate === 'stale' ? t('過去のデータ', 'Historical data') : t('行カバレッジ', 'Line coverage') + ' · ' + extent,
    headline: gates[gate], marker: d.affected,
    note: state === 'waiting' ? t('前提タスクが完了するまで合同検収は保留です。', 'Joint acceptance is waiting for prerequisite tasks.')
      : state === 'failed' ? t('合同検収は不合格です。現在の証拠を確認してください。', 'Joint acceptance failed. Check the current evidence.') : gaps[gate],
    emphasis: ['failed', 'stale', 'unavailable'].includes(gate) || ['failed','waiting'].includes(state) ? 'attention' : 'normal',
    quality: {
      gate, percent: observed == null ? '—' : percent(observed), bp: observed, target: threshold,
      threshold: gate === 'disabled' ? t('無効', 'Disabled') : gate === 'not_applicable' ? t('対象外', 'Not applicable') : target,
      lines: n('covered_lines') + ' / ' + n('total_lines'),
      tests, steps,
      knownTests: tests.filter((_, i) => current && m.get(results[i][1])?.value != null),
      knownSteps: steps.filter((_, i) => states[i][2] != null && states[i][2] !== 'unavailable'),
    },
    section: t('検収の証拠', 'Acceptance evidence'),
    rows: [ratio(m, t('検収条件を定義済み', 'Acceptance criteria defined'), 'declared','executable','criteria_bp'),
      progress(t('要件の追跡', 'Requirements traced'), 'tracing_bp'),
      progress(t('検収証拠の充足率', 'Evidence completeness'), 'evidence_bp')],
    disclosures: [
      { key:'evidence', title:t('現在の候補と不足項目', 'Current candidate and gaps'), hint:proof, lines:[
        [t('対象タスク', 'Affected task'),d.affected ?? t('指定なし', 'Not specified')],
        [t('証拠の参照先', 'Evidence reference'),proof], [t('現在の Git', 'Current Git commit'),d.commit ?? t('不明', 'Unknown')],
        [t('証拠の有効性', 'Evidence freshness'), gate === 'stale' ? t('期限切れ', 'Stale') : d.proof ? t('参照先で確認', 'See reference') : t('不明', 'Unknown')],
        [t('対象範囲', 'Scope'),extent], [t('カバレッジ基準', 'Coverage threshold'),gate === 'disabled' ? t('無効', 'Disabled') : target],
        [t('確認事項', 'Check'),gaps[gate]],
      ] },
      { key:'audit', title:t('監査履歴', 'Audit history'), hint:(incompleteHistory ? t('表示可能な最新結果', 'Latest visible') : t('最新', 'Latest')) + ' · ' + audit, lines:[
        [t('合格', 'Passed'),n('passed')],[t('不合格', 'Failed'),n('failed')],[t('確認待ち', 'Pending'),n('pending')],
        [t('再開', 'Reopened'),n('reopened')],
        ...(incompleteHistory ? [[t('欠落バージョン', 'Missing versions'),n('missing_versions')] as [string,string]] : []),
        [t('判定の範囲', 'Verdict scope'),t('各監査時点の判定です。今回の合同検収には別途確認が必要です。', 'Each verdict covers its own audit. Joint acceptance needs a separate review.')],
      ] },
    ],
  }
}
