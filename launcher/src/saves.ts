// Saves page (Maintenance › Saves): Krypt's save library and the save the
// game uses now. The library lives in Krypt's own folder; installing an entry
// copies it, checked file by file, to the folder the game reads, after a
// checked copy of the replaced saves (src-tauri/src/save_library.rs).
import { invoke } from '@tauri-apps/api/core'
import { icons } from './controls'
import { confirmDialog } from './dlss'
import { getLanguage, t } from './i18n'
import { esc } from './ui'

type Origin = 'imported' | 'snapshot' | 'backup'

export interface SaveEntry {
  id: string
  name: string
  origin: Origin
  profile: string
  created: number
  slots: number
  newest: number
  files: number
  bytes: number
  digest: string
}

interface ActiveSaves {
  target: string
  profile: string
  exists: boolean
  slots: number
  newest: number
  files: number
  matches: string | null
}

interface Library {
  root: string
  entries: SaveEntry[]
  active: ActiveSaves | null
}

interface Installed {
  entry: SaveEntry
  backup: SaveEntry | null
  target: string
  unchanged: boolean
}

export interface SavesContext {
  dataDir: string
  /** The game or another launcher operation is running: nothing may change. */
  locked: boolean
}

const tx = (source: string, ...args: (string | number)[]) => esc(t(source, ...args))

let library: Library | undefined
let loadedFor = ''
let loading = false
let busy: string | null = null
let message: { text: string; error: boolean } | undefined
let request = 0

const ORIGIN_LABEL: Record<Origin, string> = {
  imported: 'Added',
  snapshot: 'Copy of the game',
  backup: 'Safety copy',
}

function date(seconds: number): string {
  return seconds ? new Date(seconds * 1000).toLocaleString(getLanguage(), { dateStyle: 'medium', timeStyle: 'short' }) : t('unknown date')
}

function size(bytes: number): string {
  const mb = bytes / 2 ** 20
  return mb >= 1 ? `${mb.toLocaleString(getLanguage(), { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`
}

export async function loadSaveLibrary(dataDir: string, rerender: () => unknown): Promise<void> {
  const id = ++request
  loading = true
  if (loadedFor !== dataDir) library = undefined
  rerender()
  try {
    const next = await invoke<Library>('save_library', { dataDir })
    if (id !== request) return
    library = next
    loadedFor = dataDir
  } catch (error) {
    if (id !== request) return
    message = { text: t(String(error)), error: true }
  } finally {
    if (id === request) {
      loading = false
      rerender()
    }
  }
}

function activeCard(ctx: SavesContext): string {
  if (!ctx.dataDir) {
    return `<section class="card saves-active">
      <div class="card-head"><span class="section-title">${tx('Save used by the game')}</span></div>
      <div class="empty-state">${tx('Choose the data folder first (Settings › Game & folders).')}
        <button type="button" class="btn sm" data-jump-settings="game" data-focus-path="dataDir">${tx('Open Settings')}</button></div>
    </section>`
  }
  const active = library?.active
  if (!active) return `<section class="card saves-active"><div class="empty-state">${loading ? tx('Loading…') : tx('The game save folder could not be read.')}</div></section>`
  const match = library?.entries.find(e => e.id === active.matches)
  const state = !active.files
    ? `<p class="saves-state">${tx('No save yet for this profile. Pick one in the library below, or start a new game.')}</p>`
    : match
      ? `<p class="saves-state is-ok">${icons.check}${tx('Same as “{0}” in the library.', match.name)}</p>`
      : `<p class="saves-state is-warn">${tx('Not in the library yet. Copy it to keep it safe in Krypt.')}
          <button type="button" class="btn sm" data-action="saves-snapshot"${busy || ctx.locked ? ' disabled' : ''}>${icons.copy}<span>${tx('Copy to the library')}</span></button></p>`
  return `<section class="card saves-active" aria-labelledby="saves-active-title">
    <div class="card-head">
      <span class="section-title" id="saves-active-title">${tx('Save used by the game')}</span>
      ${active.profile ? `<span class="runtime-tag">${tx('Profile: {0}', active.profile)}</span>` : ''}
    </div>
    <div class="saves-active-body">
      <div class="saves-figures">
        <span><b>${active.slots}</b>${tx('story slots')}</span>
        <span><b>${active.files}</b>${tx('files')}</span>
        <span><b>${esc(active.newest ? date(active.newest) : '—')}</b>${tx('last save')}</span>
      </div>
      ${state}
      <p class="runtime-detail">${tx('The game reads')} <bdi dir="ltr" class="mod-path">${esc(active.target)}</bdi>
        <button type="button" class="neo-link" data-action="saves-open-game">${tx('Open')}</button></p>
    </div>
  </section>`
}

