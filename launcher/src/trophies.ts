// Trophies page: progress, grade breakdown, filters, PS5 / Xbox / Hybrid
// display, settings and backups. Data and every write live in the Rust
// backend (src-tauri/src/trophies); this file only shows them.
import { invoke } from '@tauri-apps/api/core'
import { confirmDialog } from './dlss'
import { getLanguage, t } from './i18n'
import { esc } from './ui'

export type Grade = 'bronze' | 'silver' | 'gold' | 'platinum'
export type Mode = 'hybrid' | 'ps5' | 'xbox'
export type Source = 'game' | 'rule' | 'debug'

export interface Trophy {
  id: string
  order: number
  name: string
  description: string
  grade: Grade
  gamerscore: number
  hidden: boolean
  category: string
  confirmed: boolean
  xboxId: string | null
}

export interface Unlock {
  at: number
  source: Source
  playtime: number | null
}

export interface TrophySettings {
  mode: Mode
  notifications: boolean
  sound: boolean
  hunterMode: boolean
}

export interface Progress {
  schema: number
  game: string
  unlocked: Record<string, Unlock>
  settings: TrophySettings
  hints: Record<string, number>
  playtime: number
  eventsOffset: number
  xbox?: {
    seen: Record<string, { first: number; baseline: boolean }>
    baselineUntil: number | null
    links: Record<string, string>
  }
}

export interface TrophyView {
  list: { game: string; listVersion: string; sources: string[]; note: string; trophies: Trophy[] }
  progress: Progress
  recoveredFrom: string | null
  backups: { id: string; created: number; unlocked: number }[]
}

type Filter = 'all' | 'unlocked' | 'locked' | 'hidden' | 'rare'

let view: TrophyView | undefined
let loading = false
let busy = false
let filter: Filter = 'all'
let search = ''
let message: { text: string; error: boolean } | undefined
/** Extra sections other modules add to the page (Trophy Debug, statistics). */
const extras: ((v: TrophyView) => string)[] = []

const tx = (source: string, ...args: (string | number)[]) => esc(t(source, ...args))

export function currentView(): TrophyView | undefined {
  return view
}

export function addTrophySection(render: (v: TrophyView) => string): void {
  extras.push(render)
}

export function setTrophyMessage(text: string, error = false): void {
  message = { text, error }
}

export async function loadTrophies(rerender: () => unknown): Promise<void> {
  if (loading) return
  loading = true
  rerender()
  try {
    view = await invoke<TrophyView>('trophies_view')
    if (view.recoveredFrom !== null) {
      message = {
        text: view.recoveredFrom
          ? t('Your trophy file was damaged. Krypt restored the latest valid backup; the damaged file was kept aside.')
          : t('Your trophy file was damaged and no valid backup was found. The damaged file was kept aside.'),
        error: true,
      }
    }
  } catch (error) {
    message = { text: t(String(error)), error: true }
  } finally {
    loading = false
    rerender()
  }
}

// ---- Icons: Krypt's own, one per category (no official artwork). --------

const CATEGORY_ICON: Record<string, string> = {
  story: '<path d="M5 4h9a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4Z"/><path d="M5 17a3 3 0 0 1 3-3h9"/>',
  completion: '<circle cx="12" cy="12" r="8"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
  activities: '<path d="M6 21V4"/><path d="M6 4h11l-2.5 4L17 12H6"/>',
  side: '<circle cx="9" cy="8" r="3"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><path d="M16 5.5a3 3 0 0 1 0 5.5M18 14.5a5.5 5.5 0 0 1 2.5 4.5"/>',
  collection: '<rect x="4" y="6" width="11" height="14" rx="2"/><path d="M9 3h9a2 2 0 0 1 2 2v12"/>',
  crime: '<path d="M3 10c3-2 15-2 18 0l-1.5 5c-1 2-4 2-5 0L12 13l-2.5 2c-1 2-4 2-5 0Z"/>',
  combat: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
  vehicles: '<path d="M4 15v-3l2-5h12l2 5v3"/><path d="M3 15h18v3H3z"/><circle cx="7.5" cy="18" r="1.5"/><circle cx="16.5" cy="18" r="1.5"/>',
  exploration: '<circle cx="12" cy="12" r="8.5"/><path d="m15.5 8.5-2 5-5 2 2-5 5-2Z"/>',
  misc: '<path d="M12 3 14.6 8.6 20.5 9.3 16.1 13.3 17.3 19.2 12 16.2 6.7 19.2 7.9 13.3 3.5 9.3 9.4 8.6Z"/>',
  platinum: '<path d="M4 17 3 7l5 4 4-7 4 7 5-4-1 10Z"/><path d="M4 20h16"/>',
}

