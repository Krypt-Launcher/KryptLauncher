// NVIDIA DLSS page. Installs and updates go through the verified runtime
// packages (NVIDIA's own GitHub, SHA-256 pinned); this page adds real file
// versions, a compatibility check for the player's GPU, and backups.
import { invoke } from '@tauri-apps/api/core'
import { getCurrentWebview } from '@tauri-apps/api/webview'
import { open } from '@tauri-apps/plugin-dialog'
import { icons } from './controls'
import { t } from './i18n'
import type { Config, Hardware, Package } from './types'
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

// DLSS 5: a file the player adds themselves (see src-tauri/src/dlss5.rs).
interface Dlss5Inspection {
  fileName: string
  size: number
  sha256: string
  version: string | null
  originalName: string | null
  signer: string | null
  errors: string[]
  warnings: string[]
}

interface Dlss5Entry {
  version: string | null
  sha256: string
  added: number
  sourceName: string
  signer: string
  forced: boolean
  backupId: string | null
}

interface Dlss5Status {
  gameKey: string
  installed: Dlss5Inspection | null
  /** The openNR build for RTX 20/30/40 is in place and verified. */
  compat: boolean
  profile: { enabled: boolean; history: Dlss5Entry[] }
}

type Placed = 'ok' | 'missing' | 'changed'

const PACKAGES = ['dlss', 'dlss-rr', 'streamline', 'dlss-latewarp', 'dlss-nr', 'dlss-nr-compat'] as const
/** The two DLSS 5 downloads (as in VODKA 0.7.6): NVIDIA-signed for RTX 50, openNR for RTX 20/30/40. */
const NR_PACKAGES = ['dlss-nr', 'dlss-nr-compat']

let status: Status | undefined
let packages: Package[] = []
let loading = false
let busy = ''
let message: { text: string; error: boolean; action?: 'admin' | 'defender' } | undefined
let dlss5: Dlss5Status | undefined
let dropListening = false

const tx = (source: string, ...args: (string | number)[]) => esc(t(source, ...args))