function entryRow(entry: SaveEntry, ctx: SavesContext): string {
  const inGame = library?.active?.matches === entry.id
  const disabled = busy || ctx.locked || !ctx.dataDir ? ' disabled' : ''
  const action = inGame
    ? `<span class="saves-in-game">${icons.check}${tx('In game')}</span>`
    : `<button type="button" class="btn sm" data-action="saves-install" data-save="${esc(entry.id)}"${disabled}>${icons.play}<span>${busy === entry.id ? tx('Installing…') : tx('Use in game')}</span></button>`
  return `<li class="saves-row${inGame ? ' is-in-game' : ''}">
    <div class="saves-row-info">
      <span class="saves-row-name">${esc(entry.name)}<span class="saves-origin origin-${entry.origin}">${tx(ORIGIN_LABEL[entry.origin])}</span></span>
      <span class="saves-row-meta">${tx('{0} story slots · last save {1} · {2}', entry.slots, date(entry.newest), size(entry.bytes))}${entry.profile ? ' · ' + tx('profile {0}', entry.profile) : ''}</span>
      <span class="saves-row-meta">${tx('Added {0}', date(entry.created))}</span>
    </div>
    <div class="saves-row-actions">
      ${action}
      <button type="button" class="btn sm ghost" data-action="saves-remove" data-save="${esc(entry.id)}"${busy || ctx.locked ? ' disabled' : ''} aria-label="${tx('Remove “{0}”', entry.name)}">${tx('Remove')}</button>
    </div>
  </li>`
}

export function renderSavesPane(ctx: SavesContext): string {
  const note = message
    ? `<p class="saves-message${message.error ? ' is-error' : ' is-ok'}" role="status">${esc(message.text)}</p>`
    : ''
  const lock = ctx.locked ? `<p class="saves-state is-warn">${tx('Close the game to change saves.')}</p>` : ''
  const entries = library?.entries ?? []
  const list = entries.length
    ? `<ul class="saves-list">${entries.map(e => entryRow(e, ctx)).join('')}</ul>`
    : `<div class="empty-state">${library ? tx('The library is empty. Add a save folder: Krypt finds the saves inside it.') : loading ? tx('Loading…') : ''}</div>`
  return `<div class="runtimes-stack saves-pane">
    ${note}
    ${activeCard(ctx)}
    <section class="card" aria-labelledby="saves-library-title">
      <div class="card-head saves-library-head">
        <span class="section-title" id="saves-library-title">${tx('Krypt save library')}</span>
        <div class="trophy-head-actions">
          <button type="button" class="btn sm" data-action="saves-open-library">${icons.folder}<span>${tx('Open folder')}</span></button>
          <button type="button" class="btn sm primary" data-action="saves-add"${busy || ctx.locked ? ' disabled' : ''}>${icons.download}<span>${tx('Add a save…')}</span></button>
        </div>
      </div>
      <p class="setting-desc saves-intro">${tx('Saves are kept in Krypt’s folder, not in the game files. “Use in game” installs one where the game reads it and checks every file. The save it replaces is copied here first.')}</p>
      ${lock}
      ${list}
      ${library ? `<p class="setting-desc saves-root">${tx('Library folder')} <bdi dir="ltr" class="mod-path">${esc(library.root)}</bdi></p>` : ''}
    </section>
  </div>`
}

