import { chromium } from 'playwright'
import { mount } from './host.mjs'
import { simulated } from './sample.ts'

const browser = await chromium.launch({ headless: false })
try {
  const page = await browser.newPage({
    viewport: { width: 360, height: 680 },
    colorScheme: process.argv.includes('--light') ? 'light' : 'dark',
  })
  await mount(page, () => simulated, { simulated: true })
  await page.waitForEvent('close', { timeout: 0 })
} finally {
  await browser.close()
}
