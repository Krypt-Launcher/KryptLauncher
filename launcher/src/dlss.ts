// NVIDIA DLSS page. Installs and updates go through the verified runtime
// packages (NVIDIA's own GitHub, SHA-256 pinned); this page adds real file
// versions, a compatibility check for the player's GPU, and backups.
import { invoke } from '@tauri-apps/api/core'
import { icons } from './controls'
import { t } from './i18n'
import type { Hardware, Package } from './types'
import { esc } from './ui'

interface FileInfo {
  path: string
  present: boolean
  version: string | null
  size: number | null
}

interface Backup {
  id: string
  created: number
  reason: string
  files: { path: string; sha256: string; version: string | null }[]
}

interface Status {
  files: FileInfo[]
  backups: Backup[]
}

const PACKAGES = ['dlss', 'dlss-rr', 'streamline'] as const

let status: Status | undefined
let packages: Package[] = []
let loading = false
let busy = ''
let message: { text: string; error: boolean } | undefined

const tx = (source: string, ...args: (string | number)[]) => esc(t(source, ...args))

/** A modal yes/no question. Resolves true only when the player confirms. */
export function confirmDialog(title: string, body: string, confirmLabel: string, danger = false): Promise<boolean> {
  return new Promise(resolve => {
    const dialog = document.createElement('dialog')
    dialog.className = 'version-picker krypt-confirm'
    dialog.innerHTML = `
      <h2>${esc(title)}</h2>
      <p>${esc(body)}</p>
      <div class="version-actions">
        <button class="btn" type="button" autofocus>${tx('Cancel')}</button>
        <button class="btn primary${danger ? ' danger' : ''}" type="button">${esc(confirmLabel)}</button>
      </div>`
    let ok = false
    const [cancel, action] = dialog.querySelectorAll('button')
    cancel.onclick = () => dialog.close()
    action.onclick = () => {
      ok = true
      dialog.close()
    }
    dialog.onclose = () => {
      dialog.remove()
      resolve(ok)
    }
    document.getElementById('app')?.append(dialog) ?? document.body.append(dialog)
    dialog.showModal()
  })
}

/** RTX generation from the GPU name: 20, 30, 40, 50… or null when not an RTX card. */
export function rtxSeries(gpu: string | null | undefined): number | null {
  const match = /RTX\s*(?:PRO\s*)?(\d{2})\d{2}/i.exec(gpu ?? '')
  if (match) return Number(match[1])
  return /RTX/i.test(gpu ?? '') ? 0 : null
}

type Support = { dot: 'ok' | 'warn' | 'bad' | 'hollow'; text: string }

export function compatibility(hardware: Hardware | undefined): { feature: string; support: Support; note: string }[] {
  const nvidia = hardware?.vendorId === 0x10de
  const series = rtxSeries(hardware?.gpu)
  const rtx = nvidia && series !== null
  const no = (text: string): Support => ({ dot: 'bad', text })
  const yes: Support = { dot: 'ok', text: t('Compatible') }
  const unknown: Support = { dot: 'hollow', text: t('Unknown') }
  if (!hardware) {
    return [{ feature: 'DLSS', support: unknown, note: t('Detecting your graphics card…') }]
  }
  return [
    {
      feature: t('DLSS Super Resolution'),
      support: rtx ? yes : no(t('Needs a GeForce RTX card')),
      note: t('Renders at a lower resolution and rebuilds a sharp image.'),
    },
    {
      feature: t('DLSS Ray Reconstruction'),
      support: rtx ? yes : no(t('Needs a GeForce RTX card')),
      note: t('Cleaner reflections and lighting.'),
    },
    {
      feature: t('DLSS Frame Generation'),
      support: !rtx
        ? no(t('Needs a GeForce RTX card'))
        : series !== null && series >= 40
          ? yes
          : { dot: 'warn', text: t('Only with the community MFG-Unlocker') },
      note: t('Adds generated frames. Official on RTX 40 and 50.'),
    },
    {
      feature: t('DLSS Multi Frame Generation'),
      support: !rtx
        ? no(t('Needs a GeForce RTX card'))
        : series !== null && series >= 50
          ? yes
          : { dot: 'warn', text: t('Only with the community MFG-Unlocker') },
      note: t('Up to 3 generated frames. Official on RTX 50.'),
    },
    {
      feature: 'DLSS 5',
      support: { dot: 'hollow', text: t('Not available for this game') },
      note: t('DLSS 5 must be built into a game by its developers with NVIDIA Streamline. Replacing a DLL cannot turn it on, so Krypt does not offer it.'),
    },
  ]
}

export async function loadDlss(larpExe: string, rerender: () => unknown): Promise<void> {
  if (loading) return
  loading = true
  rerender()
  try {
    const [next, all] = await Promise.all([
      invoke<Status>('dlss_status', { larpExe }),
      invoke<Package[]>('runtime_status', { larpExe }),
    ])
    status = next
    packages = all.filter(p => (PACKAGES as readonly string[]).includes(p.id))
  } catch (error) {
    message = { text: t(String(error)), error: true }
  } finally {
    loading = false
    rerender()
  }
}