export function trophyIcon(category: string, grade: Grade, size = 40): string {
  const shape = CATEGORY_ICON[category] ?? CATEGORY_ICON.misc
  return `<span class="trophy-badge grade-${grade}" style="--size:${size}px" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${shape}</svg></span>`
}

/**
 * A trophy medal: a Krypt hexagon in the grade's metal (bronze, silver, gold,
 * iridescent platinum) with the category glyph inside. Locked medals keep the
 * grade rim but stay dark, so the grade is readable before the unlock.
 */
export function trophyMedal(category: string, grade: Grade, unlocked: boolean, size = 44): string {
  const shape = CATEGORY_ICON[category] ?? CATEGORY_ICON.misc
  const lock = unlocked
    ? ''
    : '<span class="trophy-medal-lock"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></span>'
  return `<span class="trophy-medal grade-${grade}${unlocked ? ' is-unlocked' : ''}" style="--size:${size}px" aria-hidden="true"><span class="trophy-medal-face"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${shape}</svg></span>${lock}</span>`
}

// ---- Labels -------------------------------------------------------------

const GRADE_LABEL: Record<Grade, string> = { platinum: 'Platinum', gold: 'Gold', silver: 'Silver', bronze: 'Bronze' }
const GRADES: Grade[] = ['platinum', 'gold', 'silver', 'bronze']
/** PlayStation trophy points, for the level shown in PS5 and Hybrid modes. */
const POINTS: Record<Grade, number> = { bronze: 15, silver: 30, gold: 90, platinum: 300 }

/** Estimated rarity from the grade: no public, official percentages exist. */
export function rarity(grade: Grade): { key: string; label: string } {
  switch (grade) {
    case 'platinum':
      return { key: 'ultra', label: t('Ultra rare') }
    case 'gold':
      return { key: 'very', label: t('Very rare') }
    case 'silver':
      return { key: 'rare', label: t('Rare') }
    default:
      return { key: 'common', label: t('Common') }
  }
}

export function gradeLabel(grade: Grade, mode: Mode, gamerscore: number): string {
  if (mode === 'xbox') return grade === 'platinum' ? t('Mythic · 0G') : `${gamerscore}G`
  if (mode === 'ps5') return t(GRADE_LABEL[grade])
  return grade === 'platinum' ? t('Platinum') : `${t(GRADE_LABEL[grade])} · ${gamerscore}G`
}

function formatDate(seconds: number): string {
  return new Date(seconds * 1000).toLocaleString(getLanguage(), { dateStyle: 'medium', timeStyle: 'short' })
}

export function formatPlaytime(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  return h ? t('{0} h {1} min', h, m) : t('{0} min', m)
}

// ---- Rendering ------------------------------------------------------------

