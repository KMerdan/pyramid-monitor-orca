import { readFileSync } from 'node:fs'
import ts from 'typescript'

// Intercept a reserved browser origin in memory. No server or live IPC connection.
export async function mount(page, readPanel, { simulated = false } = {}) {
  await page.route('**/*', async route => {
    const { origin, pathname } = new URL(route.request().url())
    if (origin !== 'https://panel.test' || !['/i18n.ts', '/plan-types.ts', '/plan.ts', '/plan-panel.ts', '/plan.css', '/workflow.ts', '/summary.ts', '/analytics.ts', '/measurements.ts', '/activity.ts', '/indicators.ts', '/coverage.ts', '/markup.ts', '/quality-panel.ts', '/report-panel.ts', '/chart.ts', '/panel.html', '/panel.css', '/panel.ts', '/art.ts'].includes(pathname)) {
      return route.abort()
    }
    const file = new URL('../dist/plugin/src' + pathname, import.meta.url)
    let body = readFileSync(file, 'utf8')
    if (pathname.endsWith('.ts')) {
      body = ts.transpileModule(body, {
        compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
      }).outputText
      return route.fulfill({ body, contentType: 'text/javascript' })
    }
    if (pathname.endsWith('.html') && simulated) {
      body = body.replace('</head>', '<style>html:lang(ja) aside [lang=en], html:lang(en) aside [lang=ja] { display: none }</style></head>')
      body = body.replace('<body>', '<body><aside style="text-align:center;font-size:12px;padding:4px;background:#493775;color:#fff;border-radius:6px;margin-bottom:8px"><span lang="ja">サンプルデータ · オフラインプレビュー</span><span lang="en">Sample data · Offline preview</span></aside>')
    }
    return route.fulfill({ body, contentType: pathname.endsWith('.css') ? 'text/css' : 'text/html' })
  })
  const pending = new Map()
  await page.exposeFunction('abortPanel', id => pending.get(id)?.abort())
  await page.exposeFunction('requestPanel', async (name, input, id) => {
    const request = new AbortController()
    pending.set(id, request)
    try {
      return await readPanel(name, input, request.signal)
    } finally {
      if (pending.get(id) === request) pending.delete(id)
    }
  })
  page.on('close', () => { for (const request of pending.values()) request.abort() })
  await page.addInitScript(({ simulated }) => {
    let serial = 0
    window.orca = {
      plugin: {
        request(name, input, { signal }) {
          if (simulated && name === 'followPanel') {
            return new Promise(resolve => signal.addEventListener('abort', () => resolve({ kind: 'restart' }), { once: true }))
          }
          const id = ++serial
          const abort = () => window.abortPanel(id)
          signal.addEventListener('abort', abort, { once: true })
          return window.requestPanel(name, input, id).finally(() => signal.removeEventListener('abort', abort))
        },
      },
      on(event, callback) {
        if (event === 'workspace.changed') window.changeWorkspace = callback
        return { dispose() { delete window.changeWorkspace } }
      },
    }
    const mode = matchMedia('(prefers-color-scheme: light)')
    const update = () => { document.documentElement.className = mode.matches ? 'light' : 'dark' }
    document.addEventListener('DOMContentLoaded', update)
    mode.addEventListener('change', update)
  }, { simulated })
  await page.goto('https://panel.test/panel.html')
  await page.locator('main[aria-busy="false"]').waitFor()
}
