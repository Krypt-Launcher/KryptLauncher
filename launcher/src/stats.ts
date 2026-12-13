// Statistics page: play time and sessions measured by the launcher
// (src-tauri/src/stats.rs), plus a short trophy summary. Read only.
import { invoke } from '@tauri-apps/api/core'
import { getLanguage, t } from './i18n'
import { type TrophyView, formatPlaytime } from './trophies'
import { trophyStatsHtml } from './trophies-extra'
import { loadProfiles, renderProfilesSection } from './profiles'
import { esc } from './ui'

interface Session {
  start: number
  seconds: number
}

interface Stats {
  archivedSeconds: number
  archivedSessions: number
  sessions: Session[]
}

const tx = (source: string, ...args: (string | number)[]) => esc(t(source, ...args))
const DAY = 86400

let stats: Stats | undefined
let trophies: TrophyView | undefined
let error = ''

export async function loadStats(rerender: () => unknown): Promise<void> {
  try {
    ;[stats, trophies] = await Promise.all([
      invoke<Stats>('stats_view'),
      invoke<TrophyView>('trophies_view').catch(() => undefined),
      loadProfiles(),
    ])
    error = ''
  } catch (e) {
    error = String(e)
  }
  rerender()
}

function startOfDay(secs: number): number {
  const d = new Date(secs * 1000)
  d.setHours(0, 0, 0, 0)
  return Math.floor(d.getTime() / 1000)
}

/** Play time per day for the last 14 days, as a simple bar chart. */
function days(sessions: Session[]): { bars: string; week: number } {
  const today = startOfDay(Date.now() / 1000)
  const lang = getLanguage()
  const buckets = Array.from({ length: 14 }, (_, i) => ({ day: today - (13 - i) * DAY, secs: 0 }))
  for (const s of sessions) {
    const b = buckets.find(x => x.day === startOfDay(s.start))
    if (b) b.secs += s.seconds
  }
  const max = Math.max(...buckets.map(b => b.secs), 1)
  const week = buckets.slice(7).reduce((a, b) => a + b.secs, 0)
  const bars = buckets
    .map(b => {
      const date = new Date(b.day * 1000)
      const label = date.toLocaleDateString(lang, { weekday: 'short' }).slice(0, 2)
      const full = date.toLocaleDateString(lang, { weekday: 'long', day: 'numeric', month: 'long' })
      const pct = b.secs ? Math.max(4, Math.round((b.secs / max) * 100)) : 0
      return `<div class="day-bar" title="${esc(full)} · ${esc(b.secs ? formatPlaytime(b.secs) : t('no play'))}">
        <div class="day-bar-track"><span style="height:${pct}%"></span></div>
        <span class="day-bar-label">${esc(label)}</span>
      </div>`
    })
    .join('')
  return { bars: `<div class="day-bars" role="img" aria-label="${tx('Play time per day, last 14 days')}">${bars}</div>`, week }
}

function trophyCard(): string {
  return trophies ? trophyStatsHtml(trophies) : ''
}

export function renderStatsPane(): string {
  if (error) return `<div class="runtimes-stack"><p class="discord-status is-error" role="status">${esc(error)}</p></div>`
  if (!stats) return `<div class="runtimes-stack"><div class="empty-state">${tx('Loading…')}</div></div>`
  const s = stats
  const total = s.archivedSeconds + s.sessions.reduce((a, x) => a + x.seconds, 0)
  const count = s.archivedSessions + s.sessions.length
  if (!count) {
    return `<div class="runtimes-stack stats-pane">
      ${renderProfilesSection()}
      <div class="empty-state">${tx('No session yet. Start the game from Krypt and your play time shows up here.')}</div>
      ${trophyCard()}
    </div>`
  }
  const longest = Math.max(...s.sessions.map(x => x.seconds), 0)
  const lang = getLanguage()
  const last = [...s.sessions].sort((a, b) => b.start - a.start)
  const chart = days(s.sessions)
  const recent = last
    .slice(0, 8)
    .map(x => {
      const d = new Date(x.start * 1000)
      return `<li><span>${esc(d.toLocaleDateString(lang, { weekday: 'long', day: 'numeric', month: 'long' }))}</span>
        <span class="stats-aside">${esc(d.toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' }))}</span>
        <span class="stats-duration">${esc(formatPlaytime(x.seconds))}</span></li>`
    })
    .join('')
  const lastPlayed = last[0] ? new Date(last[0].start * 1000).toLocaleDateString(lang, { day: 'numeric', month: 'short' }) : '—'
  return `
    <div class="runtimes-stack stats-pane">
      ${renderProfilesSection()}
      <section class="card stats-hero" aria-label="${tx('Play time')}">
        <div class="trophy-hero-top">
          <span class="stats-hero-value">${esc(formatPlaytime(total))}</span>
          <div class="trophy-hero-text">
            <span class="trophy-kicker">${tx('Play time')}</span>
            <span class="trophy-hero-line">${tx(count > 1 ? '{0} sessions' : '{0} session', count)}</span>
            <span class="trophy-hero-sub">${tx('This week: {0}', formatPlaytime(chart.week))}</span>
          </div>
        </div>
        ${chart.bars}
        <div class="stats-hero-grid">
          <div><span>${tx('Average session')}</span><strong>${esc(formatPlaytime(Math.round(total / count)))}</strong></div>
          <div><span>${tx('Longest session')}</span><strong>${esc(formatPlaytime(longest))}</strong></div>
          <div><span>${tx('Last played')}</span><strong>${esc(lastPlayed)}</strong></div>
        </div>
      </section>
      ${trophyCard()}
      <section class="card" aria-label="${tx('Recent sessions')}">
        <div class="trophy-toolbar"><span class="section-title">${tx('Recent sessions')}</span></div>
        <ul class="stats-list">${recent}</ul>
      </section>
      <p class="setting-desc stats-note">${tx('Only sessions started from Krypt are counted. Everything stays on this PC.')}</p>
    </div>`
}