function summary(v: TrophyView): string {
  const { trophies } = v.list
  const unlocked = v.progress.unlocked
  const mode = v.progress.settings.mode
  const got = trophies.filter(tr => unlocked[tr.id])
  const percent = trophies.length ? Math.round((got.length / trophies.length) * 100) : 0
  const score = got.reduce((sum, tr) => sum + tr.gamerscore, 0)
  const totalScore = trophies.reduce((sum, tr) => sum + tr.gamerscore, 0)
  const points = got.reduce((sum, tr) => sum + POINTS[tr.grade], 0)
  const totalPoints = trophies.reduce((sum, tr) => sum + POINTS[tr.grade], 0)
  const grades = GRADES.map(g => {
    const all = trophies.filter(tr => tr.grade === g)
    const have = all.filter(tr => unlocked[tr.id]).length
    return `<div class="trophy-grade-count grade-${g}">
      <span class="trophy-grade-name">${tx(GRADE_LABEL[g])}</span>
      <span class="trophy-grade-num">${trophyMedal(g === 'platinum' ? 'platinum' : 'misc', g, true, 20)}${have} / ${all.length}</span>
    </div>`
  }).join('')
  const scoreLine =
    mode === 'xbox'
      ? tx('{0} / {1} G', score, totalScore)
      : tx('{0} points out of {1} (weighted by grade, as on PlayStation)', points, totalPoints) +
        (mode === 'hybrid' ? ` · ${tx('{0} / {1} G', score, totalScore)}` : '')
  // Story against the rest, like a base game and its add-ons.
  const part = (label: string, list: Trophy[]) => {
    const have = list.filter(tr => unlocked[tr.id]).length
    const pct = list.length ? Math.round((have / list.length) * 100) : 0
    return `<div class="trophy-part"><div class="trophy-part-head"><span>${tx(label)}</span><span>${have} / ${list.length}</span></div>
      <div class="trophy-progress thin"><span style="width:${pct}%"></span></div></div>`
  }
  const story = trophies.filter(tr => tr.category === 'story')
  const rest = trophies.filter(tr => tr.category !== 'story' && tr.category !== 'platinum')
  return `
    <section class="trophy-hero card">
      <div class="trophy-hero-top">
        <span class="trophy-hero-pct">${percent}%</span>
        <div class="trophy-hero-text">
          <span class="trophy-kicker">${tx('Completion')}</span>
          <span class="trophy-hero-line">${tx('{0} of {1} trophies', got.length, trophies.length)}</span>
          <span class="trophy-hero-sub">${scoreLine}</span>
        </div>
      </div>
      <div class="trophy-progress"><span style="width:${percent}%"></span></div>
      <div class="trophy-parts">${part('Story', story)}${part('Rest of the game', rest)}</div>
      <div class="trophy-grades">${grades}</div>
    </section>`
}

function controls(): string {
  const option = (value: Filter, label: string) =>
    `<option value="${value}"${filter === value ? ' selected' : ''}>${tx(label)}</option>`
  return `
    <div class="trophy-toolbar">
      <span class="section-title">${tx('All trophies')}</span>
      <input type="search" class="input trophy-search" id="trophy-search" placeholder="${tx('Search a trophy')}" value="${esc(search)}" aria-label="${tx('Search a trophy')}">
      <select class="input trophy-filter" id="trophy-filter" aria-label="${tx('Filter')}">
        ${option('all', 'All')}${option('unlocked', 'Unlocked')}${option('locked', 'Missing')}${option('hidden', 'Hidden')}${option('rare', 'Rare')}
      </select>
    </div>`
}

function matches(tr: Trophy, unlock: Unlock | undefined): boolean {
  switch (filter) {
    case 'unlocked':
      if (!unlock) return false
      break
    case 'locked':
      if (unlock) return false
      break
    case 'hidden':
      if (!tr.hidden) return false
      break
    case 'rare':
      if (tr.grade === 'bronze') return false
      break
  }
  if (!search) return true
  // A hidden trophy is only searchable once unlocked: no spoilers.
  if (tr.hidden && !unlock) return false
  const q = search.toLowerCase()
  return tr.name.toLowerCase().includes(q) || tr.description.toLowerCase().includes(q)
}

