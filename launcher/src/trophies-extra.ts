// Trophies page, extra sections: Trophy Hunter hints, statistics, trigger
// rules and Trophy Debug mode. Registered into trophies.ts at import time.
import { invoke } from '@tauri-apps/api/core'
import { confirmDialog } from './dlss'
import { getLanguage, t } from './i18n'
import { showTrophyToast } from './toast'
import {
  type Grade,
  type Trophy,
  type TrophyView,
  addTrophySection,
  currentView,
  loadTrophies,
  setHintRenderer,
  setTrophyMessage,
} from './trophies'
import { esc } from './ui'

const tx = (source: string, ...args: (string | number)[]) => esc(t(source, ...args))
const DEBUG_KEY = 'krypt.trophyDebug'

// ---- Trophy Hunter: three hints, revealed one at a time, no spoiler first. --

const CATEGORY_HINT: Record<string, string> = {
  story: 'Comes with the main story: keep following the missions.',
  completion: 'A long-term goal: it tracks your overall completion.',
  activities: 'Linked to a leisure activity you can find on the map.',
  side: 'Linked to a character you meet outside the main missions.',
  collection: 'A collection: you need many of the same kind of thing.',
  crime: 'Earned through robberies or escaping the police.',
  combat: 'Earned in a fight.',
  vehicles: 'Involves a vehicle.',
  exploration: 'Rewards exploring Leonida.',
  misc: 'A one-off action or a running total.',
  platinum: 'Unlock every other trophy.',
}

/** Level 2: where or how much, without naming the exact action. */
export function secondHint(tr: Trophy): string {
  const chapter = /Chapter (\d)/.exec(tr.description)
  if (chapter) return t('Happens during chapter {0} of the story.', chapter[1])
  const count = /\b(\d{1,3}(?:,\d{3})*)\b/.exec(tr.description)
  if (count) return t('You will need to reach a total of {0}.', count[1])
  if (/partner/i.test(tr.description)) return t('Do it while playing with your partner.')
  return t('Check the map and the phone apps for this kind of activity.')
}

export function hints(tr: Trophy): string[] {
  return [t(CATEGORY_HINT[tr.category] ?? CATEGORY_HINT.misc), secondHint(tr), tr.description]
}

setHintRenderer((tr, v) => {
  const shown = v.progress.hints[tr.id] ?? 0
  const all = hints(tr)
  return `<div class="trophy-hints">
    ${all
      .slice(0, shown)
      .map((h, i) => `<p class="trophy-hint"><span class="trophy-hint-level">${tx('Hint {0}', i + 1)}</span> ${esc(h)}</p>`)
      .join('')}
    ${
      shown < 3
        ? `<button type="button" class="btn sm ghost" data-action="trophies-hint" data-trophy="${esc(tr.id)}">${
            shown === 2 ? tx('Show how (spoiler)') : tx('Show a hint')
          }</button>`
        : ''
    }
  </div>`
})

// ---- Trophies card on the Statistics page: progress and the last unlocks. --


/** Trophy statistics, shown on the Statistics page. */
export function trophyStatsHtml(v: TrophyView): string {
  const { trophies } = v.list
  const unlocked = v.progress.unlocked
  const have = Object.keys(unlocked).length
  const pct = trophies.length ? Math.round((have / trophies.length) * 100) : 0
  const name = (id: string) => trophies.find(tr => tr.id === id)?.name ?? id
  const recent = Object.entries(unlocked)
    .filter(([, u]) => u.source !== 'debug')
    .sort((a, b) => b[1].at - a[1].at)
    .slice(0, 3)
  return `
    <section class="card trophy-stats" aria-label="${tx('Trophies')}">
      <div class="trophy-toolbar">
        <span class="section-title">${tx('Trophies')}</span>
        <span class="trophy-stats-count">${have} / ${trophies.length} · ${pct} %</span>
        <button type="button" class="btn sm" data-tab="Trophies">${tx('See all')}</button>
      </div>
      <div class="trophy-progress"><span style="width:${pct}%"></span></div>
      ${
        recent.length
          ? `<ul class="trophy-recent">${recent
              .map(([id, u]) => `<li><span>${esc(name(id))}</span><span>${esc(new Date(u.at * 1000).toLocaleDateString(getLanguage()))}</span></li>`)
              .join('')}</ul>`
          : `<p class="setting-desc">${tx('No trophy yet. They appear here as you play.')}</p>`
      }
    </section>`
}

