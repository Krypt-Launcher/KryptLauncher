// ReShade page. The Rust side (reshade.rs) downloads ReShade from reshade.me on
// this PC, checks it, installs it beside krypt.exe and keeps a manifest and
// backups. This page shows the real state and asks before risky changes.
import { invoke } from '@tauri-apps/api/core'
import { icons } from './controls'
import { confirmDialog } from './dlss'
import { t } from './i18n'
import { esc } from './ui'

interface Preset {
  id: string
  name: string
  description: string
  version: string
}

interface Status {
  gameFound: boolean
  api: string | null
  installed: boolean
  installedVersion: string | null
  latestVersion: string
  managed: boolean
  foreignDll: boolean
  damaged: string[]
  activePreset: string | null
  presets: Preset[]
  backups: string[]
}

const FOREIGN_DLL = 'Another dxgi.dll is already next to krypt.exe.'

let status: Status | undefined
let loading = false
let busy = ''
let chosen = 'krypt-neon'
let message: { text: string; error: boolean } | undefined

const tx = (source: string, ...args: (string | number)[]) => esc(t(source, ...args))

/** Whether ReShade is installed next to krypt.exe (null until checked). */
export function reshadeInstalled(): boolean | null {
  return status ? !!status.installed : null
}

export async function loadReshade(larpExe: string, rerender: () => unknown): Promise<void> {
  if (loading || !larpExe) {
    rerender()
    return
  }
  loading = true
  rerender()
  try {
    status = await invoke<Status>('reshade_status', { larpExe })
    if (status.activePreset && status.presets.some(p => p.id === status!.activePreset)) chosen = status.activePreset
  } catch (error) {
    message = { text: t(String(error)), error: true }
  } finally {
    loading = false
    rerender()
  }
}

