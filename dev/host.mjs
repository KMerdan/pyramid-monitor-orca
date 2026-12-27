import { readFileSync } from 'node:fs'
import ts from 'typescript'

// Intercept a reserved browser origin in memory. No server or live IPC connection.
export async function mount(page, readPanel, { simulated = false } = {}) {
  await page.route('**/*', async route => {
    const { origin, pathname } = new URL(route.request().url())
    if (origin !== 'https://panel.test' || !['/panel.html', '/panel.css', '/panel.ts', '/art.ts'].includes(pathname)) {
      return route.abort()
    }
    const file = new URL('../dist/src' + pathname, import.meta.url)
    let body = readFileSync(file, 'utf8')
    if (pathname.endsWith('.ts')) {
      body = ts.transpileModule(body, {
        compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
      }).outputText
      return route.fulfill({ body, contentType: 'text/javascript' })
    }
    if (pathname.endsWith('.html') && simulated) {
      body = body.replace('<body>', '<body><aside style="text-align:center;font-size:12px;padding:4px;background:#493775;color:#fff;border-radius:6px;margin-bottom:8px">模拟数据 · 离线预览</aside>')
    }
    return route.fulfill({ body, contentType: pathname.endsWith('.css') ? 'text/css' : 'text/html' })
  })
  await page.exposeFunction('requestPanel', readPanel)
  await page.addInitScript(() => {
    window.orca = {
      plugin: { request: (name, input) => window.requestPanel(name, input) },
      on(event, callback) {
        if (event === 'workspace.changed') window.changeWorkspace = callback
      },
    }
    const mode = matchMedia('(prefers-color-scheme: light)')
    const update = () => { document.documentElement.className = mode.matches ? 'light' : 'dark' }
    document.addEventListener('DOMContentLoaded', update)
    mode.addEventListener('change', update)
  })
  await page.goto('https://panel.test/panel.html')
  await page.locator('main[aria-busy="false"]').waitFor()
}