/** Unlocked ids seen at the last render: a new one plays the unlock shine once. */
let seenUnlocked: Set<string> | null = null

function row(tr: Trophy, v: TrophyView, fresh: boolean): string {
  const unlock = v.progress.unlocked[tr.id]
  const secret = tr.hidden && !unlock
  const mode = v.progress.settings.mode
  const name = secret ? t('Hidden trophy') : tr.name
  const desc = secret ? t('Keep playing to reveal it.') : tr.description
  const extra = unlock?.source === 'debug' ? ` · <span class="trophy-debug-tag">${tx('forced (debug)')}</span>` : unlock?.source === 'rule' ? ` · ${tx('by a rule')}` : ''
  const state = unlock
    ? `<span class="trophy-state is-unlocked">${tx('Obtained')}</span><span class="trophy-when">${esc(formatDate(unlock.at))}${extra}</span>`
    : `<span class="trophy-state">${tx('Locked')}</span>`
  const info = !tr.confirmed && !secret ? ` <span class="trophy-info-dot" title="${tx('Public guides do not agree yet on how it unlocks.')}">ⓘ</span>` : ''
  const rare = rarity(tr.grade)
  return `
    <li class="trophy-row${unlock ? ' is-unlocked' : ''}${secret ? ' is-secret' : ''}${fresh ? ' is-new' : ''}">
      ${trophyMedal(secret ? 'misc' : tr.category, tr.grade, !!unlock)}
      <div class="trophy-info">
        <span class="trophy-name">${esc(name)}${info}</span>
        <p class="trophy-desc"><span class="trophy-cond">${tx('How to get it')}</span> ${esc(desc)}</p>
        <div class="trophy-meta">
          <span class="trophy-grade grade-${tr.grade}">${esc(gradeLabel(tr.grade, mode, tr.gamerscore))}</span>
          <span class="trophy-rarity rarity-${rare.key}" title="${tx('Estimated from the grade')}">${esc(rare.label)}</span>
        </div>
        ${v.progress.settings.hunterMode && !unlock ? hintsHtml(tr, v) : ''}
      </div>
      <div class="trophy-side">${state}</div>
    </li>`
}

/** Filled in by the Trophy Hunter module; empty until it registers. */
let hintsHtml: (tr: Trophy, v: TrophyView) => string = () => ''
export function setHintRenderer(render: (tr: Trophy, v: TrophyView) => string): void {
  hintsHtml = render
}

function settingsCard(v: TrophyView): string {
  const s = v.progress.settings
  const toggle = (key: keyof TrophySettings, label: string, desc: string) => `
    <div class="setting-row">
      <div class="setting-info">
        <span class="setting-label">${tx(label)}</span>
        <p class="setting-desc">${tx(desc)}</p>
      </div>
      <span class="switch">
        <input type="checkbox" role="switch" data-trophy-setting="${key}" aria-label="${tx(label)}"${s[key] ? ' checked' : ''}${busy ? ' disabled' : ''}>
        <span class="switch-track" aria-hidden="true"></span>
      </span>
    </div>`
  return `
    <section class="card" aria-label="${tx('Trophy settings')}">
      <div class="card-head"><span class="section-title">${tx('Trophy settings')}</span></div>
      <div class="setting-row">
        <div class="setting-info">
          <span class="setting-label">${tx('Display')}</span>
          <p class="setting-desc">${tx('How grades and points are shown.')}</p>
        </div>
        <select class="input trophy-mode" id="trophy-mode" aria-label="${tx('Display')}"${busy ? ' disabled' : ''}>
          ${(['ps5', 'xbox', 'hybrid'] as Mode[]).map(m => `<option value="${m}"${s.mode === m ? ' selected' : ''}>${m === 'ps5' ? 'PS5' : m === 'xbox' ? 'Xbox' : tx('Hybrid')}</option>`).join('')}
        </select>
      </div>
      ${toggle('notifications', 'Notifications', 'Show a notification when you unlock a trophy.')}
      ${toggle('sound', 'Sound', 'Play a short sound with the notification.')}
      ${toggle('hunterMode', 'Trophy Hunter mode', 'Shows step-by-step hints without spoilers on trophies you do not have yet.')}
      <div class="setting-row">
        <div class="setting-info">
          <span class="setting-label">${tx('Trophy Debug mode')}</span>
          <p class="setting-desc">${tx('Advanced tools: force or reset trophies, simulate notifications, watch the tracker, add trigger rules.')}</p>
        </div>
        <button type="button" class="btn sm" data-action="trophies-debug-on"${busy ? ' disabled' : ''}>${tx('Open')}</button>
      </div>
    </section>`
}

