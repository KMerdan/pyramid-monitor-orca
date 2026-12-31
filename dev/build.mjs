import { copyFileSync, lstatSync, mkdirSync, realpathSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = realpathSync(fileURLToPath(new URL('..', import.meta.url)))
const files = [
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
  'LICENSE',
  'NOTICE',
  'orca-plugin.json',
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
const output = resolve(root, 'dist')
rmSync(output, { force: true, recursive: true })
mkdirSync(resolve(output, 'src'), { recursive: true })
for (const file of files) {
  const source = file === 'LICENSE' ? resolve(root, file) : resolve(root, 'plugin', file)
  if (source !== realpathSync(source) || !lstatSync(source).isFile()) {
    throw new Error('Unexpected source entry ' + file)
  }
  copyFileSync(source, resolve(output, file))
}
console.log('Packaged', files.length, 'files into dist')