// ---- Trophy Debug mode -----------------------------------------------------

interface TrackerEvent {
  kind: string
  id: string | null
  name: string | null
  detail: string | null
  source: string | null
  at: number
  outcome: string | null
}

interface TrackerView {
  state: {
    eventsFile: string | null
    fileSize: number
    readOffset: number
    linesRead: number
    badLines: number
    lastRead: number | null
    playing: boolean
    lastError: string | null
  }
  events: TrackerEvent[]
}

interface Rule {
  id: string
  trophy: string
  trigger:
    | { kind: 'event'; name: string; contains: string | null }
    | { kind: 'file'; path: string; baseline: number | null }
    | { kind: 'memory'; offset: string; valueType: string; op: string; value: number }
  gameBuild: string
  created: number
  fired: number | null
}

let rules: Rule[] = []
let poll: number | undefined

export function debugEnabled(): boolean {
  try {
    return localStorage.getItem(DEBUG_KEY) === '1'
  } catch {
    return false
  }
}

function setDebug(on: boolean): void {
  try {
    localStorage.setItem(DEBUG_KEY, on ? '1' : '0')
  } catch {
    // Private storage off: the mode stays as it is.
  }
}

function trophyOptions(v: TrophyView, all = true): string {
  return [...v.list.trophies]
    .sort((a, b) => a.order - b.order)
    .filter(tr => all || !v.progress.unlocked[tr.id])
    .map(tr => `<option value="${esc(tr.id)}">${esc(tr.name)}${v.progress.unlocked[tr.id] ? ' ✓' : ''}</option>`)
    .join('')
}

/** The game's own achievement ids seen so far, and the trophy each stands for. */
function xboxSection(v: TrophyView): string {
  const xbox = v.progress.xbox
  const ids = Object.keys(xbox?.seen ?? {}).sort((a, b) => Number(a) - Number(b) || a.localeCompare(b))
  const builtIn = (id: string) => v.list.trophies.find(tr => tr.xboxId === id)
  const rows = ids.map(id => {
    const seen = xbox!.seen[id]
    const linked = builtIn(id)?.id ?? xbox!.links[id] ?? ''
    const time = new Date(seen.first * 1000).toLocaleString(getLanguage())
    const options = [`<option value=""${linked ? '' : ' selected'}>${tx('Not linked')}</option>`]
      .concat([...v.list.trophies].sort((a, b) => a.order - b.order)
        .map(tr => `<option value="${esc(tr.id)}"${tr.id === linked ? ' selected' : ''}>${esc(tr.name)}</option>`))
      .join('')
    return `<li class="trophy-xbox-row">
      <span class="trophy-xbox-id">#${esc(id)}</span>
      <span class="setting-desc">${esc(time)} · ${seen.baseline ? tx('earned before Krypt watched') : tx('new while playing')}</span>
      <select class="input" data-xbox-link="${esc(id)}"${builtIn(id) ? ' disabled' : ''}>${options}</select>
    </li>`
  })
  return `
      <div class="card-head"><span class="section-title">${tx('Game achievements received')}</span></div>
      <p class="setting-desc trophy-card-intro">${tx('Each achievement the game reports, by its own number. Link a number to the trophy it stands for once you know which one it is: the next time, it unlocks that trophy. A number seen for the first time while you play is the achievement you just earned.')}</p>
      <ul class="trophy-rules">${rows.join('') || `<li class="empty-state">${tx('No game achievement received yet.')}</li>`}</ul>`
}