function backupDate(id: string): string {
  const seconds = Number(id.split('-')[0])
  return Number.isFinite(seconds)
    ? new Date(seconds * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
    : id
}

function summary(): { dot: string; text: string } {
  if (!status) return { dot: 'hollow', text: loading ? t('Checking…') : t('Not checked') }
  if (status.foreignDll) return { dot: 'warn', text: t('Another dxgi.dll is present') }
  if (!status.installed) return { dot: 'hollow', text: t('Not installed') }
  if (status.damaged.length) return { dot: 'warn', text: t('Repair required') }
  return { dot: 'ok', text: t('ReShade {0} installed', status.installedVersion ?? '') }
}

export function renderReshadePane(larpExe: string): string {
  const s = status
  const head = summary()
  const note = message
    ? `<p class="discord-status${message.error ? ' is-error' : ''}" role="status">${esc(message.text)}</p>`
    : ''
  const disabled = !!busy || loading || !larpExe || !s?.gameFound
  const installLabel = !s?.installed ? t('Install ReShade') : s.damaged.length ? t('Repair ReShade') : t('Apply preset')
  const presets = (s?.presets ?? [])
    .map(
      p => `
      <label class="reshade-preset${chosen === p.id ? ' is-chosen' : ''}">
        <input type="radio" name="reshade-preset" value="${esc(p.id)}" data-reshade-preset${chosen === p.id ? ' checked' : ''}${busy ? ' disabled' : ''}>
        <span class="reshade-preset-name">${tx(p.name)} <small>v${esc(p.version)}</small>${s?.activePreset === p.id && s.installed ? `<span class="reshade-active">${tx('Active')}</span>` : ''}</span>
        <span class="setting-desc">${tx(p.description)}</span>
      </label>`,
    )
    .join('')
  return `
    <div class="runtimes-stack reshade-pane">
      <section class="runtimes-header-bar">
        <div class="runtimes-summary">
          <div class="runtimes-summary-top">
            <span class="card-title">ReShade</span>
            <span class="readiness-pill"><span class="dot ${head.dot}"></span><span>${esc(head.text)}</span></span>
          </div>
          <p class="runtime-detail">${tx('Downloaded on your PC from reshade.me (official site), never shipped with Krypt. Press Home in game to open the ReShade menu.')}</p>
        </div>
        <div class="runtimes-top-actions">
          <button type="button" class="btn sm" data-action="reshade-refresh"${loading || busy ? ' disabled' : ''}>${icons.refresh}<span>${tx('Recheck')}</span></button>
          ${s?.installed ? `<button type="button" class="btn sm" data-action="reshade-uninstall"${disabled ? ' disabled' : ''}>${icons.close}<span>${tx('Uninstall')}</span></button>` : ''}
          <button type="button" class="btn primary" data-action="reshade-install"${disabled ? ' disabled' : ''}>${busy === 'reshade-install' ? `<span class="dot live"></span><span>${tx('Installing…')}</span>` : `${icons.download}<span>${esc(installLabel)}</span>`}</button>
        </div>
      </section>
      ${note}
      ${!larpExe ? `<p class="discord-status is-error">${tx('Choose krypt.exe on the Play page first.')}</p>` : ''}
      <section class="card" aria-label="${tx('Detection')}">
        <div class="card-head"><span class="section-title">${tx('Detection')}</span></div>
        <div class="setting-row">
          <div class="setting-info"><span class="setting-label">${tx('Game')}</span><p class="setting-desc">krypt.exe</p></div>
          <span class="readiness-pill"><span class="dot ${s?.gameFound ? 'ok' : 'warn'}"></span><span>${s ? (s.gameFound ? tx('Found') : tx('Not found')) : '…'}</span></span>
        </div>
        <div class="setting-row">
          <div class="setting-info"><span class="setting-label">${tx('Graphics API')}</span><p class="setting-desc">${tx('ReShade is installed as dxgi.dll, which works for Direct3D 12.')}</p></div>
          <span class="readiness-pill"><span class="dot ${s?.api ? 'ok' : 'hollow'}"></span><span>${esc(s?.api ?? t('Unknown'))}</span></span>
        </div>
        <div class="setting-row">
          <div class="setting-info"><span class="setting-label">${tx('Version')}</span><p class="setting-desc">${tx('Version Krypt installs: {0}', s?.latestVersion ?? '…')}</p></div>
          <span class="readiness-pill"><span class="dot ${s?.installed ? 'ok' : 'hollow'}"></span><span>${esc(s?.installedVersion ?? t('Not installed'))}</span></span>
        </div>
        ${s?.damaged.length ? `<p class="setting-desc discord-note">${tx('Changed or missing files: {0}', s.damaged.join(', '))}</p>` : ''}
        <p class="setting-desc discord-note">${tx('If the game crashes with DLSS frame generation turned on, uninstall ReShade: both hook into the same graphics layer.')}</p>
      </section>
      <section class="card" aria-label="${tx('Presets')}">
        <div class="card-head"><span class="section-title">${tx('Presets')}</span></div>
        <div class="reshade-presets">${presets || `<div class="empty-state">${tx('Checking…')}</div>`}</div>
      </section>
      <section class="card" aria-label="${tx('Backups')}">
        <div class="card-head"><span class="section-title">${tx('Backups')}</span></div>
        ${
          s?.backups.length
            ? s.backups
                .slice(0, 8)
                .map(
                  id => `
          <div class="setting-row">
            <div class="setting-info"><span class="setting-label">${esc(backupDate(id))}</span></div>
            <button type="button" class="btn sm" data-action="reshade-restore" data-backup="${esc(id)}"${disabled ? ' disabled' : ''}>${icons.revert}<span>${tx('Restore')}</span></button>
          </div>`,
                )
                .join('')
            : `<div class="empty-state">${tx('No backup yet. One is made automatically before each change.')}</div>`
        }
      </section>
    </div>`
}

export function handleReshadeInput(target: HTMLInputElement, rerender: () => unknown): boolean {
  if (!('reshadePreset' in target.dataset)) return false
  chosen = target.value
  rerender()
  return true
}

export async function runReshadeAction(
  name: string,
  button: HTMLButtonElement | undefined,
  larpExe: string,
  rerender: () => unknown,
): Promise<void> {
  if (busy) return
  if (name === 'reshade-refresh') {
    message = undefined
    await loadReshade(larpExe, rerender)
    return
  }
  busy = name
  message = undefined
  rerender()
  try {
    if (name === 'reshade-install') {
      const installed = !!status?.installed && !status.damaged.length
      if (!installed) {
        const ok = await confirmDialog(
          t('Install ReShade next to krypt.exe?'),
          t('Krypt downloads ReShade {0} from reshade.me, checks it, and adds dxgi.dll, ReShade.ini and shaders next to krypt.exe. Existing files are backed up first.', status?.latestVersion ?? ''),
          t('Install'),
        )
        if (!ok) return
      }
      let result: string
      try {
        result = await invoke<string>('reshade_install', { larpExe, preset: chosen, replaceForeign: false })
      } catch (error) {
        if (String(error) !== FOREIGN_DLL) throw error
        const replace = await confirmDialog(
          t('Replace the other dxgi.dll?'),
          t('Another dxgi.dll (another ReShade or a mod) is already next to krypt.exe. Krypt can back it up and replace it. You can restore it later from Backups.'),
          t('Back up and replace'),
          true,
        )
        if (!replace) return
        result = await invoke<string>('reshade_install', { larpExe, preset: chosen, replaceForeign: true })
      }
      message = { text: result === 'already' ? t('Preset applied. ReShade was already installed.') : t('ReShade installed. Press Home in game to open its menu.'), error: false }
    } else if (name === 'reshade-uninstall') {
      const ok = await confirmDialog(
        t('Uninstall ReShade?'),
        t('Removes the ReShade files Krypt installed next to krypt.exe. They are backed up first.'),
        t('Uninstall'),
        true,
      )
      if (!ok) return
      await invoke<void>('reshade_uninstall', { larpExe })
      message = { text: t('ReShade uninstalled.'), error: false }
    } else if (name === 'reshade-restore') {
      const ok = await confirmDialog(
        t('Restore this backup?'),
        t('The current ReShade files are backed up first, then replaced by this backup. Close the game before you continue.'),
        t('Restore'),
      )
      if (!ok) return
      await invoke<void>('reshade_restore', { larpExe, id: button?.dataset.backup ?? '' })
      message = { text: t('Backup restored.'), error: false }
    }
  } catch (error) {
    message = { text: t(String(error)), error: true }
  } finally {
    busy = ''
    rerender()
  }
  await loadReshade(larpExe, rerender)
}
