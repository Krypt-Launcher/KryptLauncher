// Discord Rich Presence page. The Rust side (discord_rpc.rs) owns the socket and
// the saved file; this page edits the settings and tells it when the game runs.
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
let draft: DiscordConfig | undefined
let status: Status
let busy = false
let mode: Mode = 'launcher'
let startedAt: number | null = null
let lastError = ''

const tx = (source: string, ...args: (string | number)[]) => esc(t(source, ...args))
const nowSecs = () => Math.floor(Date.now() / 1000)
const dirty = () => !!saved && !!draft && JSON.stringify(saved) !== JSON.stringify(draft)

export async function loadDiscord(rerender: () => unknown): Promise<void> {
  try {
    saved = await invoke<DiscordConfig>('discord_load')
    draft = { ...saved }
  } catch (error) {
    status = { text: String(error), error: true }
  }
  rerender()
}

/** Loads the saved settings and shows the launcher status. Called once at startup. */
export async function initDiscord(onChange: () => unknown): Promise<void> {
  try {
    saved = await invoke<DiscordConfig>('discord_load')
    draft = { ...saved }
  } catch {
    // The page shows the error when opened.
  }
  await syncPresence('launcher')
  onChange()
}

/** One line for the dashboard: whether the Discord status is on and working. */
export function presenceSummary(): { dot: 'ok' | 'warn' | 'hollow'; text: string } {
  if (!saved || !saved.enabled) return { dot: 'hollow', text: t('Discord status off') }
  if (!saved.applicationId) return { dot: 'warn', text: t('Application ID missing') }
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

function field(key: keyof DiscordConfig, label: string, help: string, placeholder = '', max = 128): string {
  const value = draft ? String(draft[key]) : ''
  return `
    <div class="setting-row discord-row">
      <div class="setting-info">
        <label class="setting-label" for="discord-${key}">${tx(label)}</label>
        <p class="setting-desc">${tx(help)}</p>
      </div>
      <input class="input" id="discord-${key}" data-discord="${key}" spellcheck="false" maxlength="${max}"
        value="${esc(value)}" placeholder="${esc(placeholder)}"${busy ? ' disabled' : ''}>
    </div>`
}

function toggle(key: keyof DiscordConfig, label: string, help: string): string {
  return `
    <div class="setting-row discord-row">
      <div class="setting-info">
        <span class="setting-label">${tx(label)}</span>
        <p class="setting-desc">${tx(help)}</p>
      </div>
      <span class="switch">
        <input type="checkbox" role="switch" id="discord-${key}" data-discord-switch="${key}" aria-label="${tx(label)}"${draft?.[key] ? ' checked' : ''}${busy ? ' disabled' : ''}>
        <span class="switch-track" aria-hidden="true"></span>
      </span>
    </div>`
}

function statusPill(): string {
  if (!saved) return `<span class="dot hollow"></span><span>${tx('Loading…')}</span>`
  if (!saved.enabled) return `<span class="dot hollow"></span><span>${tx('Off')}</span>`
  if (!saved.applicationId) return `<span class="dot warn"></span><span>${tx('Application ID missing')}</span>`
  if (lastError) return `<span class="dot warn"></span><span>${tx('Discord not reachable')}</span>`
  return `<span class="dot ok"></span><span>${mode === 'playing' ? tx('Showing: in game') : tx('Showing: in the launcher')}</span>`
}

export function renderDiscordPane(): string {
  const notice = status
    ? `<p class="discord-status${status.error ? ' is-error' : ''}" role="status">${esc(status.text)}</p>`
    : lastError && saved?.enabled
      ? `<p class="discord-status is-error" role="status">${esc(t(lastError))}</p>`
      : ''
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
          <button type="button" class="btn sm" data-action="open-link" data-link="discord-developers">${icons.arrowRight}<span>${tx('Discord Developer Portal')}</span></button>
          <button type="button" class="btn sm" data-action="discord-test"${busy || !draft ? ' disabled' : ''}>${icons.spark}<span>${tx('Test')}</span></button>
          <button type="button" class="btn primary" data-action="discord-save"${busy || !dirty() ? ' disabled' : ''}>${icons.check}<span>${tx('Save')}</span></button>
        </div>
      </section>
      ${notice}
      <section class="card" aria-label="${tx('Connection')}">
        <div class="card-head"><span class="section-title">${tx('Connection')}</span></div>
        ${toggle('enabled', 'Enable Rich Presence', 'Turns the Discord status on or off.')}
        ${field('applicationId', 'Application ID', 'Create an application in the Discord Developer Portal and copy its Application ID (General Information).', '123456789012345678', 20)}
      </section>
      <section class="card" aria-label="${tx('Texts')}">
        <div class="card-head"><span class="section-title">${tx('Texts')}</span></div>
        ${field('details', 'In game: first line', 'Shown while the game runs.', 'Joue à GTA VI')}
        ${field('state', 'In game: second line', 'Shown under the first line.', 'Vice City')}
        ${toggle('showInLauncher', 'Show while in the launcher', 'Also show a status when the launcher is open but the game is not running.')}
        ${field('launcherDetails', 'Launcher text', 'Shown while you are in the launcher.', 'Dans le launcher')}
        ${toggle('showElapsed', 'Show elapsed time', 'Discord counts the time since the game started.')}
        <p class="setting-desc discord-note">${tx('Character and chapter cannot be shown yet: the game does not share them with the launcher.')}</p>
      </section>
      <section class="card" aria-label="${tx('Images')}">
        <div class="card-head"><span class="section-title">${tx('Images')}</span></div>
        ${field('largeImage', 'Large image', 'Name of an image uploaded in Rich Presence > Art Assets, or an https:// link.', 'krypt', 256)}
        ${field('largeText', 'Large image text', 'Shown when hovering the large image.', 'Krypt')}
        ${field('smallImage', 'Small image', 'Optional small round image in the corner.', '', 256)}
        ${field('smallText', 'Small image text', 'Shown when hovering the small image.')}
      </section>
      <section class="card" aria-label="${tx('Buttons')}">
        <div class="card-head"><span class="section-title">${tx('Buttons')}</span></div>
        ${field('button1Label', 'Button 1 label', 'Up to 32 characters. Leave empty for no button.', '', 32)}
        ${field('button1Url', 'Button 1 link', 'Must start with https://', 'https://discord.gg/…', 512)}
        ${field('button2Label', 'Button 2 label', 'Up to 32 characters. Leave empty for no button.', '', 32)}
        ${field('button2Url', 'Button 2 link', 'Must start with https://', 'https://', 512)}
        <p class="setting-desc discord-note">${tx('Discord does not show buttons on your own profile, only to other people.')}</p>
      </section>
    </div>`
}

/** Handles typing and switches on this page. Returns true when the event was ours. */
export function handleDiscordInput(target: HTMLInputElement, refreshButtons: () => void): boolean {
  if (!draft) return false
  const key = (target.dataset.discord ?? target.dataset.discordSwitch) as keyof DiscordConfig | undefined
  if (!key || !(key in draft)) return false
  if (target.dataset.discordSwitch) (draft[key] as boolean) = target.checked
  else (draft[key] as string) = target.value
  status = undefined
  refreshButtons()
  return true
}

/** Updates only the Save button so typing never loses focus. */
export function refreshDiscordButtons(root: ParentNode): void {
  const save = root.querySelector<HTMLButtonElement>('[data-action="discord-save"]')
  if (save) save.disabled = busy || !dirty()
}

export async function runDiscordAction(name: string, rerender: () => unknown): Promise<boolean> {
  if (name !== 'discord-save' && name !== 'discord-test') return false
  if (!draft || busy) return true
  busy = true
  rerender()
  const config = { ...draft, applicationId: draft.applicationId.trim() }
  try {
    if (name === 'discord-save') {
      await invoke<void>('discord_save', { config })
      saved = { ...config }
      draft = { ...config }
      status = { text: t('Saved.'), error: false }
      await syncPresence(mode)
      if (lastError && saved.enabled) status = { text: t('Saved, but Discord did not answer: {0}', lastError), error: true }
    } else {
      await invoke<void>('discord_test', { config })
      lastError = ''
      status = { text: t('Sent to Discord. Check your profile; it can take a few seconds.'), error: false }
    }
  } catch (error) {
    status = { text: t(String(error)), error: true }
  } finally {
    busy = false
    rerender()
  }
  return true
}