function ruleText(rule: Rule, v: TrophyView): string {
  const trophy = v.list.trophies.find(tr => tr.id === rule.trophy)?.name ?? rule.trophy
  const tr = rule.trigger
  const what =
    tr.kind === 'event'
      ? t('event “{0}”', tr.name) + (tr.contains ? ` ${t('containing “{0}”', tr.contains)}` : '')
      : tr.kind === 'file'
        ? t('file changes: {0}', tr.path)
        : t('value at +0x{0} ({1}) {2} {3}', tr.offset, tr.valueType, tr.op === 'eq' ? '=' : tr.op === 'ge' ? '≥' : '>', tr.value)
  return `${esc(trophy)} ← ${esc(what)}${rule.fired ? ` · <span class="trophy-when">${tx('fired')}</span>` : ''}`
}

addTrophySection(v => {
  if (!debugEnabled()) return ''
  startPolling()
  const sim = (g: Grade, label: string) => `<button type="button" class="btn sm" data-action="trophies-sim" data-grade="${g}">${tx(label)}</button>`
  return `
    <section class="card trophy-debug" aria-label="${tx('Trophy Debug mode')}">
      <div class="card-head">
        <span class="section-title">${tx('Trophy Debug mode')} <span class="badge-experimental">${tx('Advanced')}</span></span>
        <button type="button" class="btn sm" data-action="trophies-debug-off">${tx('Close debug mode')}</button>
      </div>
      <p class="setting-desc trophy-card-intro">${tx('Tools to test and repair trophies. Forced trophies are marked and never count in statistics. Every change is backed up first. Shortcut: Ctrl+Shift+D on this page.')}</p>

      <div class="trophy-debug-grid">
        <div class="trophy-debug-box">
          <span class="setting-label">${tx('Force a trophy')}</span>
          <select class="input" id="trophy-debug-unlock">${trophyOptions(v, false)}</select>
          <button type="button" class="btn sm primary" data-action="trophies-force">${tx('Unlock (debug)')}</button>
        </div>
        <div class="trophy-debug-box">
          <span class="setting-label">${tx('Reset')}</span>
          <select class="input" id="trophy-debug-reset" multiple size="4">${trophyOptions(v)}</select>
          <div class="dlss5-actions">
            <button type="button" class="btn sm" data-action="trophies-reset-some">${tx('Reset selection')}</button>
            <button type="button" class="btn sm danger" data-action="trophies-reset-all">${tx('Reset everything')}</button>
          </div>
        </div>
        <div class="trophy-debug-box">
          <span class="setting-label">${tx('Simulate a notification')}</span>
          <div class="dlss5-actions">${sim('bronze', 'Bronze')}${sim('silver', 'Silver')}${sim('gold', 'Gold')}${sim('platinum', 'Platinum')}</div>
          <button type="button" class="btn sm" data-action="trophies-test-popup">${tx('Show the in-game popup in 5 s')}</button>
          <span class="setting-label">${tx('Progress file')}</span>
          <div class="dlss5-actions">
            <button type="button" class="btn sm" data-action="trophies-export">${tx('Export JSON')}</button>
            <button type="button" class="btn sm" data-action="trophies-import">${tx('Import JSON')}</button>
          </div>
        </div>
      </div>

      ${xboxSection(v)}

      <div class="card-head"><span class="section-title">${tx('Tracker state')}</span></div>
      <dl class="trophy-debug-state" id="trophy-debug-state">${tx('Loading…')}</dl>

      <div class="card-head"><span class="section-title">${tx('Trigger rules')}</span></div>
      <p class="setting-desc trophy-card-intro">${tx('Link a trophy to something concrete. A memory value is read by the game process itself, only inside the game’s own image, and only on the game build the rule was made for.')}</p>
      <ul class="trophy-rules" id="trophy-rules">${rules.map(r => `<li>${ruleText(r, v)} <button type="button" class="btn sm ghost" data-action="trophies-rule-remove" data-rule="${esc(r.id)}">${tx('Remove')}</button></li>`).join('') || `<li class="empty-state">${tx('No rule yet.')}</li>`}</ul>
      <div class="trophy-rule-form">
        <select class="input" id="rule-trophy">${trophyOptions(v)}</select>
        <select class="input" id="rule-kind">
          <option value="event">${tx('Game event')}</option>
          <option value="file">${tx('File changes')}</option>
          <option value="memory">${tx('Memory value')}</option>
        </select>
        <input class="input" id="rule-a" placeholder="${tx('Event name, file path or offset (hex)')}">
        <input class="input" id="rule-b" placeholder="${tx('Text in detail, or type: u32, i32, f32…')}">
        <select class="input" id="rule-op"><option value="ge">≥</option><option value="gt">&gt;</option><option value="eq">=</option></select>
        <input class="input" id="rule-value" placeholder="${tx('Target value')}" inputmode="decimal">
        <button type="button" class="btn sm primary" data-action="trophies-rule-add">${tx('Add rule')}</button>
      </div>

      <div class="card-head"><span class="section-title">${tx('Live events and trigger log')}</span></div>
      <ol class="trophy-events" id="trophy-events"></ol>
    </section>`
})

