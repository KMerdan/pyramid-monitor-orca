import assert from 'node:assert/strict'
import { readFileSync, readdirSync, lstatSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import ts from 'typescript'
import { bridge } from './bridge.mjs'

const runtime = [
  'src/i18n.ts',
  'src/plan-types.ts',
  'src/plan.ts',
  'src/plan-panel.ts',
  'src/plan.css',
  'src/workflow.ts',
  'src/summary.ts',
  'src/analytics.ts',
  'src/measurements.ts',
  'src/activity.ts',
  'src/indicators.ts',
  'src/coverage.ts',
  'src/markup.ts',
  'NOTICE', 'src/insights.ts', 'src/outcome.ts', 'src/quality.ts', 'src/quality-panel.ts', 'src/performance.ts', 'src/chart.ts', 'src/art.ts', 'src/report.ts', 'src/report-panel.ts', 'src/panel.css',
  'src/panel.html', 'src/panel.ts', 'src/view.ts', 'src/worker.ts',
  'src/monitor.ts', 'src/presentation.ts', 'src/protocol.ts', 'src/registration.ts', 'src/wire.ts',
]

test('published artifact has only reviewed assets and no private or development markers', () => {
  const entries = readdirSync('dist', { recursive: true })
  const files = ['LICENSE', 'orca-plugin.json', ...runtime.map(file => 'plugin/' + file)]
  const assets = ['icon', 'cover', 'panels-en', 'panels-ja', 'details'].map(name => 'marketplace/' + name + '.png')
  assert.deepEqual(entries.sort(), [...files, ...assets, 'plugin', 'plugin/src', 'marketplace', 'README.md'].sort())
  assert.deepEqual(readFileSync('dist/README.md'), readFileSync('marketplace/README.md'))
  for (const asset of assets) {
    assert.deepEqual(readFileSync(join('dist', asset)), readFileSync(asset))
  }
  for (const file of files) {
    const output = join('dist', file)
    assert.ok(lstatSync(output).isFile())
    const contents = readFileSync(output, 'utf8')
    assert.equal(contents, readFileSync(file, 'utf8'))
    assert.doesNotMatch(contents, /\/Users\/|\/home\/|\/tmp\/|[A-Z]:\\|CODEX_HOME|ORCA_AGENT_|\.pyramid(?!-monitor)|hooks\.json|model-runs|node_modules|\.orca\/|dev\/|模拟数据|サンプルデータ|Offline preview|demo\/refunds|fixture|simulated|python|sqlite/i)
    if (!file.endsWith('.ts')) continue
    const { importedFiles, referencedFiles, typeReferenceDirectives } = ts.preProcessFile(contents, true, true)
    const imports = [...importedFiles, ...referencedFiles, ...typeReferenceDirectives]
    for (const { fileName } of imports) {
      const allowed = {
        'src/i18n.ts': [],
        'src/plan-types.ts': [],
        'src/plan.ts': ['./i18n.ts', './indicators.ts', './outcome.ts', './plan-types.ts', './protocol.ts', './wire.ts'],
        'src/plan-panel.ts': ['./i18n.ts', './activity.ts', './analytics.ts', './art.ts', './chart.ts', './markup.ts', './plan-types.ts', './view.ts', './workflow.ts'],
        'src/measurements.ts': ['./i18n.ts', './markup.ts', './plan-types.ts'],
        'src/workflow.ts': ['./i18n.ts', './measurements.ts', './activity.ts', './art.ts', './coverage.ts', './indicators.ts', './markup.ts', './plan-types.ts', './summary.ts'],
        'src/summary.ts': ['./i18n.ts', './coverage.ts', './indicators.ts', './markup.ts', './plan-types.ts'],
        'src/analytics.ts': ['./i18n.ts', './measurements.ts', './view.ts', './activity.ts', './art.ts', './coverage.ts', './indicators.ts', './markup.ts', './plan-types.ts', './workflow.ts'],
        'src/activity.ts': ['./i18n.ts', './markup.ts', './plan-types.ts'],
        'src/indicators.ts': ['./i18n.ts', './plan-types.ts'],
        'src/coverage.ts': ['./i18n.ts', './markup.ts', './plan-types.ts'],
        'src/markup.ts': ['./i18n.ts', './art.ts'],
        'src/quality.ts': ['./i18n.ts', './view.ts', './outcome.ts', './protocol.ts'],
        'src/quality-panel.ts': ['./i18n.ts', './view.ts'],
        'src/performance.ts': ['./i18n.ts', './view.ts', './outcome.ts', './protocol.ts', './insights.ts'],
        'src/chart.ts': ['./i18n.ts', './view.ts'],
        'src/report.ts': ['./i18n.ts', './protocol.ts', './view.ts'],
        'src/report-panel.ts': ['./i18n.ts', './view.ts'],
        'src/panel.ts': ['./i18n.ts', './plan-panel.ts', './chart.ts', './quality-panel.ts', './report-panel.ts', './art.ts', './view.ts'],
        'src/view.ts': ['orca','./plan-types.ts'],
        'src/worker.ts': ['./i18n.ts', 'orca/worker', './monitor.ts', './presentation.ts', './protocol.ts', './registration.ts', './report.ts', './view.ts', './wire.ts'],
        'src/monitor.ts': ['./plan.ts','./plan-types.ts', 'node:net', './protocol.ts', './registration.ts', './report.ts', './wire.ts'],
        'src/protocol.ts': ['./plan.ts', './wire.ts', './insights.ts'],
        'src/insights.ts': ['./wire.ts'],
        'src/outcome.ts': ['./i18n.ts', './protocol.ts', './view.ts', './insights.ts'],
        'src/wire.ts': ['node:buffer'],
        'src/presentation.ts': ['./i18n.ts', './plan.ts', './performance.ts', './quality.ts', './outcome.ts', './protocol.ts', './view.ts'],
        'src/registration.ts': ['node:crypto', 'node:buffer', 'node:fs', 'node:fs/promises', 'node:os', 'node:path', 'node:process', 'orca/worker', './wire.ts'],
      }
      assert.ok(allowed[file.slice('plugin/'.length)]?.includes(fileName), file + ' imports ' + fileName)
    }
    assert.doesNotMatch(contents, /\b(?:fetch|import|require|eval|WebSocket|Worker)\s*\(|\bprocess\./)
  }
})

test('Orca identity and read-only contribution budget', () => {
  const manifest = JSON.parse(readFileSync('dist/orca-plugin.json'))
  assert.equal(manifest.id, 'pyramid-task')
  assert.equal(manifest.execution, 'trusted-worker')
  assert.equal(manifest.main, 'plugin/src/worker.ts')
  assert.equal(manifest.version, '0.2.1')
  assert.equal(manifest.publisher, 'kmerdan')
  assert.equal(manifest.license, 'Apache-2.0')
  assert.equal(manifest.screenshots.length, 3)
  for (const name of [manifest.icon, manifest.cover.path, ...manifest.screenshots.map(s => s.path)]) {
    assert.ok(lstatSync(join('dist', name)).isFile())
  }
  assert.deepEqual(manifest.capabilities, [{ kind: 'workspace:read' }])
  assert.deepEqual(manifest.contributes, {
    panels: [{ id: 'plan', title: 'Pyramid Monitor', icon: 'layers', entry: 'plugin/src/panel.html', ui: 'html', whenHidden: 'close' }],
    events: [{ on: 'workspace.changed' }],
  })
})

test('only the worker can supply a reply. No fixture input and no terminal data', async () => {
  const { calls, request } = bridge(() => ({
    workspaceId: 'workspace', terminals: [{ id: 'hidden' }],
  }))
  assert.deepEqual(await request('readPanel', { kind: 'snapshot' }), { kind: 'error' })
  assert.deepEqual(await request('followPanel', { path: '/wrong', command: 'wrong' }), { kind: 'error' })
  assert.deepEqual(await request('readPanel', null), { kind: 'workspace' })
  assert.deepEqual(calls, ['workspace.readContext', 'workspace.list'])
})
