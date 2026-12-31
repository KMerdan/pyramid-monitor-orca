export type Language = 'ja' | 'en'

let language: Language = 'ja'
export const locale = () => language
export const t = (ja: string, en: string) => language === 'en' ? en : ja

// The panel has its own module instance. The worker serves multiple panels,
// so it only selects a language while synchronously projecting one response.
export const pageLabels = () => ({
  monitor: t('概要', 'Overview'),
  quality: t('品質', 'Quality'),
  performance: t('効率', 'Performance'),
  report: t('週報', 'Weekly'),
})

export const switchLabel = () => t('英語に切り替える', 'Switch to Japanese')

export function setLanguage(next: Language) {
  language = next
}

export function withLocale<T>(next: Language, render: () => T): T {
  const before = language
  try {
    language = next
    return render()
  } finally {
    language = before
  }
}