function backupsCard(v: TrophyView): string {
  const rows = v.backups.slice(0, 6)
  return `
    <section class="card" aria-label="${tx('Progress backups')}">
      <div class="card-head">
        <span class="section-title">${tx('Progress backups')}</span>
        <div class="trophy-head-actions">
          <button type="button" class="btn sm" data-action="trophies-export"${busy ? ' disabled' : ''}>${tx('Export')}</button>
          <button type="button" class="btn sm" data-action="trophies-import"${busy ? ' disabled' : ''}>${tx('Import')}</button>
        </div>
      </div>
      <p class="setting-desc trophy-card-intro">${tx('Krypt saves a copy before every change and checks each file with a checksum.')}</p>
      ${
        rows.length
          ? rows
              .map(
                b => `
        <div class="setting-row">
          <div class="setting-info">
            <span class="setting-label">${esc(formatDate(b.created))}</span>
            <p class="setting-desc">${tx('{0} trophies', b.unlocked)}</p>
          </div>
          <button type="button" class="btn sm" data-action="trophies-restore" data-backup="${esc(b.id)}"${busy ? ' disabled' : ''}>${tx('Restore')}</button>
        </div>`,
              )
              .join('')
          : `<div class="empty-state">${tx('No backup yet. One is made before every change.')}</div>`
      }
    </section>`
}

export function renderTrophiesPane(): string {
  const note = message
    ? `<p class="discord-status${message.error ? ' is-error' : ''}" role="status">${esc(message.text)}</p>`
    : ''
  if (!view) {
    return `<div class="runtimes-stack trophies-pane">${note}<div class="empty-state">${loading ? tx('Loading…') : tx('Trophies could not be loaded.')}</div></div>`
  }
  const v = view
  const unlockedNow = new Set(Object.keys(v.progress.unlocked))
  const before = seenUnlocked
  const isFresh = (id: string) => !!before && unlockedNow.has(id) && !before.has(id)
  seenUnlocked = unlockedNow
  const list = [...v.list.trophies]
    .sort((a, b) => a.order - b.order)
    .filter(tr => matches(tr, v.progress.unlocked[tr.id]))
  return `
    <div class="runtimes-stack trophies-pane">
      ${note}
      ${summary(v)}
      ${extras.map(render => render(v)).join('')}
      <section class="card" aria-label="${tx('Trophies')}">
        ${controls()}
        ${
          list.length
            ? `<ul class="trophy-list">${list.map(tr => row(tr, v, isFresh(tr.id))).join('')}</ul>`
            : `<div class="empty-state">${tx('No trophy matches.')}</div>`
        }
        <p class="setting-desc trophy-source">${tx('List version {0}. Names, grades and points come from public trophy lists; icons are Krypt’s own. Rarity is estimated from the grade.', v.list.listVersion)}</p>
      </section>
      ${settingsCard(v)}
      ${backupsCard(v)}
    </div>`
}

