import type { Language } from './types'

/** Krypt ships in English and French only: fewer strings to keep right, a lighter build. */
export const LAUNCHER_LANGUAGES: readonly [Language, string][] = [
  ['auto', 'System Default'],
  ['en', 'English'],
  ['fr', 'Français'],
]

type Locale = Exclude<Language, 'auto'>
type Messages = Readonly<Record<string, string>>

// Load only the language the player needs.
const catalogs: Record<Locale, () => Promise<Messages>> = {
  en: async () => ({}),
  fr: async () => (await import('./locales/fr')).default,
}

let language: Locale = 'en'
let messages: Messages = {}
let request = 0

export function systemLocale(tags: readonly string[]): Locale {
  for (const tag of tags) {
    try {
      const locale = new Intl.Locale(tag.replaceAll('_', '-'))
      const code = locale.language
      if (Object.hasOwn(catalogs, code)) return code as Locale
    } catch {
      // Ignore malformed OS language tags.
    }
  }
  return 'en'
}

/** Keep the saved preference separate from the language currently displayed. */
export async function setLanguage(value: string, system: string | null): Promise<Language | null> {
  const serial = ++request
  const preference = Object.hasOwn(catalogs, value) ? value as Locale : 'auto'
  const next = preference === 'auto' ? systemLocale(system ? [system] : navigator.languages) : preference
  const table = await catalogs[next]()
  if (serial !== request) return null
  messages = table
  language = next
  document.documentElement.lang = next
  document.documentElement.dir = 'ltr'
  return preference
}

export function getLanguage(): Locale {
  return language
}

export function t(source: string, ...args: (string | number)[]): string {
  const text = Object.hasOwn(messages, source) ? messages[source] : source
  if (!args.length) return text
  return text.replace(/\{(\d+)\}/g, (key, index) => {
    const value = args[Number(index)]
    return value == null ? key : String(value)
  })
}