function renderTracker(data: TrackerView): void {
  const state = document.getElementById('trophy-debug-state')
  const list = document.getElementById('trophy-events')
  if (!state || !list) return
  const s = data.state
  const row = (k: string, v: string) => `<dt>${tx(k)}</dt><dd>${esc(v)}</dd>`
  state.innerHTML = [
    row('Event file', s.eventsFile ?? t('none yet: choose krypt.exe on the Play page')),
    row('File size / read up to', `${s.fileSize} / ${s.readOffset} B`),
    row('Lines read / invalid', `${s.linesRead} / ${s.badLines}`),
    row('Game running', s.playing ? t('yes') : t('no')),
    row('Last read', s.lastRead ? new Date(s.lastRead * 1000).toLocaleTimeString() : '—'),
    row('Hooks in the game', t('Xbox network requests and memory rules (achievement reports come after the game check)')),
    row('Last error', s.lastError ?? '—'),
  ].join('')
  list.innerHTML =
    data.events
      .slice(0, 60)
      .map(
        e => `<li class="trophy-event kind-${esc(e.kind)}"><time>${esc(new Date((e.at || Date.now() / 1000) * 1000).toLocaleTimeString())}</time>
        <span class="trophy-event-kind">${esc(e.kind)}</span>
        <span>${esc(e.name ?? e.id ?? '')}</span>
        <span class="trophy-event-detail">${esc(e.detail ?? e.source ?? '')}</span>
        <span class="trophy-event-outcome">${esc(e.outcome ?? '')}</span></li>`,
      )
      .join('') || `<li class="empty-state">${tx('No event yet. Events appear here while you play.')}</li>`
}

function startPolling(): void {
  if (poll !== undefined) return
  const tick = async () => {
    if (!document.querySelector('.trophy-debug')) {
      window.clearInterval(poll)
      poll = undefined
      return
    }
    try {
      renderTracker(await invoke<TrackerView>('trophies_tracker'))
    } catch {
      // The next tick tries again.
    }
  }
  poll = window.setInterval(() => void tick(), 1000)
  window.setTimeout(() => void tick(), 0)
}

function selected(id: string): string[] {
  const box = document.getElementById(id) as HTMLSelectElement | null
  return box ? [...box.selectedOptions].map(o => o.value) : []
}

function value(id: string): string {
  return (document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null)?.value.trim() ?? ''
}

