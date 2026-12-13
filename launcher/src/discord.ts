// Discord Rich Presence page. The Rust side (discord_rpc.rs) owns the socket and
// the saved file; everything shown is Krypt's own, the player only turns it on or
// off. This page also tells the backend when the game runs.
import { invoke } from '@tauri-apps/api/core'
import { icons } from './controls'
import { t } from './i18n'
import { esc } from './ui'

export interface DiscordConfig {
  enabled: boolean
  applicationId: string
  details: string
  state: string
  showInLauncher: boolean
  launcherDetails: string
  showElapsed: boolean
  largeImage: string
  largeText: string
  smallImage: string
  smallText: string
  button1Label: string
  button1Url: string
  button2Label: string
  button2Url: string
}

type Mode = 'off' | 'launcher' | 'playing'
type Status = { text: string; error: boolean } | undefined

let saved: DiscordConfig | undefined
let status: Status
let busy = false
let mode: Mode = 'launcher'
let startedAt: number | null = null
let lastError = ''

const tx = (source: string, ...args: (string | number)[]) => esc(t(source, ...args))
const nowSecs = () => Math.floor(Date.now() / 1000)

export async function loadDiscord(rerender: () => unknown): Promise<void> {
  rerenderPage = rerender
  try {
    saved = await invoke<DiscordConfig>('discord_load')
  } catch (error) {
    status = { text: String(error), error: true }
  }
  rerender()
}

/** Loads the saved settings and shows the launcher status. Called once at startup. */
export async function initDiscord(onChange: () => unknown): Promise<void> {
  try {
    saved = await invoke<DiscordConfig>('discord_load')
  } catch {
    // The page shows the error when opened.
  }
  await syncPresence('launcher')
  onChange()
}

/** One line for the dashboard: whether the Discord status is on and working. */
export function presenceSummary(): { dot: 'ok' | 'warn' | 'hollow'; text: string } {
  if (!saved || !saved.enabled) return { dot: 'hollow', text: t('Discord status off') }
  if (lastError) return { dot: 'warn', text: t('Discord not reachable') }
  return { dot: 'ok', text: t('Discord status on') }
}

/** Tells Discord what the player is doing. Never throws: presence must not block the game. */
export async function syncPresence(next: Mode): Promise<void> {
  if (next === 'playing' && mode !== 'playing') startedAt = nowSecs()
  if (next === 'launcher' && mode !== 'launcher') startedAt = nowSecs()
  if (startedAt === null) startedAt = nowSecs()
  mode = next
  try {
    await invoke<void>('discord_update', { mode, startedAt })
    lastError = ''
  } catch (error) {
    lastError = String(error)
  }
}

function statusPill(): string {
  if (!saved) return `<span class="dot hollow"></span><span>${tx('Loading…')}</span>`
  if (!saved.enabled) return `<span class="dot hollow"></span><span>${tx('Off')}</span>`
  if (lastError) return `<span class="dot warn"></span><span>${tx('Discord not reachable')}</span>`
  return `<span class="dot ok"></span><span>${mode === 'playing' ? tx('Showing: in game') : tx('Showing: in the launcher')}</span>`
}

export function renderDiscordPane(mark = ''): string {
  const notice = status
    ? `<p class="discord-status${status.error ? ' is-error' : ''}" role="status">${esc(status.text)}</p>`
    : lastError && saved?.enabled
      ? `<p class="discord-status is-error" role="status">${esc(t(lastError))}</p>`
      : ''
  const c = saved
  const on = !!c?.enabled
  return `
    <div class="runtimes-stack discord-pane">
      <section class="runtimes-header-bar">
        <div class="runtimes-summary">
          <div class="runtimes-summary-top">
            <span class="card-title">${tx('Discord Rich Presence')}</span>
            <span class="readiness-pill">${statusPill()}</span>
          </div>
          <p class="runtime-detail">${tx('Shows on your Discord profile that you are playing Krypt. The Discord app must be open on this PC.')}</p>
        </div>
        <div class="runtimes-top-actions">
          <button type="button" class="btn sm" data-action="discord-test"${busy || !c ? ' disabled' : ''}>${icons.spark}<span>${tx('Test')}</span></button>
        </div>
      </section>
      ${notice}
      <section class="card" aria-label="${tx('Discord status')}">
        <div class="setting-row discord-row">
          <div class="setting-info">
            <span class="setting-label">${tx('Show my Discord status')}</span>
            <p class="setting-desc">${tx('Krypt sets everything up for you. Turn it off if you do not want your friends to see that you are playing.')}</p>
          </div>
          <span class="switch">
            <input type="checkbox" role="switch" id="discord-enabled" data-discord-switch="enabled" aria-label="${tx('Show my Discord status')}"${on ? ' checked' : ''}${busy || !c ? ' disabled' : ''}>
            <span class="switch-track" aria-hidden="true"></span>
          </span>
        </div>
      </section>
      ${
        c
          ? `<section class="card discord-preview${on ? '' : ' is-off'}" aria-label="${tx('What your friends see')}">
        <div class="card-head"><span class="section-title">${tx('What your friends see')}</span></div>
        <div class="discord-preview-body">
          <span class="discord-preview-art" aria-hidden="true">${mark}</span>
          <div class="discord-preview-text">
            <strong>Krypt</strong>
            <span>${esc(c.details)}</span>
            <span>${esc(c.state)}</span>
            <span class="discord-preview-time">${tx('elapsed time')}</span>
          </div>
        </div>
        <p class="setting-desc discord-note">${tx('In the launcher: “{0}”. Other people also see a “{1}” button.', c.launcherDetails, c.button1Label)}</p>
      </section>`
          : ''
      }
    </div>`
}

/** The only choice on this page: on or off, saved right away. */
export function handleDiscordInput(target: HTMLInputElement, _refreshButtons?: () => void): boolean {
  if (target.dataset.discordSwitch !== 'enabled' || !saved) return false
  void setEnabled(target.checked)
  return true
}

let rerenderPage: () => unknown = () => {}

async function setEnabled(enabled: boolean): Promise<void> {
  if (!saved || busy) return
  busy = true
  try {
    await invoke<void>('discord_save', { enabled })
    saved = { ...saved, enabled }
    status = undefined
    await syncPresence(mode)
    if (lastError && enabled) status = { text: t('Discord did not answer: {0}', lastError), error: true }
  } catch (error) {
    status = { text: t(String(error)), error: true }
  } finally {
    busy = false
    rerenderPage()
  }
}

/** Nothing to refresh any more: kept for the page's input handler. */
export function refreshDiscordButtons(_root: ParentNode): void {}

export async function runDiscordAction(name: string, rerender: () => unknown): Promise<boolean> {
  rerenderPage = rerender
  if (name !== 'discord-test') return false
  if (!saved || busy) return true
  busy = true
  rerender()
  try {
    await invoke<void>('discord_test')
    lastError = ''
    status = { text: t('Sent to Discord. Check your profile; it can take a few seconds.'), error: false }
  } catch (error) {
    status = { text: t(String(error)), error: true }
  } finally {
    busy = false
    rerender()
  }
  return true
}
