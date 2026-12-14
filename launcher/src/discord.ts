// Discord Rich Presence. The Rust side (discord_rpc.rs) owns the socket and the
// fixed Krypt texts; presence is always on, because it is how friends find the
// server. This module only tells the backend what the player is doing.
import { invoke } from '@tauri-apps/api/core'
import { getLanguage, t } from './i18n'

type Mode = 'off' | 'launcher' | 'playing'

let ready = false
let mode: Mode = 'launcher'
let startedAt: number | null = null
let lastError = ''

const nowSecs = () => Math.floor(Date.now() / 1000)

/** Shows the launcher status in Discord. Called once at startup. */
export async function initDiscord(onChange: () => unknown): Promise<void> {
  await syncPresence('launcher')
  ready = true
  onChange()
}

/** One line for the dashboard: whether Discord received the status. */
export function presenceSummary(): { dot: 'ok' | 'warn' | 'hollow'; text: string } {
  if (!ready) return { dot: 'hollow', text: t('Loading…') }
  if (lastError) return { dot: 'warn', text: t('Discord not reachable') }
  return { dot: 'ok', text: t('Discord status on') }
}

/** Tells Discord what the player is doing. Never throws: presence must not block the game. */
export async function syncPresence(next: Mode): Promise<void> {
  if (next !== mode || startedAt === null) startedAt = nowSecs()
  mode = next
  try {
    await invoke<void>('discord_update', { mode, startedAt, language: getLanguage() })
    lastError = ''
  } catch (error) {
    lastError = String(error)
  }
}

/** Sends the same status again, in the launcher's new language. */
export function resendPresence(): Promise<void> {
  return syncPresence(mode)
}