async function install(entry: SaveEntry, ctx: SavesContext, rerender: () => unknown): Promise<void> {
  const target = library?.active?.target ?? ''
  const ok = await confirmDialog(
    t('Use “{0}” in game?', entry.name),
    t('Krypt first copies the game’s current save to the library, then installs this one in {0} and checks every file. Start the game afterwards to play it.', target),
    t('Install'),
  )
  if (!ok) return
  busy = entry.id
  message = undefined
  rerender()
  try {
    const done = await invoke<Installed>('save_library_install', {
      dataDir: ctx.dataDir,
      id: entry.id,
      backupName: t('Game save ({0})', date(Date.now() / 1000)),
    })
    message = done.unchanged
      ? { text: t('The game already uses “{0}”.', entry.name), error: false }
      : {
          text:
            t('“{0}” is installed and checked ({1} files). Start the game to play it.', entry.name, done.entry.files) +
            (done.backup ? ' ' + t('Your previous save is in the library as “{0}”.', done.backup.name) : ''),
          error: false,
        }
  } catch (error) {
    message = { text: t(String(error)), error: true }
  } finally {
    busy = null
  }
  await loadSaveLibrary(ctx.dataDir, rerender)
}

export async function runSavesAction(name: string, button: HTMLButtonElement | undefined, ctx: SavesContext, rerender: () => unknown): Promise<boolean> {
  if (!name.startsWith('saves-') || ['saves-browse', 'saves-import'].includes(name)) return false
  const entry = library?.entries.find(e => e.id === button?.dataset.save)
  try {
    switch (name) {
      case 'saves-open-library':
        await invoke('open_save_library')
        return true
      case 'saves-open-game':
        await invoke('open_game_saves', { dataDir: ctx.dataDir })
        return true
      case 'saves-add': {
        if (busy || ctx.locked) return true
        const { open } = await import('@tauri-apps/plugin-dialog')
        const picked = await open({ title: t('Pick the folder that holds your saves'), directory: true, multiple: false })
        if (typeof picked !== 'string') return true
        busy = 'add'
        message = undefined
        rerender()
        let added: SaveEntry | undefined
        try {
          added = await invoke<SaveEntry>('save_library_add', { source: picked, name: '' })
          message = { text: t('“{0}” added to the library ({1} files checked).', added.name, added.files), error: false }
        } finally {
          busy = null
        }
        await loadSaveLibrary(ctx.dataDir, rerender)
        if (added && ctx.dataDir && library?.active?.matches !== added.id) await install(added, ctx, rerender)
        return true
      }
      case 'saves-snapshot': {
        if (busy || ctx.locked) return true
        busy = 'snapshot'
        rerender()
        try {
          const copy = await invoke<SaveEntry>('save_library_snapshot', { dataDir: ctx.dataDir, name: t('Game save ({0})', date(Date.now() / 1000)) })
          message = { text: t('The game’s save is now in the library as “{0}”.', copy.name), error: false }
        } finally {
          busy = null
        }
        await loadSaveLibrary(ctx.dataDir, rerender)
        return true
      }
      case 'saves-install':
        if (entry && !busy && !ctx.locked) await install(entry, ctx, rerender)
        return true
      case 'saves-remove': {
        if (!entry || busy || ctx.locked) return true
        const ok = await confirmDialog(
          t('Remove “{0}” from the library?', entry.name),
          t('It moves to the _deleted folder of the library; nothing is erased. The save the game uses now does not change.'),
          t('Remove'),
        )
        if (!ok) return true
        await invoke('save_library_remove', { id: entry.id })
        message = { text: t('“{0}” removed from the library.', entry.name), error: false }
        await loadSaveLibrary(ctx.dataDir, rerender)
        return true
      }
    }
  } catch (error) {
    message = { text: t(String(error)), error: true }
    busy = null
    rerender()
    return true
  }
  return false
}
