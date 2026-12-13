// Player profiles: who is playing on this PC. Each profile has its own game
// saves, trophies, statistics and in-game name (src-tauri/src/profiles.rs).
// Shown at the top of the Statistics page and as a chip in the side menu.
import { invoke } from '@tauri-apps/api/core'
import { confirmDialog } from './dlss'
import { t } from './i18n'
import { formatPlaytime } from './trophies'
import { esc } from './ui'

interface Profile {
  id: string
  name: string
  color: string
  created: number
  seconds: number
  trophies: number
}

const tx = (source: string, ...args: (string | number)[]) => esc(t(source, ...args))

let active = 'main'
let list: Profile[] = []
let message: { text: string; error: boolean } | undefined
let busy = false
let editing: string | null = null

export function activeProfile(): Profile | undefined {
  return list.find(p => p.id === active)
}

export async function loadProfiles(): Promise<void> {
  try {
    ;[active, list] = await invoke<[string, Profile[]]>('profiles_overview')
  } catch (error) {
    message = { text: String(error), error: true }
  }
}

function avatar(p: Profile, size = 36): string {
  const initial = [...p.name.trim()][0]?.toUpperCase() ?? '?'
  return `<span class="profile-avatar" style="--size:${size}px;--tone:${esc(p.color)}" aria-hidden="true">${esc(initial)}</span>`
}

/** Small chip for the side menu: who is playing, opens the profile list. */
export function profileChip(): string {
  const p = activeProfile()
  if (!p) return ''
  return `<button type="button" class="profile-chip" data-tab="Stats" title="${tx('Change player')}">
    ${avatar(p, 26)}<span class="profile-chip-name">${esc(p.name)}</span>
  </button>`
}

export function renderProfilesSection(): string {
  const note = message
    ? `<p class="discord-status${message.error ? ' is-error' : ''}" role="status">${esc(message.text)}</p>`
    : ''
  const rows = list
    .map(p => {
      const isActive = p.id === active
      const name =
        editing === p.id
          ? `<input class="input profile-rename" id="profile-rename" maxlength="15" value="${esc(p.name)}" aria-label="${tx('Profile name')}">`
          : `<span class="profile-name">${esc(p.name)}</span>`
      const actions =
        editing === p.id
          ? `<button type="button" class="btn sm primary" data-action="profiles-rename-save" data-profile="${esc(p.id)}"${busy ? ' disabled' : ''}>${tx('Save')}</button>
             <button type="button" class="btn sm ghost" data-action="profiles-rename-cancel">${tx('Cancel')}</button>`
          : `${isActive ? `<span class="profile-active">${tx('Current player')}</span>` : `<button type="button" class="btn sm" data-action="profiles-switch" data-profile="${esc(p.id)}"${busy ? ' disabled' : ''}>${tx('Play as {0}', p.name)}</button>`}
             <button type="button" class="btn sm ghost" data-action="profiles-rename" data-profile="${esc(p.id)}"${busy ? ' disabled' : ''}>${tx('Rename')}</button>
             ${p.id === 'main' ? '' : `<button type="button" class="btn sm ghost" data-action="profiles-delete" data-profile="${esc(p.id)}"${busy ? ' disabled' : ''}>${tx('Delete')}</button>`}`
      return `<li class="profile-row${isActive ? ' is-active' : ''}">
        ${avatar(p)}
        <div class="profile-info">${name}
          <span class="profile-meta">${tx('{0} of play', formatPlaytime(p.seconds))} · ${tx('{0} trophies', p.trophies)}</span>
        </div>
        <div class="profile-actions">${actions}</div>
      </li>`
    })
    .join('')
  return `
    <section class="card profiles-card" aria-label="${tx('Who is playing')}">
      <div class="trophy-toolbar"><span class="section-title">${tx('Who is playing')}</span></div>
      ${note}
      <ul class="profile-list">${rows}</ul>
      <div class="profile-new">
        <input class="input" id="profile-new-name" maxlength="15" placeholder="${tx('New player name')}" aria-label="${tx('New player name')}"${busy || list.length >= 8 ? ' disabled' : ''}>
        <button type="button" class="btn sm" data-action="profiles-create"${busy || list.length >= 8 ? ' disabled' : ''}>${tx('Add a player')}</button>
      </div>
      <p class="setting-desc profile-note">${tx('Each player has their own saves, trophies, statistics and name in the game. Change player before starting the game.')}</p>
    </section>`
}

function value(id: string): string {
  return (document.getElementById(id) as HTMLInputElement | null)?.value ?? ''
}

/** Returns true when `name` was a profile action. `onSwitch` reloads data that depends on the player. */
export async function runProfilesAction(
  name: string,
  button: HTMLButtonElement | undefined,
  rerender: () => unknown,
  onSwitch: () => Promise<void>,
): Promise<boolean> {
  if (!name.startsWith('profiles-')) return false
  const id = button?.dataset.profile ?? ''
  if (name === 'profiles-rename') {
    editing = id
    rerender()
    document.getElementById('profile-rename')?.focus()
    return true
  }
  if (name === 'profiles-rename-cancel') {
    editing = null
    rerender()
    return true
  }
  if (busy) return true
  busy = true
  message = undefined
  try {
    switch (name) {
      case 'profiles-create':
        await invoke('profiles_create', { name: value('profile-new-name') })
        message = { text: t('Player added.'), error: false }
        break
      case 'profiles-rename-save':
        await invoke('profiles_rename', { id, name: value('profile-rename') })
        editing = null
        break
      case 'profiles-switch':
        await invoke('profiles_switch', { id })
        await onSwitch()
        break
      case 'profiles-delete': {
        const p = list.find(x => x.id === id)
        const ok = await confirmDialog(
          t('Delete {0}?', p?.name ?? ''),
          t('Their saves, trophies and statistics are moved to a “_deleted” folder, not erased.'),
          t('Delete'),
          true,
        )
        if (!ok) break
        await invoke('profiles_delete', { id })
        await onSwitch()
        break
      }
    }
  } catch (error) {
    message = { text: t(String(error)), error: true }
  } finally {
    busy = false
  }
  await loadProfiles()
  rerender()
  return true
}