/** Handles the extra sections' buttons. Returns true when it handled `name`. */
export async function runTrophiesExtraAction(
  name: string,
  button: HTMLButtonElement | undefined,
  config: unknown,
  rerender: () => unknown,
): Promise<boolean> {
  redraw = rerender
  const v = currentView()
  try {
    switch (name) {
      case 'trophies-hint':
        await invoke('trophies_reveal_hint', { id: button?.dataset.trophy ?? '' })
        break
      case 'trophies-debug-on':
        setDebug(true)
        rules = await invoke<Rule[]>('trophies_rules')
        break
      case 'trophies-debug-off':
        setDebug(false)
        break
      case 'trophies-sim': {
        const grade = (button?.dataset.grade as Grade) ?? 'bronze'
        const sample = v?.list.trophies.find(tr => tr.grade === grade)
        showTrophyToast(
          { id: 'sim', name: sample?.name ?? 'Krypt', grade, gamerscore: sample?.gamerscore ?? 0, category: sample?.category ?? 'misc' },
          v?.progress.settings.sound ?? true,
          true,
        )
        return true
      }
      case 'trophies-test-popup': {
        const id = value('trophy-debug-unlock')
        const trophy = v?.list.trophies.find(tr => tr.id === id) ?? v?.list.trophies[0]
        await invoke('trophies_test_popup', { name: trophy?.name ?? 'Krypt', delayMs: 5000 })
        setTrophyMessage(t('Switch to the game: the popup shows in 5 seconds.'))
        return true
      }
      case 'trophies-force': {
        const id = value('trophy-debug-unlock')
        if (!id) return true
        const ok = await confirmDialog(t('Force this trophy?'), t('It will be marked as forced in debug mode and will not count in statistics.'), t('Unlock (debug)'))
        if (!ok) return true
        const unlocked = await invoke<string[]>('trophies_debug_unlock', { ids: [id] })
        setTrophyMessage(t('{0} trophies unlocked in debug mode.', unlocked.length))
        break
      }
      case 'trophies-reset-some':
      case 'trophies-reset-all': {
        const ids = name === 'trophies-reset-all' ? [] : selected('trophy-debug-reset')
        if (name === 'trophies-reset-some' && !ids.length) return true
        const ok = await confirmDialog(
          name === 'trophies-reset-all' ? t('Reset every trophy?') : t('Reset the selected trophies?'),
          t('Your progress is backed up first; you can restore it from Progress backups.'),
          t('Reset'),
          true,
        )
        if (!ok) return true
        const removed = await invoke<number>('trophies_reset', { ids })
        setTrophyMessage(t('{0} trophies reset. A backup was made first.', removed))
        break
      }
      case 'trophies-rule-add': {
        const kind = value('rule-kind')
        const a = value('rule-a')
        const b = value('rule-b')
        const trigger =
          kind === 'event'
            ? { kind, name: a, contains: b || null }
            : kind === 'file'
              ? { kind, path: a, baseline: null }
              : { kind: 'memory', offset: a, valueType: b || 'u32', op: value('rule-op'), value: Number(value('rule-value').replace(',', '.')) }
        rules = await invoke<Rule[]>('trophies_add_rule', {
          config,
          rule: { id: '', trophy: value('rule-trophy'), trigger, gameBuild: '', created: 0, fired: null },
        })
        setTrophyMessage(t('Rule added.'))
        break
      }
      case 'trophies-rule-remove':
        rules = await invoke<Rule[]>('trophies_remove_rule', { config, id: button?.dataset.rule ?? '' })
        break
      default:
        return false
    }
  } catch (error) {
    setTrophyMessage(t(String(error)), true)
  }
  await loadTrophies(rerender)
  return true
}

/** Redraws the Trophies page: kept from the last action or key handled here. */
let redraw: () => unknown = () => undefined

// A game achievement's trophy chosen in debug mode.
document.addEventListener('change', event => {
  const target = event.target
  if (!(target instanceof HTMLSelectElement) || target.dataset.xboxLink === undefined) return
  const xboxId = target.dataset.xboxLink
  const trophy = target.value || null
  void invoke('trophies_xbox_link', { xboxId, trophy })
    .then(() => setTrophyMessage(trophy ? t('Game achievement #{0} linked.', xboxId) : t('Game achievement #{0} unlinked.', xboxId)))
    .catch(error => setTrophyMessage(t(String(error)), true))
    .then(() => loadTrophies(redraw))
})

/** Ctrl+Shift+D on the Trophies page switches debug mode. */
export function handleTrophyDebugKey(event: KeyboardEvent, onTrophies: boolean, rerender: () => unknown): boolean {
  if (!onTrophies || !event.ctrlKey || !event.shiftKey || event.key.toLowerCase() !== 'd') return false
  redraw = rerender
  event.preventDefault()
  setDebug(!debugEnabled())
  void invoke<Rule[]>('trophies_rules').then(r => {
    rules = r
    rerender()
  })
  return true
}

export async function loadRules(): Promise<void> {
  rules = await invoke<Rule[]>('trophies_rules').catch(() => [])
}
