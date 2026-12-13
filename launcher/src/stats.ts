// Statistics page: play time and sessions measured by the launcher
// (src-tauri/src/stats.rs), plus a short trophy summary. Read only.
import { invoke } from '@tauri-apps/api/core'
import { getLanguage, t } from './i18n'
import { type TrophyView, formatPlaytime } from './trophies'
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

function tile(value: string, label: string): string {
  return `<div class="stat-tile"><span class="stat-value">${esc(value)}</span><span class="stat-label">${tx(label)}</span></div>`
}

/** Play time per day for the last 14 days, as a simple bar chart. */
function days(sessions: Session[]): string {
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
  return `
    <section class="card stats-days" aria-label="${tx('Last 14 days')}">
      <div class="card-head"><span class="section-title">${tx('Last 14 days')}</span><span class="stats-aside">${tx('This week: {0}', formatPlaytime(week))}</span></div>
      <div class="day-bars">${bars}</div>
    </section>`
}

function trophyCard(): string {
  if (!trophies) return ''
  const list = trophies.list.trophies
  const got = list.filter(tr => trophies?.progress.unlocked[tr.id])
  const pct = list.length ? Math.round((got.length / list.length) * 100) : 0
  const last = Object.entries(trophies.progress.unlocked).sort((a, b) => b[1].at - a[1].at)[0]
  const lastName = last ? list.find(tr => tr.id === last[0])?.name : undefined
  return `
    <section class="card stats-trophies" aria-label="${tx('Trophies')}">
      <div class="card-head"><span class="section-title">${tx('Trophies')}</span>
        <button type="button" class="btn sm" data-tab="Trophies">${tx('See all')}</button></div>
      <div class="stats-trophy-row">
        <span class="stat-value">${got.length}/${list.length}</span>
        <div class="trophy-progress"><span style="width:${pct}%"></span></div>
        <span class="stats-aside">${pct} %</span>
      </div>
      ${lastName ? `<p class="setting-desc">${tx('Latest: {0}', lastName)}</p>` : ''}
    </section>`
}

export function renderStatsPane(): string {
  if (error) return `<div class="runtimes-stack"><p class="discord-status is-error" role="status">${esc(error)}</p></div>`
  if (!stats) return `<div class="runtimes-stack"><div class="empty-state">${tx('Loading…')}</div></div>`
  const s = stats
  const total = s.archivedSeconds + s.sessions.reduce((a, x) => a + x.seconds, 0)
  const count = s.archivedSessions + s.sessions.length
  if (!count) {
    return `<div class="runtimes-stack stats-pane">
      <div class="empty-state">${tx('No session yet. Start the game from Krypt and your play time shows up here.')}</div>
      ${trophyCard()}
    </div>`
  }
  const longest = Math.max(...s.sessions.map(x => x.seconds), 0)
  const lang = getLanguage()
  const recent = [...s.sessions]
    .sort((a, b) => b.start - a.start)
    .slice(0, 8)
    .map(x => {
      const d = new Date(x.start * 1000)
      return `<li><span>${esc(d.toLocaleDateString(lang, { weekday: 'long', day: 'numeric', month: 'long' }))}</span>
        <span class="stats-aside">${esc(d.toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' }))}</span>
        <span class="stats-duration">${esc(formatPlaytime(x.seconds))}</span></li>`
    })
    .join('')
  return `
    <div class="runtimes-stack stats-pane">
      <div class="stat-tiles">
        ${tile(formatPlaytime(total), 'Total play time')}
        ${tile(String(count), count > 1 ? 'Sessions' : 'Session')}
        ${tile(formatPlaytime(Math.round(total / count)), 'Average session')}
        ${tile(formatPlaytime(longest), 'Longest session')}
      </div>
      ${days(s.sessions)}
      ${trophyCard()}
      <section class="card" aria-label="${tx('Recent sessions')}">
        <div class="card-head"><span class="section-title">${tx('Recent sessions')}</span></div>
        <ul class="stats-sessions">${recent}</ul>
      </section>
      <p class="setting-desc stats-note">${tx('Only sessions started from Krypt are counted. Everything stays on this PC.')}</p>
    </div>`
}
