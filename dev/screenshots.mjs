import { chromium } from 'playwright'
import { mount } from './host.mjs'
import { previewReply } from './sample.ts'

// Only the offline host is used here. Never include project data in README images.
const browser = await chromium.launch()
try {
  const page = await browser.newPage({
    viewport: { width: 380, height: 828 }, deviceScaleFactor: 2,
    colorScheme: 'light', reducedMotion: 'reduce', timezoneId: 'Asia/Tokyo',
  })
  await mount(page, previewReply, { simulated: true })
  for (const suffix of ['', '.en']) {
    if (suffix) {
      await page.locator('[data-language]').click()
      await page.locator('html[lang=en] main[aria-busy=false]').waitFor()
    }
    for (const tab of ['monitor', 'quality', 'performance', 'report']) {
      await page.locator(`nav [data-page="${tab}"]`).click()
      if (tab === 'report') await page.locator('.report-focus').waitFor()
      await page.mouse.move(0, 0)
      await page.evaluate(() => window.scrollTo(0, 0))
      await page.screenshot({ path: `docs/readme/${tab}${suffix}.png`, animations: 'disabled' })
    }
  }
} finally {
  await browser.close()
}