function formatDate(seconds: number): string {
  return new Date(seconds * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

function packageRow(pkg: Package): string {
  const dot = pkg.status === 'Verified' ? 'ok' : pkg.status === 'Installed' ? 'warn' : 'hollow'
  const label = pkg.status === 'Verified' ? t('Verified') : pkg.status === 'Installed' ? t('Repair required') : t('Not installed')
  const files = status?.files.filter(f => f.path.startsWith(pkg.folder + '/')) ?? []
  const versions = files
    .filter(f => f.present)
    .map(f => `<span class="dlss-file"><code>${esc(f.path.split('/').pop())}</code> ${esc(f.version ?? t('version unknown'))}</span>`)
    .join('')
  const action = pkg.status === 'Verified' ? '' : `
    <button type="button" class="btn sm primary" data-action="dlss-install" data-package="${esc(pkg.id)}"${busy ? ' disabled' : ''}>
      ${icons.download}<span>${pkg.status === 'Missing' ? tx('Install') : tx('Repair')}</span>
    </button>`
  return `
    <div class="setting-row dlss-row">
      <div class="setting-info">
        <div class="setting-label-row">
          <span class="dot ${dot}"></span>
          <span class="setting-label">${tx(pkg.title)}</span>
          <span class="path-state-inline">${esc(label)}</span>
        </div>
        <p class="setting-desc">${tx(pkg.detail)}</p>
        ${versions ? `<p class="setting-desc dlss-versions">${versions}</p>` : ''}
      </div>
      ${action}
    </div>`
}

export function renderDlssPane(hardware: Hardware | undefined, larpExe: string): string {
  const compat = compatibility(hardware)
  const backups = status?.backups ?? []
  const note = message
    ? `<p class="discord-status${message.error ? ' is-error' : ''}" role="status">${esc(message.text)}</p>`
    : ''
  const anyFile = status?.files.some(f => f.present) ?? false
  return `
    <div class="runtimes-stack dlss-pane">
      <section class="runtimes-header-bar">
        <div class="runtimes-summary">
          <div class="runtimes-summary-top">
            <span class="card-title">NVIDIA DLSS</span>
            <span class="readiness-pill"><span class="dot ${hardware?.vendorId === 0x10de ? 'ok' : 'hollow'}"></span><span>${esc(hardware?.gpu ?? t('Detecting your graphics card…'))}</span></span>
          </div>
          <p class="runtime-detail">${tx('Files come only from NVIDIA’s official GitHub and are checked with SHA-256. Your current files are backed up before every update.')}</p>
        </div>
        <div class="runtimes-top-actions">
          <button type="button" class="btn sm" data-action="dlss-refresh"${loading || busy ? ' disabled' : ''}>${icons.refresh}<span>${tx('Recheck')}</span></button>
          <button type="button" class="btn sm" data-action="dlss-backup"${!anyFile || busy || !larpExe ? ' disabled' : ''}>${icons.copy}<span>${tx('Back up now')}</span></button>
        </div>
      </section>
      ${note}
      ${!larpExe ? `<p class="discord-status is-error">${tx('Choose krypt.exe on the Play page first.')}</p>` : ''}
      <section class="card" aria-label="${tx('Compatibility')}">
        <div class="card-head"><span class="section-title">${tx('Compatibility')}</span></div>
        ${compat
          .map(
            row => `
          <div class="setting-row">
            <div class="setting-info">
              <span class="setting-label">${esc(row.feature)}</span>
              <p class="setting-desc">${esc(row.note)}</p>
            </div>
            <span class="readiness-pill"><span class="dot ${row.support.dot}"></span><span>${esc(row.support.text)}</span></span>
          </div>`,
          )
          .join('')}
      </section>
      <section class="card" aria-label="${tx('Installed files')}">
        <div class="card-head"><span class="section-title">${tx('Installed files')}</span></div>
        ${loading && !packages.length ? `<div class="empty-state">${tx('Checking…')}</div>` : packages.map(packageRow).join('')}
      </section>
      <section class="card" aria-label="${tx('Backups')}">
        <div class="card-head"><span class="section-title">${tx('Backups')}</span></div>
        ${
          backups.length
            ? backups
                .map(
                  b => `
          <div class="setting-row">
            <div class="setting-info">
              <span class="setting-label">${esc(formatDate(b.created))}</span>
              <p class="setting-desc">${esc(b.files.map(f => `${f.path.split('/').pop()} ${f.version ?? ''}`.trim()).join(' · '))}</p>
            </div>
            <button type="button" class="btn sm" data-action="dlss-restore" data-backup="${esc(b.id)}"${busy ? ' disabled' : ''}>${icons.revert}<span>${tx('Restore')}</span></button>
          </div>`,
                )
                .join('')
            : `<div class="empty-state">${tx('No backup yet. One is made automatically before each update.')}</div>`
        }
      </section>
    </div>`
}

export async function runDlssAction(
  name: string,
  button: HTMLButtonElement | undefined,
  larpExe: string,
  rerender: () => unknown,
): Promise<void> {
  if (busy) return
  if (name === 'dlss-refresh') {
    message = undefined
    await loadDlss(larpExe, rerender)
    return
  }
  busy = name
  rerender()
  try {
    if (name === 'dlss-backup') {
      const made = await invoke<Backup | null>('dlss_backup', { larpExe, reason: 'manual' })
      message = { text: made ? t('Backup saved.') : t('No DLSS files to back up yet.'), error: false }
    } else if (name === 'dlss-install') {
      const id = button?.dataset.package ?? ''
      await invoke<Backup | null>('dlss_backup', { larpExe, reason: 'before update ' + id })
      await invoke<Package[]>('install_runtimes', { larpExe, id })
      message = { text: t('Installed and verified.'), error: false }
    } else if (name === 'dlss-restore') {
      const id = button?.dataset.backup ?? ''
      const ok = await confirmDialog(
        t('Restore this DLSS backup?'),
        t('The current DLSS files are backed up first, then replaced by this backup. Close the game before you continue.'),
        t('Restore'),
      )
      if (ok) {
        await invoke<Backup>('dlss_restore', { larpExe, id })
        message = { text: t('Backup restored. Runtimes may show “Repair required” until you update again.'), error: false }
      }
    }
  } catch (error) {
    message = { text: t(String(error)), error: true }
  } finally {
    busy = ''
  }
  await loadDlss(larpExe, rerender)
}
