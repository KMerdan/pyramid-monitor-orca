import assert from 'node:assert/strict'
import { readFileSync, readdirSync, lstatSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import ts from 'typescript'
import { bridge } from './bridge.mjs'

const files = [
  'NOTICE', 'orca-plugin.json', 'src/art.ts', 'src/panel.css',
  'src/panel.html', 'src/panel.ts', 'src/view.ts', 'src/worker.ts',
]

test('published artifact has only reviewed assets and no private or development markers', () => {
  const entries = readdirSync('dist', { recursive: true })
  assert.deepEqual(entries.sort(), [...files, 'src'].sort())
  for (const file of files) {
    const output = join('dist', file)
    assert.ok(lstatSync(output).isFile())
    const contents = readFileSync(output, 'utf8')
    assert.equal(contents, readFileSync(join('plugin', file), 'utf8'))
    assert.doesNotMatch(contents, /\/Users\/|\/home\/|\/tmp\/|[A-Z]:\\|CODEX_HOME|ORCA_AGENT_|\.pyramid|hooks\.json|model-runs|node_modules|\.orca\/|dev\/|模拟数据|demo\/refunds|fixture|simulated|python|sqlite/i)
    if (!file.endsWith('.ts')) continue
    const { importedFiles, referencedFiles, typeReferenceDirectives } = ts.preProcessFile(contents, true, true)
    const imports = [...importedFiles, ...referencedFiles, ...typeReferenceDirectives]
    for (const { fileName } of imports) {
      assert.ok(['./art.ts', './view.ts', 'orca/worker', 'orca'].includes(fileName), fileName)
    }
    assert.doesNotMatch(contents, /\b(?:fetch|import|require|eval|WebSocket|Worker)\s*\(|\bprocess\./)
  }
})

test('Orca identity and read-only contribution budget', () => {
  const manifest = JSON.parse(readFileSync('dist/orca-plugin.json'))
  assert.equal(manifest.id, 'pyramid-task')
  assert.equal(manifest.execution, 'trusted-worker')
  assert.equal(manifest.main, 'src/worker.ts')
  assert.deepEqual(manifest.capabilities, [{ kind: 'workspace:read' }])
  assert.deepEqual(manifest.contributes, {
    panels: [{ id: 'plan', title: 'Pyramid Monitor', icon: 'layers', entry: 'src/panel.html', ui: 'html', whenHidden: 'close' }],
    events: [{ on: 'workspace.changed' }],
  })
})

test('only the worker can supply a reply. No fixture input and no terminal data', async () => {
  const { calls, request } = bridge(() => ({
    workspaceId: 'workspace', terminals: [{ id: 'hidden' }],
  }))
  assert.deepEqual(await request('readPanel', { kind: 'snapshot' }), { kind: 'error' })
  assert.deepEqual(await request('readPanel', null), { kind: 'unavailable' })
  assert.deepEqual(calls, ['workspace.readContext'])
})
