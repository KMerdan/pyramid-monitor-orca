import { copyFileSync, lstatSync, mkdirSync, realpathSync, rmSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = realpathSync(fileURLToPath(new URL('..', import.meta.url)))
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
  'NOTICE',
  'src/insights.ts',
  'src/outcome.ts',
  'src/quality.ts',
  'src/quality-panel.ts',
  'src/performance.ts',
  'src/chart.ts',
  'src/art.ts',
  'src/report.ts',
  'src/report-panel.ts',
  'src/panel.css',
  'src/panel.html',
  'src/panel.ts',
  'src/view.ts',
  'src/monitor.ts',
  'src/presentation.ts',
  'src/protocol.ts',
  'src/registration.ts',
  'src/wire.ts',
  'src/worker.ts',
]
const files = [
  'LICENSE', 'orca-plugin.json', 'README.md',
  'marketplace/icon.png', 'marketplace/cover.png', 'marketplace/details.png',
  'marketplace/panels-en.png', 'marketplace/panels-ja.png',
  ...runtime.map(file => 'plugin/' + file),
]
const output = resolve(root, 'dist')
rmSync(output, { force: true, recursive: true })
for (const file of files) {
  const source = resolve(root, file === 'README.md' ? 'marketplace/README.md' : file)
  if (source !== realpathSync(source) || !lstatSync(source).isFile()) {
    throw new Error('Unexpected source entry ' + file)
  }
  mkdirSync(dirname(resolve(output, file)), { recursive: true })
  copyFileSync(source, resolve(output, file))
}
console.log('Packaged', files.length, 'files into dist')