/** A modal yes/no question. Resolves true only when the player confirms. */
export function confirmDialog(
  title: string,
  body: string,
  confirmLabel: string,
  danger = false,
  rows: [string, string][] = [],
): Promise<boolean> {
  return new Promise(resolve => {
    const dialog = document.createElement('dialog')
    dialog.className = 'version-picker krypt-confirm'
    const list = rows.length
      ? `<ul class="krypt-confirm-list">${rows.map(([name, value]) => `<li><span>${esc(name)}</span><span>${esc(value)}</span></li>`).join('')}</ul>`
      : ''
    dialog.innerHTML = `
      <h2>${esc(title)}</h2>
      <p>${esc(body)}</p>
      ${list}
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

/** Size of a download for people: “276 MB”, or “size unknown”. */
export function downloadSize(bytes: number | null | undefined): string {
  if (!bytes) return t('size unknown')
  const mb = bytes / 1e6
  return t('{0} MB', mb < 10 ? mb.toFixed(1) : String(Math.round(mb)))
}

/**
 * Asks before any download: Krypt never downloads on its own. Lists each
 * package with its size and the total when every size is known.
 */
export async function confirmDownload(packages: Package[]): Promise<boolean> {
  if (!packages.length) return false
  const list = await withDownloadSizes(packages)
  const rows: [string, string][] = list.map(pkg => [
    pkg.status === 'Missing' ? pkg.title : t('{0} (update or repair)', pkg.title),
    pkg.size ? downloadSize(pkg.size) : '',
  ])
  const known = list.every(pkg => pkg.size)
  const total = list.reduce((sum, pkg) => sum + (pkg.size ?? 0), 0)
  if (list.length > 1 && total) rows.push([t('Total'), known ? downloadSize(total) : t('at least {0}', downloadSize(total))])
  return confirmDialog(
    list.length === 1 ? t('Download {0}?', list[0].title) : t('Download {0} components?', list.length),
    list.length === 1
      ? t('It comes from its official source and is checked (SHA-256) after the download. Nothing is downloaded without your OK.')
      : t('They come from their official sources and are checked (SHA-256) after the download. Nothing is downloaded without your OK.'),
    known && total ? t('Download {0}', downloadSize(total)) : t('Download'),
    false,
    rows,
  )
}

const remoteSizes = new Map<string, number>()

/**
 * Fills in the sizes the launcher does not pin (files fetched one by one
 * from GitHub): the official server is asked for them, without
 * downloading anything. Gives up after a few seconds; a size the server
 * does not give stays unknown and its cell stays empty.
 */
async function withDownloadSizes(list: Package[]): Promise<Package[]> {
  const ids = list.filter(pkg => !pkg.size && !remoteSizes.has(pkg.id)).map(pkg => pkg.id)
  if (ids.length) {
    const answer = invoke<{ id: string; size: number | null }[]>('runtime_download_sizes', { ids }).catch(() => [])
    const timeout = new Promise<{ id: string; size: number | null }[]>(resolve => setTimeout(() => resolve([]), 6000))
    for (const { id, size } of await Promise.race([answer, timeout])) if (size) remoteSizes.set(id, size)
  }
  return list.map(pkg => (pkg.size || !remoteSizes.has(pkg.id) ? pkg : { ...pkg, size: remoteSizes.get(pkg.id) }))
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
      support: !rtx
        ? no(t('Needs a GeForce RTX card'))
        : series !== null && series >= 50
          ? { dot: 'warn', text: t('Experimental · NVIDIA-signed version') }
          : { dot: 'warn', text: t('Experimental · openNR version') },
      note: t('RTX 50 uses the NVIDIA-signed file. RTX 20, 30 and 40 use the openNR build. Both download below in one click.'),
    },
  ]
}

export async function loadDlss(config: Config, rerender: () => unknown): Promise<void> {
  if (loading) return
  const larpExe = config.paths.larpExe
  listenForDrops(config, rerender)
  loading = true
  rerender()
  try {
    const [next, all, nr] = await Promise.all([
      invoke<Status>('dlss_status', { larpExe }),
      invoke<Package[]>('runtime_status', { larpExe }),
      invoke<Dlss5Status>('dlss5_status', { config }),
    ])
    status = next
    dlss5 = nr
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
  const series = hardware?.vendorId === 0x10de ? rtxSeries(hardware?.gpu) : null
  const compat = compatibility(hardware)
  const backups = status?.backups ?? []
  const note = message
    ? `<p class="discord-status${message.error ? ' is-error' : ''}" role="status">${esc(message.text)}${
        message.action === 'admin'
          ? ` <button type="button" class="btn sm" data-action="dlss5-admin">${tx('Restart as administrator')}</button>`
          : message.action === 'defender'
            ? ` <button type="button" class="btn sm" data-action="dlss5-defender">${tx('Open protection history')}</button>`
            : ''
      }</p>`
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
      ${renderDlss5(series, larpExe)}
      <section class="card" aria-label="${tx('Installed files')}">
        <div class="card-head"><span class="section-title">${tx('Installed files')}</span></div>
        ${loading && !packages.length ? `<div class="empty-state">${tx('Checking…')}</div>` : packages.filter(p => !NR_PACKAGES.includes(p.id)).map(packageRow).join('')}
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

function renderDlss5(series: number | null, larpExe: string): string {
  const file = dlss5?.installed
  const profile = dlss5?.profile
  const compat = !!dlss5?.compat
  const ready = (!!file && !file.errors.length) || compat
  const enabled = !!profile?.enabled && (!!file || compat)
  const off = busy || !larpExe ? ' disabled' : ''
  // RTX 50 gets the signed file first, RTX 20/30/40 the openNR build.
  const pick = series !== null && series >= 50 ? 'dlss-nr' : 'dlss-nr-compat'
  const nrRows = NR_PACKAGES.map(id => packages.find(p => p.id === id))
    .filter((p): p is Package => !!p)
    .map(pkg => {
      const done = pkg.status === 'Verified'
      const dot = done ? 'ok' : pkg.status === 'Installed' ? 'warn' : 'hollow'
      const label = done ? t('Verified') : pkg.status === 'Installed' ? t('Repair required') : t('Not installed')
      const forMe = pkg.id === pick
      return `
        <div class="setting-row dlss-row">
          <div class="setting-info">
            <div class="setting-label-row">
              <span class="dot ${dot}"></span>
              <span class="setting-label">${pkg.id === 'dlss-nr' ? tx('RTX 50 version (NVIDIA-signed)') : tx('RTX 20/30/40 version (openNR)')}</span>
              <span class="path-state-inline">${esc(label)}${forMe ? ` · ${tx('for your card')}` : ''}</span>
            </div>
            <p class="setting-desc">${pkg.id === 'dlss-nr'
              ? tx('nvngx_dlssnr.dll 310.9.16, signed by NVIDIA. Goes in the dlss folder.')
              : tx('Unsigned openNR build of nvngx_dlssnr.dll, checked by SHA-256. Kept in its own dlss-nr-compat folder.')} ${esc(downloadSize(pkg.size))}</p>
          </div>
          ${done ? '' : `<button type="button" class="btn sm${forMe ? ' primary' : ''}" data-action="dlss-install" data-package="${esc(pkg.id)}"${off}>
            ${icons.download}<span>${pkg.status === 'Missing' ? tx('Download') : tx('Repair')}</span>
          </button>`}
        </div>`
    })
    .join('')
  const fileLine = file
    ? `<span class="dot ${file.errors.length ? 'bad' : 'ok'}"></span><span>${esc(
        file.errors.length
          ? t('The file in place failed its checks: {0}', file.errors[0])
          : t('Version {0} · signed by {1}', file.version ?? '?', file.signer ?? '?'),
      )}</span>`
    : `<span class="dot hollow"></span><span>${tx('No DLSS 5 file yet')}</span>`
  const history = profile?.history ?? []
  return `
      <section class="card dlss5-card" aria-label="DLSS 5">
        <div class="card-head">
          <span class="section-title">DLSS 5 <span class="badge-experimental">${tx('Experimental')}</span></span>
          <span class="readiness-pill"><span class="dot ${enabled ? 'ok' : 'hollow'}"></span><span>${enabled ? tx('On') : tx('Off')}</span></span>
        </div>
        <p class="setting-desc dlss5-intro">${tx('Download the version for your card in one click: Krypt checks it (SHA-256), backs up your current files, then puts it in the right place. Nothing is downloaded without your OK. DLSS 5 only turns on when you click, and you can turn it off at any time. It lowers FPS and uses more video memory.')}</p>
        ${nrRows}
        <div class="setting-row">
          <div class="setting-info">
            <span class="setting-label">${tx('Or use your own file (RTX 50)')}</span>
            <p class="setting-desc readiness-pill">${fileLine}</p>
          </div>
          <div class="dlss5-actions">
            <button type="button" class="btn sm" data-action="dlss5-driver"${off}>${icons.refresh}<span>${tx('Find it in my NVIDIA driver')}</span></button>
            <button type="button" class="btn sm" data-action="dlss5-add"${off}>${icons.download}<span>${tx('Add my DLSS 5 file')}</span></button>
            ${file || compat ? `<button type="button" class="btn sm danger" data-action="dlss5-remove"${off}>${icons.revert}<span>${tx('Remove')}</span></button>` : ''}
          </div>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <span class="setting-label">${tx('Use DLSS 5 in the game')}</span>
            <p class="setting-desc">${tx('Applies at the next launch. Needs a current NVIDIA driver (610.88 or newer) and an active upscaler. The model resolution is under Graphics.')}</p>
          </div>
          <button type="button" class="btn sm ${enabled ? '' : 'primary'}" data-action="dlss5-toggle"${!ready ? ' disabled' : off}>
            <span>${enabled ? tx('Turn off DLSS 5') : tx('Turn on DLSS 5')}</span>
          </button>
        </div>
        <p class="setting-desc dlss5-drop">${tx('Tip: you can also drop the .dll file onto this window.')}</p>
        ${
          history.length
            ? `<div class="card-head"><span class="section-title">${tx('DLSS 5 versions for this game')}</span></div>` +
              history
                .map(
                  (h, i) => `
          <div class="setting-row">
            <div class="setting-info">
              <span class="setting-label">${esc(h.version ?? t('version unknown'))}${h.forced ? ` · ${tx('Force Override')}` : ''}${
                file?.sha256 === h.sha256 ? ` · ${tx('in use')}` : ''
              }</span>
              <p class="setting-desc">${esc(formatDate(h.added))} · ${esc(h.sourceName)}</p>
            </div>
            ${
              file?.sha256 === h.sha256
                ? ''
                : `<button type="button" class="btn sm" data-action="dlss5-use" data-sha="${esc(h.sha256)}" data-index="${i}"${off}>${icons.revert}<span>${tx('Use this version')}</span></button>`
            }
          </div>`,
                )
                .join('')
            : ''
        }
      </section>`
}

/** Dropping a .dll on the window while the DLSS page is open starts the same import. */
function listenForDrops(config: Config, rerender: () => unknown): void {
  if (dropListening) return
  dropListening = true
  void getCurrentWebview()
    .onDragDropEvent(event => {
      if (event.payload.type !== 'drop') return
      if (!document.querySelector('.dlss5-card')) return
      const path = event.payload.paths.find(p => p.toLowerCase().endsWith('.dll'))
      if (path) void importFile(config, path, rerender)
    })
    .catch(() => {
      dropListening = false
    })
}

function describe(inspection: Dlss5Inspection): string {
  return [
    t('File: {0}', inspection.fileName),
    t('Version: {0}', inspection.version ?? t('version unknown')),
    t('Signed by: {0}', inspection.signer ?? t('no valid signature')),
  ].join('\n')
}

function showError(error: unknown): void {
  const text = String(error)
  if (text.startsWith('ACCESS_DENIED: ')) {
    message = { text: t(text.slice('ACCESS_DENIED: '.length)), error: true, action: 'admin' }
  } else {
    message = { text: t(text), error: true }
  }
}

async function importFile(config: Config, path: string, rerender: () => unknown): Promise<void> {
  if (busy) return
  busy = 'dlss5-add'
  message = undefined
  rerender()
  try {
    const inspection = await invoke<Dlss5Inspection>('dlss5_inspect', { path })
    if (inspection.errors.length) {
      message = { text: t(inspection.errors[0]) + ' ' + t('Nothing was changed.'), error: true }
      return
    }
    let force = false
    if (inspection.warnings.length) {
      force = await confirmDialog(
        t('Use Force Override?'),
        describe(inspection) + '\n\n' + inspection.warnings.map(w => t(w)).join(' ') + ' ' + t('Krypt can still place it, but it may not work.'),
        t('Force Override'),
        true,
      )
      if (!force) return
    } else if (
      !(await confirmDialog(
        t('Place this DLSS 5 file?'),
        describe(inspection) + '\n\n' + t('Your current DLSS files are backed up first. Close the game before you continue.'),
        t('Place the file'),
      ))
    ) {
      return
    }
    const entry = await invoke<Dlss5Entry>('dlss5_import', { config, path, force })
    // Antivirus programs act a moment after a DLL is written: check again.
    await new Promise(resolve => setTimeout(resolve, 2000))
    const placed = await invoke<Placed>('dlss5_check_placed', { config, sha256: entry.sha256 })
    message =
      placed === 'ok'
        ? { text: t('DLSS 5 file placed and verified. Turn it on below when you are ready.'), error: false }
        : {
            text: t('The file disappeared or changed right after it was placed. Your antivirus (Windows Security) has probably quarantined it.'),
            error: true,
            action: 'defender',
          }
  } catch (error) {
    showError(error)
  } finally {
    busy = ''
    await loadDlss(config, rerender)
  }
}

async function runDlss5Action(name: string, button: HTMLButtonElement | undefined, config: Config, rerender: () => unknown): Promise<void> {
  if (name === 'dlss5-add') {
    const chosen = await open({
      title: t('Choose your DLSS 5 file (nvngx_dlssnr.dll)'),
      multiple: false,
      directory: false,
      filters: [{ name: 'DLL', extensions: ['dll'] }],
    })
    if (typeof chosen === 'string') await importFile(config, chosen, rerender)
    return
  }
  if (name === 'dlss5-driver') {
    busy = name
    rerender()
    let found: string[] = []
    try {
      found = await invoke<string[]>('dlss5_find_in_driver')
    } catch (error) {
      showError(error)
    } finally {
      busy = ''
    }
    if (!found.length) {
      message = { text: t('Your NVIDIA driver has no DLSS 5 file. It comes with recent drivers (616.56 or later) for RTX 50 cards. You can still add a file yourself.'), error: true }
      rerender()
      return
    }
    await importFile(config, found[0], rerender)
    return
  }
  if (name === 'dlss5-admin') {
    await invoke('relaunch_as_admin').catch(showError)
    rerender()
    return
  }
  if (name === 'dlss5-defender') {
    await invoke('open_link', { name: 'defender-history' }).catch(showError)
    return
  }
  busy = name
  rerender()
  try {
    if (name === 'dlss5-toggle') {
      const on = !dlss5?.profile.enabled
      await invoke('dlss5_set_enabled', { config, enabled: on })
      message = { text: on ? t('DLSS 5 is on for the next launch.') : t('DLSS 5 is off. The game uses DLSS 4.5 again.'), error: false }
    } else if (name === 'dlss5-remove') {
      const ok = await confirmDialog(
        t('Remove the DLSS 5 file?'),
        t('DLSS 5 is turned off and the file is removed. A backup is kept, and the file stays in the version history.'),
        t('Remove'),
        true,
      )
      if (ok) {
        await invoke('dlss5_remove', { config })
        message = { text: t('DLSS 5 removed. A backup was kept.'), error: false }
      }
    } else if (name === 'dlss5-use') {
      const sha256 = button?.dataset.sha ?? ''
      const ok = await confirmDialog(
        t('Use this DLSS 5 version?'),
        t('Its saved copy is checked again (hash and NVIDIA signature), and your current files are backed up first.'),
        t('Use this version'),
      )
      if (ok) {
        await invoke('dlss5_use_version', { config, sha256 })
        message = { text: t('Version restored and verified.'), error: false }
      }
    }
  } catch (error) {
    showError(error)
  } finally {
    busy = ''
  }
  await loadDlss(config, rerender)
}

export async function runDlssAction(
  name: string,
  button: HTMLButtonElement | undefined,
  config: Config,
  rerender: () => unknown,
): Promise<void> {
  if (busy) return
  const larpExe = config.paths.larpExe
  if (name.startsWith('dlss5-')) {
    await runDlss5Action(name, button, config, rerender)
    return
  }
  if (name === 'dlss-refresh') {
    message = undefined
    await loadDlss(config, rerender)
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
      if (await confirmDownload(packages.filter(pkg => pkg.id === id))) {
        await invoke<Backup | null>('dlss_backup', { larpExe, reason: 'before update ' + id })
        await invoke<Package[]>('install_runtimes', { larpExe, id })
        message = { text: t('Installed and verified.'), error: false }
      }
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
  await loadDlss(config, rerender)
}