export function handleTrophiesInput(target: HTMLInputElement, rerender: () => unknown): boolean {
  if (target.id === 'trophy-filter') {
    filter = target.value as Filter
    rerender()
    return true
  }
  if (target.id === 'trophy-mode' && view) {
    void saveSettings({ ...view.progress.settings, mode: target.value as Mode }, rerender)
    return true
  }
  if (target.id === 'trophy-search') {
    search = target.value.trim()
    rerender()
    const box = document.getElementById('trophy-search') as HTMLInputElement | null
    box?.focus()
    box?.setSelectionRange(box.value.length, box.value.length)
    return true
  }
  const key = target.dataset.trophySetting as keyof TrophySettings | undefined
  if (key && view) {
    void saveSettings({ ...view.progress.settings, [key]: target.checked }, rerender)
    return true
  }
  return false
}

async function saveSettings(settings: TrophySettings, rerender: () => unknown): Promise<void> {
  busy = true
  try {
    await invoke('trophies_settings', { settings })
  } catch (error) {
    message = { text: t(String(error)), error: true }
  } finally {
    busy = false
  }
  await loadTrophies(rerender)
}

export async function runTrophiesAction(name: string, button: HTMLButtonElement | undefined, rerender: () => unknown): Promise<boolean> {
  if (name === 'trophies-filter') {
    filter = (button?.dataset.filter as Filter) ?? 'all'
    rerender()
    return true
  }
  if (!view) return name.startsWith('trophies-')
  if (name === 'trophies-mode') {
    await saveSettings({ ...view.progress.settings, mode: (button?.dataset.mode as Mode) ?? 'hybrid' }, rerender)
    return true
  }
  if (name === 'trophies-export' || name === 'trophies-import' || name === 'trophies-restore') {
    const { open, save } = await import('@tauri-apps/plugin-dialog')
    try {
      if (name === 'trophies-export') {
        const path = await save({ defaultPath: 'krypt-trophees-gta6.json', filters: [{ name: 'JSON', extensions: ['json'] }] })
        if (!path) return true
        await invoke('trophies_export', { path })
        message = { text: t('Progress exported.'), error: false }
      } else if (name === 'trophies-import') {
        const path = await open({ multiple: false, directory: false, filters: [{ name: 'JSON', extensions: ['json'] }] })
        if (typeof path !== 'string') return true
        const ok = await confirmDialog(
          t('Import this progress?'),
          t('Your current progress is backed up first, then replaced by the file. The file is checked before anything changes.'),
          t('Import'),
        )
        if (!ok) return true
        const count = await invoke<number>('trophies_import', { path })
        message = { text: t('{0} trophies imported.', count), error: false }
      } else {
        const id = button?.dataset.backup ?? ''
        const ok = await confirmDialog(
          t('Restore this backup?'),
          t('Your current progress is backed up first, then replaced by this backup.'),
          t('Restore'),
        )
        if (!ok) return true
        await invoke('trophies_restore', { id })
        message = { text: t('Backup restored.'), error: false }
      }
    } catch (error) {
      message = { text: t(String(error)), error: true }
    }
    await loadTrophies(rerender)
    return true
  }
  return false
}

// ---- Live tracking ----------------------------------------------------------

/** Points the tracker at the runtime folder and shows unlocks as they come. */
export async function initTrophyTracking(config: { paths: { larpExe: string } }, rerender: () => unknown): Promise<void> {
  const { listen } = await import('@tauri-apps/api/event')
  const { showTrophyToast } = await import('./toast')
  await invoke('trophies_track', { config }).catch(() => undefined)
  if (trackingStarted) return
  trackingStarted = true
  await listen<{ id: string; name: string; grade: Grade; gamerscore: number; category: string }[]>('trophy-unlocked', async event => {
    const settings = view?.progress.settings ?? (await invoke<TrophyView>('trophies_view')).progress.settings
    if (settings.notifications) {
      for (const trophy of event.payload) showTrophyToast(trophy, settings.sound)
    }
    await loadTrophies(rerender)
  })
}
let trackingStarted = false
