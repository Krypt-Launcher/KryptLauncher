import { bindingConflicts } from './bindingConflicts'
import {
  GFX_PROFILE_IDS,
  GFX_PROFILE_TEXT,
  gfxChanges,
  type GfxCheck,
  type GfxContext,
  type GfxPlan,
  type GfxProfileId,
  gfxPlan,
  matchingGfxProfile,
  recommendedGfxProfile,
} from './gfxProfiles'
import { runtimePlan, vendor } from './runtimePlan'
import { updateFrameMetrics } from './frameMetrics'
import { renderMods, renderPandaMart, type ModChange, type ModList, type PandaMart } from './mods'
import { evaluateConfigFit, fitSignature, trimEdits, type ConfigFit } from './budget'
import { renderFitBadges, renderFitBar, renderFitHint } from './vram-fit'
import { handleCheatsInput, renderCheatsPane } from './cheats'
import { loadSaveLibrary, renderSavesPane, runSavesAction, type SavesContext } from './saves'
import { handleTrophiesInput, initTrophyTracking, loadTrophies, renderTrophiesPane, runTrophiesAction } from './trophies'
import { loadStats, renderStatsPane } from './stats'
import { loadProfiles, profileChip, runProfilesAction } from './profiles'
import { handleTrophyDebugKey, loadRules, runTrophiesExtraAction } from './trophies-extra'
import { confirmDialog, confirmDownload, downloadSize, loadDlss, renderDlssPane, rtxSeries, runDlssAction } from './dlss'
import { handleReshadeInput, loadReshade, reshadeInstalled, renderReshadePane, runReshadeAction } from './reshade'
import heroScene from './assets/leonida.jpg?url'
import heroScene2x from './assets/leonida@2x.jpg?url'
import { ingestPerf, renderPerfInner, resetPerf } from './perf'
import { initDiscord, presenceSummary, resendPresence, syncPresence } from './discord'
import { ShaderStats } from './shaderStats'
import './mods.css'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { getCurrentWebview } from '@tauri-apps/api/webview'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { open } from '@tauri-apps/plugin-dialog'
import {
  advancedEngineFields,
  allowsNative,
  renderDimensions,
  advancedGroup,
  advancedGroups,
  advancedOverrideFields,
  autoCenterOptions,
  automaticSwitchOptions,
  titleSwitchOff,
  friendlyDescriptions,
  gameTabLaunchFields,
  dualsenseFields,
  gameTabPathKeys,
  graphicsTabFields,
  fovSlider, fovSetting, hdrSliderFields, fitBadges,
  icons,
  isBinarySwitchDef,
  keybindGroups,
  launchFields,
  pathFields,
  pathsReady,
  postfxFields,
  worldFields,
  promptStyleOptions,
  runtimeHighlights,
  segmentedTitleControls,
  settingsTabs,
  sprintModeOptions,
  upscalingTabFields,
  type LaunchFieldMeta,
  type SegmentedOption,
} from './controls'
import { getLanguage, LAUNCHER_LANGUAGES, setLanguage, t } from './i18n'
import {
  applyThemeToDocument,
  buildThemeForPreset,
  contrastInkForHex,
  CORE_TOKEN_KEYS,
  detectActivePreset,
  formatCssTokensSnippet,
  getPreset,
  hasCustomTokenOverrides,
  isValidHex,
  normalizeHex,
  PALETTE_PRESETS,
  resolveEffectiveTokens,
  THEME_TOKENS,
} from './palette'
import type {
  AutoCenterMode,
  Bindings,
  BindingsPayload,
  Bootstrap,
  Config,
  Definition,
  Hardware,
  LaunchOptions,
  LiveTelemetry,
  LogFilter,
  LogLine,
  Package,
  PathCheckState,
  Paths,
  PresetId,
  ProcessKind,
  ProcessStatus,
  PromptStyle,
  RuntimeProgress,
  SaveSource,
  SetupCheck,
  SettingsTab,
  SprintMode,
  StoredLogLine,
  Tab,
  UpdateInfo,
  UpdateProgress,
  Values,
} from './types'
import { backendText } from './backend-text'
import { autoZoomFor, esc, navigationIndex, renderChoices, renderSwitch } from './ui'
import './theme.css'
import './style.css'
import './shell.css'
import './vicecity.css'
import './leonida.css'
import './graphics.css'
import './trophies.css'
import './shortcuts.css'
import './saves.css'

/** Krypt logo: a hexagon in the accent colour around a K. */
const KRYPT_MARK = `<svg class="krypt-mark" viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="krypt-sun" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffb347"/><stop offset=".55" stop-color="#ff7a45"/><stop offset="1" stop-color="#ff4f8b"/></linearGradient><clipPath id="krypt-sun-cut"><rect width="100" height="56"/><rect y="60" width="100" height="7"/><rect y="71" width="100" height="5"/><rect y="80" width="100" height="4"/><rect y="88" width="100" height="3"/></clipPath></defs><circle cx="50" cy="50" r="44" fill="url(#krypt-sun)" clip-path="url(#krypt-sun-cut)"/><g transform="skewX(-10) translate(9 0)" fill="#0b0912"><path d="M33 22h11v56H33z"/><path d="M46 50 63 22h13L58 50l20 28H64z"/></g><circle cx="50" cy="50" r="47" fill="none" stroke="#9b5cff" stroke-width="3" opacity=".75"/></svg>`

const GAMEPAD_ICON = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.6 4.5h6.8a3.1 3.1 0 0 1 3 2.4l.6 3a1.8 1.8 0 0 1-3.1 1.6L10.6 10H5.4l-1.3 1.5A1.8 1.8 0 0 1 1 9.9l.6-3a3.1 3.1 0 0 1 3-2.4Z"/><path d="M5.2 6.4v2M4.2 7.4h2"/><circle cx="10.6" cy="6.9" r=".5" fill="currentColor"/><circle cx="11.8" cy="8" r=".5" fill="currentColor"/></svg>`

const STATS_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20V10"/><path d="M10 20V4"/><path d="M16 20v-7"/><path d="M22 20H2"/></svg>'
const TROPHY_ICON = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 2.5h7v3.2a3.5 3.5 0 0 1-7 0V2.5Z"/><path d="M4.5 3.5H2.6v1a2.2 2.2 0 0 0 2.1 2.2M11.5 3.5h1.9v1a2.2 2.2 0 0 1-2.1 2.2"/><path d="M8 9.2v2.3M5.5 13.5h5l-.6-2H6.1l-.6 2Z"/></svg>`

const TABS: { id: Tab; label: string; icon: string; group: string }[] = [
  { id: 'Play', label: 'Play', icon: icons.play, group: 'Game' },
  { id: 'Settings', label: 'Settings', icon: icons.settings, group: 'Game' },
  { id: 'Mods', label: 'Mods', icon: icons.mods, group: 'Game' },
  { id: 'Stats', label: 'Statistics', icon: STATS_ICON, group: 'Game' },
  { id: 'Trophies', label: 'Trophies', icon: TROPHY_ICON, group: 'Game' },
  { id: 'Cheats', label: 'Cheat codes', icon: GAMEPAD_ICON, group: 'Game' },
  { id: 'Graphics', label: 'Control center', icon: icons.settings, group: 'Graphics' },
  { id: 'Reshade', label: 'ReShade', icon: icons.palette, group: 'Graphics' },
  { id: 'Dlss', label: 'NVIDIA DLSS', icon: icons.spark, group: 'Graphics' },
  { id: 'Setup', label: 'PC Setup', icon: icons.setup, group: 'System' },
  { id: 'Saves', label: 'Saves', icon: icons.folder, group: 'System' },
  { id: 'Runtimes', label: 'Runtimes', icon: icons.runtimes, group: 'System' },
  { id: 'Console', label: 'Console', icon: icons.console, group: 'System' },
]

/**
 * The side menu: seven entries. Pages that belong together share one entry
 * and switch with a small bar at the top of the page; every page is kept.
 */
/** Stroke icons for the side menu and home cards (24×24, drawn for Krypt). */
const LH = (d: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`
const LH_ICONS = {
  home: LH('<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>'),
  boost: LH('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9 7 7M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1"/>'),
  screen: LH('<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>'),
  pad: LH('<path d="M6 9h4M8 7v4M15 10h.01M18 8h.01"/><path d="M7 5h10a5 5 0 0 1 5 5v1a5 5 0 0 1-9 3h-2a5 5 0 0 1-9-3v-1a5 5 0 0 1 5-5z"/>'),
  chart: LH('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
  wrench: LH('<path d="M14.7 6.3a4 4 0 0 0 5 5L12 19l-3 1 1-3 7.7-7.7M4 20l5-5"/>'),
  gear: LH('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3 14a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 10 3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1A1.7 1.7 0 0 0 21 10h.1a2 2 0 1 1 0 4z"/>'),
  puzzle: LH('<path d="M10 3h4v3a2 2 0 1 0 4 0h3v4h-3a2 2 0 1 0 0 4h3v7h-7v-3a2 2 0 1 0-4 0v3H3v-7h3a2 2 0 1 0 0-4H3V6h7z"/>'),
  discord: LH('<path d="M8.5 12h.01M15.5 12h.01"/><path d="M7 5c3-1 7-1 10 0l2 3c1 3 1 6 0 9l-3 2-1-2c-2 .5-4 .5-6 0l-1 2-3-2c-1-3-1-6 0-9z"/>'),
  sync: LH('<path d="M21 12a9 9 0 0 1-15.5 6.3M3 12a9 9 0 0 1 15.5-6.3M18 2v4h-4M6 22v-4h4"/>'),
  bars: LH('<path d="M5 20v-6M12 20V9M19 20V4"/>'),
  chip: LH('<rect x="5" y="5" width="14" height="14" rx="2"/><path d="M9 9h6v6H9zM9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/>'),
  trend: LH('<path d="M3 17l6-6 4 4 8-8"/>'),
  news: LH('<path d="M3 11v2l11 5V6zM14 8h3a3 3 0 0 1 0 6h-3M6 13l1 6h3l-1-5"/>'),
  bolt: LH('<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>'),
  scale: LH('<path d="M12 3v18M5 7h14M5 7l-3 7a3 3 0 0 0 6 0zM19 7l-3 7a3 3 0 0 0 6 0z"/>'),
  gem: LH('<path d="M6 3h12l4 6-10 12L2 9zM2 9h20M12 21 8 9l4-6 4 6z"/>'),
  dot: LH('<circle cx="12" cy="12" r="7"/>'),
  layers: LH('<path d="M4 7h16M4 12h16M4 17h16"/>'),
  star: LH('<path d="m12 3 3 6 6 1-4.5 4 1 6-5.5-3-5.5 3 1-6L3 10l6-1z"/>'),
  crown: LH('<path d="M3 8l4 4 5-7 5 7 4-4-2 11H5z"/>'),
}

/**
 * The side menu, as on the validated mockup. Pages that belong together share
 * one entry and switch with a small bar at the top of the page; every page is kept.
 */
const NAV: { label: string; icon: string; tabs: Tab[]; group: string }[] = [
  { label: 'Home', icon: LH_ICONS.home, tabs: ['Play'], group: 'Game' },
  { label: 'Optimization', icon: LH_ICONS.boost, tabs: ['Runtimes'], group: 'Game' },
  { label: 'Graphics', icon: LH_ICONS.screen, tabs: ['Graphics', 'Reshade', 'Dlss'], group: 'Game' },
  { label: 'Mods & Extensions', icon: LH_ICONS.pad, tabs: ['Mods', 'Cheats', 'Trophies'], group: 'Game' },
  { label: 'Monitoring', icon: LH_ICONS.chart, tabs: ['Stats'], group: 'Game' },
  { label: 'Maintenance', icon: LH_ICONS.wrench, tabs: ['Setup', 'Saves', 'Console'], group: 'Game' },
  { label: 'Settings', icon: LH_ICONS.gear, tabs: ['Settings'], group: 'Game' },
]

function navOf(id: Tab) {
  return NAV.find(item => item.tabs.includes(id)) ?? NAV[0]
}

/** Remembers the last page opened inside each menu entry. */
const lastInNav = new Map<string, Tab>()

function subNav(): string {
  const item = navOf(tab)
  if (item.tabs.length < 2) return ''
  return `<div class="sub-nav" role="tablist" aria-label="${tx(item.label)}">${item.tabs
    .map(id => {
      const label = TABS.find(x => x.id === id)?.label ?? id
      return `<button type="button" class="sub-nav-item" role="tab" data-tab="${id}" aria-selected="${id === tab}">${tx(label)}</button>`
    })
    .join('')}</div>`
}

const TITLE_CASE: Values = {
  default: 'Auto',
  borderless: 'Borderless',
  windowed: 'Windowed',
  dlss: 'DLSS',
  fsr: 'FSR',
  xess: 'XeSS',
  rcas: 'RCAS',
  cas: 'CAS',
  off: 'Off',
  on: 'On',
  boost: 'Boost',
  hardware: 'Hardware',
  native: 'Native / DLAA',
  quality: 'Quality',
  balanced: 'Balanced',
  performance: 'Performance',
  'ultra quality': 'Ultra Quality',
  'ultra performance': 'Ultra Performance',
  '2x': '2×',
  '3x': '3×',
  '4x': '4×',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  ultra: 'Ultra',
  full: 'Full',
}

const MAX_LOG_LINES = 8000
const app = document.querySelector<HTMLDivElement>('#app')!

/* Application State */
let boot: Bootstrap
let config: Config
let tab: Tab = 'Play'
let hardware: Hardware | undefined
let values: Values = {}
let definitions = new Map<string, Definition>()
let process: ProcessStatus | undefined
let starting = false
let stopping = false
let runtimeBusy = false
let runtimeLoading = false
let runtimeProgress: RuntimeProgress | undefined
let updateInfo: UpdateInfo | undefined
let updateChecking = false
let updateInstalling = false
let updateRevision = 0
let updateProgress: UpdateProgress | undefined
let updateDismissed = false
let packages: Package[] = []
let runtimesChecked = false
let runtimeRequest = 0
let settingsRequest = 0
type CacheEdit = { value: string; saved?: Promise<boolean> }
let cacheEdit: CacheEdit | undefined
let cacheWrite: { value: string; done: Promise<void> } | undefined
let configQueue: Promise<void> = Promise.resolve()
let settingsQueue: Promise<void> = Promise.resolve()
let pendingSettingWrites: Values = {}
let settingFlushTimer: number | undefined
let savingCount = 0
let saveFlashText = ''
let saveFlashTimer: number | undefined
let ready = false
let pathStates: Record<keyof Paths, PathCheckState> = {
  gameDir: { state: 'missing', detail: 'Checking…' },
  larpExe: { state: 'missing', detail: 'Checking…' },
  dataDir: { state: 'missing', detail: 'Checking…' },
  cacheDir: { state: 'missing', detail: 'Checking…' },
  bindings: { state: 'optional', detail: 'Optional' },
  shaderReplace: { state: 'optional', detail: 'Auto' },
  modsDir: { state: 'optional', detail: 'Optional' },
}
type NoticeAction = { label: string; action: string; primary?: boolean }
let notice: { text: string; error: boolean; actions?: NoticeAction[] } | undefined
let logLines: StoredLogLine[] = []
let logFilter: LogFilter = 'all'
/** Text filter of the console (VODKA 0.7.6 "Filter lines…"). */
let logSearch = ''
/** The last Play failure, for the diagnostics report. */
let lastFailure: string | undefined
/** Start the game once shader preparation succeeds (VODKA 0.7.6 "Play when done"). */
let playAfterShaders = false
let autoScroll = true
let search = ''
/** Search across every Settings tab, and the "Changed" filter (VODKA 0.7.6). */
let settingsQuery = ''
let changedOnly = false
let settingsTab: SettingsTab = 'graphics'
let untestedOpen = false
let paletteOpen = false
let tokensOpen = false
let colorSaveTimer: number | undefined
const copyFeedback = new WeakMap<HTMLButtonElement, { html: string; timer: number }>()
let bindingsState: Bindings | undefined
let bindingsSource: BindingsPayload['source'] | undefined
let bindingsLoading = false
let bindingsError: string | undefined
let bindingsSaveTimer: number | undefined
let bindingsRevision = 0
let bindingsQueue: Promise<void> = Promise.resolve()
let lastSaveFailure: { error: unknown } | undefined
let capturedButton: number | null = null
let capturingBind: { action: string; index: number | null } | null = null
let lookKeysOpen = false

let telemetry: LiveTelemetry = { startedAt: null, fps: null, frameMs: null }
let shaderStats = new ShaderStats()
let shaderResult: { interrupted: boolean } | undefined

/* ============================================================================
 * Utilities
 * ============================================================================ */

function el<T extends HTMLElement = HTMLElement>(id: string): T | null {
  return document.getElementById(id) as T | null
}

function tx(source: string, ...args: (string | number)[]): string {
  return esc(t(source, ...args))
}

function baseName(path: string): string {
  const clean = path.replace(/[\\/]+$/, '')
  return clean.split(/[\\/]/).pop() || clean
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 ** 3) return t('{0} GiB', (bytes / 1024 ** 3).toFixed(1).replace(/\.0$/, ''))
  if (bytes >= 1024 ** 2) return t('{0} MiB', (bytes / 1024 ** 2).toFixed(1).replace(/\.0$/, ''))
  if (bytes >= 1024) return t('{0} KiB', Math.round(bytes / 1024))
  return t('{0} B', bytes)
}

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000))
  const hours = Math.floor(totalSec / 3600)
  const mins = Math.floor((totalSec % 3600) / 60)
  const secs = totalSec % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return hours > 0 ? `${pad(hours)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`
}

function formatTimestamp(): string {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

function compactGpuName(gpu: string | null | undefined): string {
  if (!gpu) return hardware ? t('No GPU reported') : t('Detecting…')
  return gpu
    .replace(/\bNVIDIA\s+GeForce\s+/i, '')
    .replace(/\bAMD\s+Radeon\s+/i, 'Radeon ')
    .replace(/\bIntel\(R\)\s+/i, 'Intel ')
    .replace(/\(TM\)|\(R\)/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function isNvidiaGpu(): boolean {
  return vendor(hardware) === 'nvidia'
}

/** RTX 50 cards run DLSS multi frame generation natively: no unlocker needed. */
function isRtx50(): boolean {
  return isNvidiaGpu() && /RTX\s*50\d0/i.test(hardware?.gpu ?? '')
}

function isIntelGpu(): boolean {
  return vendor(hardware) === 'intel'
}

function selectedRuntimes() {
  return runtimePlan(packages, hardware, {
    upscaler: settingValue('upscaler'), generator: settingValue('frame_generator'),
    generation: settingValue('frame_generation'), rr: settingValue('ray_reconstruction'),
    int8: config.launch.dlssInt8 !== 'off', unlocker: config.launch.useMfgUnlocker,
    frameWarp: settingValue('frame_warp'),
  })
}

function frameGenerationOptions(): SegmentedOption[] {
  const gen = settingValue('frame_generator')
  const xessNonIntel = gen === 'xess' && !isIntelGpu()
  const fsrOnly2x = gen === 'fsr' || (!isNvidiaGpu() && gen === 'default')
  if (!xessNonIntel && !fsrOnly2x) return segmentedTitleControls.frame_generation
  const reason = fsrOnly2x
    ? 'FSR Frame Generation supports 2× only.'
    : 'Intel XeSS Frame Generation runs at 2× on NVIDIA/AMD GPUs (3×/4× require Intel Arc).'
  return segmentedTitleControls.frame_generation.map(opt =>
    opt.value === '3x' || opt.value === '4x' ? { ...opt, disabled: true, title: reason } : opt,
  )
}

function larpRootDir(): string {
  return config.paths.larpExe.replace(/[\\/][^\\/]+$/, '')
}

let mods: ModList | undefined
let modsBusy = false
const panda: PandaMart = { checking: false, working: false }
let pandaChecked = false

async function refreshPandaMart(checkGitHub: boolean): Promise<void> {
  if (config.paths.larpExe) {
    panda.status = await invoke<PandaMart['status']>('pandamart_status', { larpExe: config.paths.larpExe }).catch(() => undefined)
  }
  if (checkGitHub) {
    panda.checking = true
    panda.error = undefined
    if (tab === 'Mods') renderPane()
    try {
      panda.latest = await invoke<PandaMart['latest']>('pandamart_latest')
    } catch (error) {
      panda.error = t(String(error))
    } finally {
      panda.checking = false
      pandaChecked = true
    }
  }
  if (tab === 'Mods') renderPane()
}

async function installPandaMart(): Promise<void> {
  if (modsLocked() || panda.working || !config.paths.larpExe) return
  if (!panda.latest) await refreshPandaMart(true)
  const latest = panda.latest
  if (!latest) return
  const ok = await confirmDialog(
    t('Download PandaMart {0}?', latest.version),
    t('It comes from Leering’s GitHub releases and is checked (SHA-256) after the download. Nothing is downloaded without your OK.'),
    t('Download {0}', downloadSize(latest.size)),
    false,
    [[latest.asset, downloadSize(latest.size)]],
  )
  if (!ok) return
  panda.working = true
  renderPane()
  try {
    const record = await invoke<{ version: string; catalogFiles: number }>('pandamart_install', { larpExe: config.paths.larpExe })
    setNotice(t('PandaMart {0} installed in {1}, with {2} catalog pictures.', record.version, panda.status?.modsDir ?? 'mods', String(record.catalogFiles)))
  } catch (error) {
    setNotice(error, true)
  } finally {
    panda.working = false
    await refreshPandaMart(false)
    await refreshMods()
  }
}
let modsRequest = 0

function modsLocked(): boolean {
  return modsBusy || isBusyProcess() || stopping || runtimeBusy || updateInstalling
}

async function refreshMods(): Promise<void> {
  const id = ++modsRequest
  const root = config.paths.larpExe
  const extra = config.paths.modsDir
  try {
    void refreshPandaMart(!pandaChecked)
    const next = await invoke<ModList>('list_mods', { config })
    if (id !== modsRequest || root !== config.paths.larpExe || extra !== config.paths.modsDir) return
    mods = next
    if (tab === 'Mods') renderPane()
  } catch (error) {
    if (id === modsRequest && tab === 'Mods') setNotice(error, true)
  }
}

async function changeMods(action: () => Promise<unknown>): Promise<void> {
  if (modsLocked()) { renderPane(); return }
  modsBusy = true
  ++modsRequest
  const focusId = document.activeElement?.id
  if (tab === 'Mods') renderPane()
  try {
    await action()
  } catch (error) {
    setNotice(error, true)
  } finally {
    modsBusy = false
    await refreshMods()
    if (tab === 'Mods' && focusId && document.activeElement === document.body) el(focusId)?.focus({ preventScroll: true })
  }
}

async function setMod(change: ModChange, enabled: boolean): Promise<void> {
  switch (change.kind) {
    case 'native': {
      const previous = config.launch.disableNativeMods
      config.launch.disableNativeMods = !enabled
      try { await saveConfig('Native mods') }
      catch (error) { config.launch.disableNativeMods = previous; throw error }
      break
    }
    case 'file':
      await invoke('toggle_mod', { config, path: change.path, enabled })
      break
    case 'vise':
      await invoke('toggle_vise', { config, enabled })
      break
    case 'plugin':
    case 'script':
      await invoke('toggle_vise_item', { config, kind: change.kind, name: change.name, enabled })
  }
}

async function chooseModFolder(clear: boolean): Promise<void> {
  const old = config.paths.modsDir
  const selected = clear ? '' : await open({ directory: true, multiple: false, defaultPath: old || undefined })
  if (typeof selected !== 'string') return
  config.paths.modsDir = selected ? await invoke<string>('check_mods_dir', { config, path: selected }) : ''
  try { await saveConfig('Extra mods folder') }
  catch (error) { config.paths.modsDir = old; throw error }
}

function isBusyProcess(): boolean {
  return starting || !!process?.active
}

function settingValue(key: string): string {
  return pendingSettingWrites[key] ?? values[key] ?? 'default'
}

function isTitleModified(key: string): boolean {
  return settingValue(key) !== 'default'
}

function isLaunchModified(key: keyof LaunchOptions): boolean {
  return config.launch[key] !== boot.defaultLaunch[key]
}

function isFieldModified(key: string): boolean {
  if (key === 'resolution') return config.launch.resolution !== boot.defaultLaunch.resolution
  const def = definitions.get(key)
  if (def && !def.launchOnly) return isTitleModified(key)
  return isLaunchModified(key as keyof LaunchOptions)
}

function dlssFgStackState(): {
  checked: boolean
  dlssReady: boolean
  streamlineReady: boolean
  mfgReady: boolean
  missingIds: string[]
} {
  if (!runtimesChecked || packages.length === 0) {
    return { checked: false, dlssReady: false, streamlineReady: false, mfgReady: false, missingIds: [] }
  }
  const ok = (id: string) => {
    const p = packages.find(pkg => pkg.id === id)
    return p?.status === 'Verified'
  }
  const dlssReady = ok('dlss')
  const streamlineReady = ok('streamline')
  const mfgReady = ok('mfg')
  const missingIds: string[] = []
  if (!dlssReady) missingIds.push('dlss')
  if (!streamlineReady) missingIds.push('streamline')
  // RTX 50: DLSS frame generation is native, the unlocker is never needed.
  const unlockerNeeded = !isRtx50()
  if (!mfgReady && unlockerNeeded) missingIds.push('mfg')
  return { checked: true, dlssReady, streamlineReady, mfgReady: mfgReady || !unlockerNeeded, missingIds }
}

/** Contextual dimming rules inspired by Downhill Revived (`when` + `offHint`). */
function getFieldDimState(key: string): { disabled: boolean; offHint?: string } {
  if (config.launch.dsInput === 'sdl' && ['dsTriggers', 'dsTriggerStrength', 'dsLightbar'].includes(key)) {
    return { disabled: true }
  }
  const up = settingValue('upscaler')
  const fg = settingValue('frame_generation')
  const fgOff = fg === 'default' || fg === 'off'
  const gen = settingValue('frame_generator')

  if (!isNvidiaGpu() && ['dlssPreset', 'dlssInt8', 'ray_reconstruction', 'reflex', 'mfgUnlocker', 'useMfgUnlocker'].includes(key)) {
    return { disabled: true, offHint: t('DLSS needs an RTX card. FSR works on most GPUs.') }
  }
  if (key === 'upscaler_mode' || key === 'upscaler_sharpening') {
    if (up === 'off') return { disabled: true, offHint: t('Choose DLSS, FSR or XeSS to adjust this.') }
  }
  if (key === 'dlssPreset' || key === 'ray_reconstruction' || key === 'dlssInt8') {
    if (up === 'off' || up === 'fsr' || up === 'xess') {
      return { disabled: true, offHint: t('Only when Upscaler is set to DLSS or Auto.') }
    }
  }
  if (key === 'upscaler_sharpener') {
    if (up === 'off' || up === 'fsr' || up === 'xess') {
      return { disabled: true, offHint: t('Only when Upscaler is set to DLSS or Auto (FSR/XeSS handle sharpening).') }
    }
    const sharp = settingValue('upscaler_sharpening')
    if (sharp === 'off') {
      return { disabled: true, offHint: t('Only when Upscaler Sharpening is on.') }
    }
  }
  if (key === 'frame_generator') {
    if (fgOff) return { disabled: true, offHint: t('Turn on Frame Generation above to choose DLSS, FSR, or XeSS.') }
  }
  if (key === 'useMfgUnlocker') {
    if (fgOff) return { disabled: true, offHint: t('Turn on Frame Generation above to use MFG-Unlocker.') }
    if (gen === 'fsr' || gen === 'xess') return { disabled: true, offHint: t('Only used with DLSS Frame Generation.') }
  }
  if (hdrSliderFields.includes(key) && settingValue('hdr') !== 'on') {
    return { disabled: true, offHint: t('Turn on HDR10 above to adjust this.') }
  }
  if ((key === 'frame_warp' || key === 'frame_warp_reach') && !isNvidiaGpu()) {
    return { disabled: true, offHint: t('DLSS needs an RTX card. FSR works on most GPUs.') }
  }
  if (key === 'frame_warp_reach' && settingValue('frame_warp') !== 'on') {
    return { disabled: true, offHint: t('Turn on Reflex 2 Frame Warp above to adjust this.') }
  }
  if (key === 'frame_warp' && !fgOff && (gen === 'fsr' || gen === 'xess')) {
    return { disabled: true, offHint: t('Frame Warp with Frame Generation requires DLSS Frame Generation.') }
  }
  return { disabled: false }
}

/* ============================================================================
 * Notices & Instant Auto-Save Persistence
 * ============================================================================ */

function setNotice(text?: unknown, error = false, actions?: NoticeAction[]): void {
  const primary = actions?.[0]?.action
  const recovery = primary === 'notice-open-runtimes' || primary === 'notice-pick-game'
  // Keep a repeated status from replacing a focused button or scrolling again.
  if (recovery && notice?.actions?.[0]?.action === primary && notice.text === text) return
  notice = text === undefined || text === '' ? undefined : { text: String(text), error, actions }
  renderNotice()
  if (recovery) el('notice')?.scrollIntoView({ block: 'nearest' })
}

function refineFailureNotice({ message: raw, startupError }: ProcessStatus): { text: string; actions: NoticeAction[] } {
  // Keep native crash details in the console. Only the current child's diagnosis
  // can offer a startup action, never an HRESULT quoted in another message.
  const logs = { label: 'Open Logs Folder', action: 'open-logs' }
  if (startupError === 'agility') {
    return {
      text: 'Direct3D 12 failed to start (0x887E0003). Check the Agility SDK and install or repair it if needed.',
      actions: [{ label: 'Open Runtimes', action: 'notice-open-runtimes', primary: true }, logs],
    }
  }
  if (startupError === 'gameBuild') {
    return {
      text: 'Unsupported game build. Choose a folder with an unmodified game_scarlett_master.exe from a supported build.',
      actions: [{ label: 'Choose Folder', action: 'notice-pick-game', primary: true }, logs],
    }
  }
  // Refine the backend's diagnosis, never a code embedded in a panic or quoted game output.
  // In particular, 0xC0000409 alone says nothing about VRAM (#216).
  const isPagefileOom = /^Windows ran out of virtual memory \/ pagefile/i.test(raw)
  const gpuCode = /^GPU (?:failure|Driver Reset \/ Device Removed) \(0x(887a000[567])\)/i.exec(raw)?.[1]
  const isVramOom = /^Out of VRAM\b/i.test(raw)
  if (/internal Krypt error|0xc0000409/i.test(raw) && !isVramOom) {
    return { text: raw, actions: [logs] }
  }
  const missingFixes = setupChecks.filter(isBulkSetupFix)
  const warnings = setupChecks.filter(c => (c.status === 'bad' || c.status === 'warn') && !c.fix)

  const actions: NoticeAction[] = []
  if (missingFixes.length > 0) {
    actions.push({ label: t('Apply missing fixes ({0})', missingFixes.length), action: 'setup-apply-all', primary: true })
    actions.push({ label: t('Open PC Setup'), action: 'notice-open-setup' })
  }

  if (isPagefileOom) {
    const pf = setupChecks.find(c => c.id === 'pagefile')
    if (pf?.fix) {
      return {
        text: t('Windows ran out of virtual memory (os error 1455). {0} Click below to set your pagefile to System Managed, then restart Windows.', backendText(pf.detail)),
        actions: [
          { label: 'Set Pagefile to System Managed', action: 'setup-pagefile', primary: true },
          { label: 'Open PC Setup', action: 'notice-open-setup' },
          { label: 'Open Logs Folder', action: 'open-logs' },
        ],
      }
    }
    const detail = pf?.status === 'warn'
      ? backendText(pf.detail)
      : t('Free up 20+ GB on your Windows drive (or add a pagefile on another SSD) and close browsers/heavy apps.')
    return {
      text: t('Windows ran out of virtual memory (os error 1455). Commit limit was exhausted. {0}', detail),
      actions: [
        { label: 'Open PC Setup', action: 'notice-open-setup' },
        { label: 'Open Logs Folder', action: 'open-logs' },
      ],
    }
  }

  if (gpuCode || isVramOom) {
    const prefix = gpuCode ? t('GPU failure (0x{0})', gpuCode.toUpperCase()) : t('Out of video memory')

    if (missingFixes.length > 0) {
      const names = missingFixes.map(c => t(c.title)).join(', ')
      return {
        text: t('{0}. Review these items in PC Setup and try again: {1}.', prefix, names),
        actions: [...actions, { label: t('Open Logs Folder'), action: 'open-logs' }],
      }
    }

    // All PC Setup fixes are already applied — only suggest settings not yet lowered.
    const tips: string[] = []
    const tex = String(settingValue('texture_detail') ?? 'default').toLowerCase()
    if (tex === 'default' || tex === 'full' || tex === '0') tips.push(t('lower Texture Detail (-1 or -2)'))
    const fg = String(settingValue('frame_generation') ?? 'off').toLowerCase()
    if (fg !== 'off' && fg !== 'default' && fg !== '0') tips.push(t('try Frame Generation Off'))
    const mode = String(settingValue('upscaler_mode') ?? '').toLowerCase()
    if (mode === 'native' || mode === 'ultra quality' || mode === 'quality') {
      tips.push(t('lower Upscaler Mode to Balanced or Performance'))
    }
    if (config.launch.console === 'series-x') {
      tips.push(t('try Series S profile to cut VRAM usage'))
    }
    if (warnings.length > 0) {
      tips.push(t('check {0} in PC Setup', warnings.map(w => t(w.title)).join(', ')))
    }
    tips.push(t('close browsers and overlays (Discord, GeForce Experience, RivaTuner)'))

    const nextStep = tips.length > 0 ? t('To reduce GPU memory pressure: {0}.', tips.join('; ')) : ''
    return {
      text: t('{0}. {1} If this continues, share your logs.', prefix, nextStep),
      actions: [
        { label: t('Open Graphics Settings'), action: 'notice-open-graphics', primary: true },
        { label: t('Open Logs Folder'), action: 'open-logs' },
      ],
    }
  }

  actions.push({ label: t('Open Logs Folder'), action: 'open-logs' })
  return { text: raw, actions }
}

function renderNotice(): void {
  const host = el('notice')
  if (!host) return
  if (!notice) {
    host.hidden = true
    return
  }
  host.hidden = false
  host.classList.toggle('error', notice.error)
  const actionsHtml = notice.actions?.length
    ? `<div class="notice-actions">${notice.actions
        .map(a => `<button type="button" class="btn sm${a.primary ? ' primary' : ''}" data-action="${esc(a.action)}"><span>${tx(a.label)}</span></button>`)
        .join('')}</div>`
    : ''
  host.innerHTML = `<div class="notice-body"><span>${esc(backendText(notice.text))}</span>${actionsHtml}</div>
    <button type="button" class="notice-close" data-action="dismiss-notice" aria-label="${tx('Dismiss notice')}">${icons.close}</button>`
}

function flashSaved(label: string): void {
  saveFlashText = label
  window.clearTimeout(saveFlashTimer)
  updateSyncPill()
  saveFlashTimer = window.setTimeout(() => {
    saveFlashText = ''
    updateSyncPill()
  }, 2400)
}

function updateSyncPill(): void {
  const pill = el('settings-sync-pill')
  if (!pill) return
  if (savingCount > 0) {
    pill.classList.add('is-busy')
    pill.innerHTML = `<span class="dot live"></span><span>${tx('Saving…')}</span>`
  } else if (saveFlashText) {
    pill.classList.remove('is-busy')
    pill.innerHTML = `<span class="dot ok"></span><span>${esc(saveFlashText)}</span>`
  } else {
    pill.classList.remove('is-busy')
    pill.innerHTML = `<span class="dot ok"></span><span>${tx('Auto-saved')}</span>`
  }
  pill.classList.toggle('is-flash', savingCount === 0 && !!saveFlashText)
  pill.title = t('Changes save automatically')
}

function reportSaveFailure(error: unknown): void {
  lastSaveFailure = { error }
  setNotice(error, true)
}

function saveConfig(flashLabel?: string, cacheDir?: string): Promise<void> {
  const snapshot = structuredClone(config)
  savingCount++
  updateSyncPill()
  const write = configQueue.then(async () => {
    // A previous cache edit may still be saving when this snapshot is taken.
    // Keep the shared path at its last successful value across unrelated writes.
    snapshot.paths.cacheDir = cacheDir ?? config.paths.cacheDir
    await invoke<void>('save_config', { config: snapshot })
    if (cacheDir !== undefined) config.paths.cacheDir = cacheDir
  })
  configQueue = write
    .then(() => {
      if (flashLabel) flashSaved(t('Saved · {0}', t(flashLabel)))
    })
    .catch(reportSaveFailure)
    .finally(() => {
      savingCount = Math.max(0, savingCount - 1)
      updateSyncPill()
    })
  return write
}

function flushSettingWrites(flashLabel?: string): Promise<void> {
  window.clearTimeout(settingFlushTimer)
  settingFlushTimer = undefined
  const batch = { ...pendingSettingWrites }
  const keys = Object.keys(batch)
  if (!keys.length) return settingsQueue
  pendingSettingWrites = {}

  if (!config.paths.dataDir) {
    reportSaveFailure(t('Configure Data Directory in Settings → Game & Paths to save settings.ini.'))
    return Promise.resolve()
  }

  savingCount++
  const request = ++settingsRequest
  updateSyncPill()
  const dataDir = config.paths.dataDir
  const write = settingsQueue.then(() => invoke<Values>('save_settings', { dataDir, changes: batch }))
  let failed = false
  settingsQueue = write
    .then(result => {
      if (request !== settingsRequest) return
      values = result
      if (flashLabel) flashSaved(t('Saved · {0}', t(flashLabel)))
    })
    .catch(error => {
      failed = true
      reportSaveFailure(error)
    })
    .finally(() => {
      savingCount = Math.max(0, savingCount - 1)
      updateSyncPill()
      if (failed) void refreshSettings()
    })
  return settingsQueue
}

function saveTitleSetting(key: string, nextValue: string, label?: string, debounceMs = 0): void {
  settingsRequest++ // Invalidate older reads and writes even while this edit is debounced.
  if (nextValue === 'default') delete values[key]
  else values[key] = nextValue
  pendingSettingWrites[key] = nextValue

  // Clamp 3x/4x down to 2x when switching to a generator that caps this GPU at 2x.
  if (key === 'frame_generator' && (nextValue === 'fsr' || (nextValue === 'xess' && !isIntelGpu()))) {
    const fg = settingValue('frame_generation')
    if (fg === '3x' || fg === '4x') {
      values.frame_generation = '2x'
      pendingSettingWrites.frame_generation = '2x'
    }
  }

  const readable = label ?? definitions.get(key)?.label ?? key
  const valLabel = key === 'upscaler' && nextValue === 'off' ? t('Game Default (TAAU)')
    : nextValue === 'default' ? t('Auto') : formatChoiceLabel(nextValue)
  const flashMsg = `${t(readable)}: ${t(valLabel)}`

  if (debounceMs > 0) {
    window.clearTimeout(settingFlushTimer)
    settingFlushTimer = window.setTimeout(() => {
      void flushSettingWrites(flashMsg)
    }, debounceMs)
  } else {
    void flushSettingWrites(flashMsg)
  }
}

function scheduleColorSave(): void {
  window.clearTimeout(colorSaveTimer)
  colorSaveTimer = window.setTimeout(() => {
    colorSaveTimer = undefined
    void saveConfig().catch(() => undefined)
  }, 220)
}

/* ============================================================================
 * Live Process Log Parsing (FPS & Shader Prep Counters)
 * ============================================================================ */

function resetLiveMetrics(kind: ProcessKind): void {
  telemetry = { startedAt: Date.now(), fps: null, frameMs: null }
  if (kind === 'play') {
    resetPerf()
    updatePerfCard()
  }
  if (kind === 'shaders') {
    shaderStats = new ShaderStats()
    shaderResult = undefined
  }
}

function ingestLogMetrics(line: LogLine): void {
  const text = line.text
  if (process?.active && process.kind === 'play' && updateFrameMetrics(telemetry, text)) {
    updateHeroLiveReadout()
    updateTopbarLiveChip()
  }
  if (process?.active && process.kind === 'play' && ingestPerf(text)) updatePerfCard()
  if (process?.kind === 'shaders' && shaderStats.ingest(text)) updateShaderDrawer()

}

/* ============================================================================
 * Chrome, Navigation & Live Indicator Updates
 * ============================================================================ */

/** What the Saves page needs: the checked data folder, and whether a save may change now. */
function savesContext(): SavesContext {
  return { dataDir: pathStates.dataDir.state === 'ok' ? config.paths.dataDir : '', locked: !!process?.active || !!updateInstalling }
}

function getPageTitleHtml(): string {
  if (tab === 'Setup') return esc(t('PC Setup'))
  if (tab !== 'Play') return esc(t(TABS.find(item => item.id === tab)?.label ?? tab))
  if (process?.active && process.kind === 'play') return tx('Playing')
  if (process?.active && process.kind === 'shaders') return esc(t('Prepare Shaders'))
  if (!ready) return tx('Set up Krypt')
  return esc(t('Ready to play'))
}

function getTopbarSubtitle(): string {
  switch (tab) {
    case 'Play':
      return ready
        ? t('Changes save automatically')
        : t('Select the game folder and krypt.exe.')
    case 'Setup':
      return t('Check your PC for common problems.')
    case 'Saves':
      return t('Kept in Krypt, installed where the game reads them.')
    case 'Settings':
      return t('Saves automatically. Restart the game to apply changes.')
    case 'Mods':
      return t('Changes apply the next time you play.')
    case 'Runtimes': {
      const { verified, recommended } = selectedRuntimes()
      return runtimesChecked
        ? t('{0} / {1} verified · SHA-256', verified, recommended.length)
        : t('Signed runtimes & MFG-Unlocker')
    }
    case 'Trophies':
      return t('Your progress, console style.')
    case 'Stats':
      return t('Your play time, measured by Krypt.')
    case 'Cheats':
      return t('Codes to enter in game with the D-pad.')
    case 'Graphics':
      return t('Profiles, upscaling and frame generation in one place.')
    case 'Reshade':
      return t('Visual effects and presets for the game.')
    case 'Dlss':
      return t('Versions, compatibility and backups.')
    case 'Console':
      return t('{0} lines captured', logLines.length.toLocaleString(getLanguage()))
  }
}

function updateTopbarLiveChip(): void {
  const chip = el('topbar-live-chip')
  if (!chip) return
  if (process?.active) {
    chip.hidden = false
    const label = el('topbar-live-label')
    if (label) {
      if (process.kind === 'play') {
        const elapsed = telemetry.startedAt ? formatDuration(Date.now() - telemetry.startedAt) : '00:00'
        const fpsPart = telemetry.fps != null ? ` · ${telemetry.fps.toFixed(0)} FPS` : ''
        label.textContent = t('Running {0}{1}', elapsed, fpsPart)
      } else if (process.kind === 'shaders') {
        const pct =
          process.done != null && process.total != null && process.total > 0
            ? ` ${Math.round((Math.min(process.done, process.total) / process.total) * 100)}%`
            : ''
        label.textContent = t('Shaders{0}', pct)
      } else {
        label.textContent = t('NV Profile…')
      }
    }
  } else if (runtimeBusy) {
    chip.hidden = false
    const label = el('topbar-live-label')
    if (label) label.textContent = runtimeProgress?.message ? t('Installing · {0}', backendText(runtimeProgress.message)) : t('Installing runtimes…')
  } else {
    chip.hidden = true
  }
}

function updatePaletteTrigger(): void {
  const active = detectActivePreset(config.theme)
  const custom = hasCustomTokenOverrides(config.theme)
  const preset = getPreset(active)
  const resolved = resolveEffectiveTokens(config.theme)
  const nameEl = el('palette-trigger-name')
  const swatchesEl = el('palette-trigger-swatches')
  if (nameEl) nameEl.textContent = custom ? t('{0} (Custom)', t(preset.name)) : t(preset.name)
  if (swatchesEl) {
    swatchesEl.innerHTML = [resolved.bg, resolved.surface, resolved.accent]
      .map(c => `<span class="swatch-dot" style="background:${c}"></span>`)
      .join('')
  }
  for (const btn of document.querySelectorAll<HTMLButtonElement>('.theme-chip[data-preset]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.preset === active && !custom))
  }
}

function updateChrome(): void {
  for (const btn of document.querySelectorAll<HTMLButtonElement>('.rail-nav [role="tab"][data-tab]')) {
    const selected = (btn.dataset.nav ?? btn.dataset.tab ?? '').split(' ').includes(tab)
    btn.setAttribute('aria-selected', String(selected))
    btn.tabIndex = selected ? 0 : -1
  }

  const runtimesBadge = el('nav-badge-runtimes')
  if (runtimesBadge) {
    const missing = selectedRuntimes().pending.length
    if (!runtimesChecked || packages.length === 0 || missing === 0) {
      runtimesBadge.hidden = true
    } else {
      runtimesBadge.hidden = false
      runtimesBadge.textContent = String(missing)
    }
  }

  const consoleDot = el('nav-dot-console')
  if (consoleDot) consoleDot.hidden = !process?.active

  const statusDot = el('rail-status-dot')
  const statusText = el('rail-status-text')
  if (statusDot && statusText) {
    statusDot.className = 'dot'
    if (stopping) {
      statusDot.classList.add('warn')
      statusText.textContent = t('Stopping…')
    } else if (process?.active) {
      statusDot.classList.add('live')
      if (process.kind === 'play') {
        const elapsed = telemetry.startedAt ? formatDuration(Date.now() - telemetry.startedAt) : '00:00'
        statusText.textContent = t('Running · {0}', elapsed)
      } else if (process.kind === 'shaders') {
        const pct =
          process.done != null && process.total != null && process.total > 0
            ? ` · ${Math.round((Math.min(process.done, process.total) / process.total) * 100)}%`
            : ''
        statusText.textContent = t('Shaders{0}', pct)
      } else {
        statusText.textContent = t('NV Profile…')
      }
    } else if (starting) {
      statusDot.classList.add('live')
      statusText.textContent = t('Starting…')
    } else if (updateInstalling) {
      statusDot.classList.add('live')
      statusText.textContent = t('Updating…')
    } else if (runtimeBusy) {
      statusDot.classList.add('live')
      statusText.textContent = t('Installing…')
    } else if (process?.failed) {
      statusDot.classList.add('danger')
      statusText.textContent = t('Last run failed')
    } else if (ready) {
      statusDot.classList.add('ok')
      statusText.textContent = t('Ready to play')
    } else {
      statusDot.classList.add('warn')
      statusText.textContent = t('Setup required')
    }
  }

  const titleEl = el('topbar-title')
  const metaEl = el('topbar-meta')
  if (titleEl) titleEl.innerHTML = getPageTitleHtml()
  const centerEl = el('title-center')
  if (centerEl) centerEl.textContent = 'Krypt — ' + t(TABS.find(item => item.id === tab)?.label ?? tab)
  if (metaEl) metaEl.textContent = getTopbarSubtitle()
  updateTopbarLiveChip()
  updatePaletteTrigger()

  const quickLaunch = el<HTMLButtonElement>('topbar-launch')
  if (quickLaunch) {
    const isRunning = !!process?.active
    const label = isRunning
      ? stopping
        ? process?.kind === 'play' ? t('Stopping…') : t('Canceling…')
        : process?.kind === 'play' ? t('Stop') : t('Cancel')
      : starting
        ? t('Starting…')
        : t('Play')
    quickLaunch.innerHTML = `${isRunning ? icons.stop : icons.play}<span>${esc(label)}</span>`
    quickLaunch.classList.toggle('is-running', isRunning)
    quickLaunch.disabled = stopping || starting || runtimeBusy || updateInstalling || (!isRunning && !ready)
    quickLaunch.title = !isRunning && !ready ? t('Finish setup on the Play page first') : ''
  }

  updateHeroButtons()
  updateDashboard()
  updateShaderDrawer()
  updateSyncPill()
  drawUpdateUi()

  for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-process]')) {
    const kind = btn.dataset.process as ProcessKind
    const valid = pathsReady(kind, pathStates)
    btn.disabled = isBusyProcess() || runtimeBusy || updateInstalling || !valid
    if (kind === 'shaders') {
      btn.title = valid ? t("Translate and cache the game's shaders ahead of play") : t('Finish setup on the Play page first')
    }
  }
  // Install buttons stay clickable while the game or the shader preparation
  // runs: the click is queued and the files go in as soon as krypt.exe closes
  // (files it has loaded cannot be replaced while it runs).
  for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-runtime]')) {
    btn.disabled = runtimeBusy || updateInstalling || btn.dataset.unavailable === 'true'
    btn.title = isBusyProcess() ? t('Installs as soon as the game or the shader preparation ends.') : ''
  }
  for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-action="install-dlss-fg"]')) {
    btn.disabled = runtimeBusy || updateInstalling || !config.paths.larpExe
    btn.title = isBusyProcess() ? t('Installs as soon as the game or the shader preparation ends.') : ''
  }
}

/* ============================================================================
 * Shared Control Renderers (Clean Flat Hairline Rows)
 * ============================================================================ */

function formatChoiceLabel(value: string): string {
  if (TITLE_CASE[value]) return t(TITLE_CASE[value])
  if (/^\d+x\d+$/.test(value)) return value.replace('x', '×')
  return t(value.charAt(0).toUpperCase() + value.slice(1))
}

function renderSegmentedHtml(
  kind: 'setting' | 'option',
  key: string,
  current: string,
  options: SegmentedOption[],
  disabled = false,
): string {
  const label = kind === 'setting' ? definitions.get(key)?.label : launchFields.find(f => f.key === key)?.label
  if (!isNvidiaGpu() && (key === 'upscaler' || key === 'frame_generator')) {
    options = options.filter(option => option.value !== 'dlss')
    if (current === 'dlss') current = 'default'
  }
  return renderChoices(kind, key, label ?? key, current, options, disabled)
}

function formatSliderReadout(
  key: string,
  val: string,
): { text: string; isDefault: boolean; index: number; min: number; max: number; pct: number } {
  if (key === 'first_person_fov') {
    return fovSlider(definitions.get(key)?.choices ?? [], val, t('Default'))
  }
  if (hdrSliderFields.includes(key)) {
    const def = definitions.get(key)
    const nits = key === 'hdr_peak_brightness' || key === 'hdr_paper_white'
    const format = (choice: string) => nits ? t('{0} nits', choice) : choice
    const defaultLabel = def?.defaultDetail ? t('Auto ({0})', format(def.defaultDetail)) : t('Default')
    return fovSlider(def?.choices ?? [], val, defaultLabel, format)
  }
  if (key === 'upscaler_sharpening') {
    const steps = ['off', '0.1', '0.2', '0.3', '0.4', '0.5', '0.6', '0.7', '0.8', '0.9', '1']
    if (val === 'default') return { text: t('Auto (0.2)'), isDefault: true, index: 2, min: 0, max: 10, pct: 20 }
    if (val === 'off') return { text: t('Off'), isDefault: false, index: 0, min: 0, max: 10, pct: 0 }
    const idx = Math.max(0, steps.indexOf(val))
    const numeric = Number.parseFloat(val)
    return {
      text: Number.isFinite(numeric) ? numeric.toFixed(1) : val,
      isDefault: false,
      index: idx,
      min: 0,
      max: 10,
      pct: (idx / 10) * 100,
    }
  }
  if (val === 'default') {
    return { text: t('Auto (2.40)'), isDefault: true, index: 15, min: 0, max: 30, pct: 50 }
  }
  const num = Number.parseInt(val, 10)
  const clamped = Number.isFinite(num) ? Math.min(30, Math.max(0, num)) : 15
  const gammaVal = (clamped * 0.0533 + 1.6).toFixed(2)
  return {
    text: `${clamped} · ${gammaVal}γ`,
    isDefault: false,
    index: clamped,
    min: 0,
    max: 30,
    pct: (clamped / 30) * 100,
  }
}

function defaultResolutionLabel(): string {
  return isSeriesS()
    ? t('Default ({0} · {1})', '1920×1080', 'Series S')
    : t('Default ({0} · {1})', '3840×2160', 'Series X')
}

function renderResolutionSelectHtml(id: string): string {
  const resDef = definitions.get('resolution')
  const choices = resDef?.choices ?? ['1280x720', '1600x900', '1920x1080', '2560x1440', '3840x2160']
  const current = config.launch.resolution
  const opts: [string, string][] = [
    ['default', defaultResolutionLabel()],
    ...choices.map(c => [c, formatChoiceLabel(c)] as [string, string]),
  ]
  return `
    <div class="select-wrap">
      <select id="${id}" class="select-native" aria-label="${tx('Resolution')}" data-option="resolution">
        ${opts.map(([v, l]) => `<option value="${esc(v)}"${current === v ? ' selected' : ''}>${tx(l)}</option>`).join('')}
      </select>
      <span class="select-chevron">${icons.chevron}</span>
    </div>`
}

function isSeriesS(): boolean {
  return config.launch.console === 'series-s'
}

function nativeAvailable(): boolean {
  return allowsNative(config.launch.console, config.launch.resolution, settingValue('upscaler'), isNvidiaGpu())
}

// Keep a saved Native preference when changing profile or resolution. Display
// the effective fallback without silently overwriting the player's INI.
function displayChoice(key: string): string {
  const value = settingValue(key)
  return key === 'upscaler_mode' && value === 'native' && !nativeAvailable() ? 'quality' : value
}

function choicesFor(key: string, choices: string[]): string[] {
  return key === 'upscaler_mode' && !nativeAvailable() ? choices.filter(c => c !== 'native') : choices
}

function renderUpscalerModeSelectHtml(id: string, disabled = false): string {
  const def = definitions.get('upscaler_mode')
  const choices = choicesFor('upscaler_mode', def?.choices ?? ['native', 'ultra quality', 'quality', 'balanced', 'performance', 'ultra performance'])
  const current = displayChoice('upscaler_mode')
  const { console: profile, resolution } = config.launch
  const backend = settingValue('upscaler')
  const opts = ['default', ...choices].map(mode => {
    const label = mode === 'default' ? t('Auto') : formatChoiceLabel(mode)
    const size = renderDimensions(profile, resolution, mode, backend, isNvidiaGpu())
    return [mode, size ? `${label} · \u2066${size}\u2069` : label]
  })
  return `
    <div class="select-wrap">
      <select id="${id}" class="select-native" aria-label="${tx(def?.label ?? 'Upscaler mode')}" data-setting="upscaler_mode"${disabled ? ' disabled' : ''}>
        ${opts.map(([v, l]) => `<option value="${esc(v)}"${current === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}
      </select>
      <span class="select-chevron">${icons.chevron}</span>
    </div>`
}

/* ============================================================================
 * PLAY VIEW (First-Run 2-Step Setup OR Ready Quick-Launch + Quick Graphics)
 * ============================================================================ */

// The Play/Stop button lives in the footer (updateChrome); the Play page only shows live stats.
function updateHeroButtons(): void {
  updateHeroLiveReadout()
}

function updateHeroLiveReadout(): void {
  const box = el('hero-telemetry')
  if (!box) return
  const show = !!process?.active && process.kind === 'play'
  box.hidden = !show
  if (!show) return

  const elapsedEl = el('telemetry-elapsed')
  const fpsEl = el('telemetry-fps')
  const msEl = el('telemetry-ms')
  if (elapsedEl) {
    elapsedEl.textContent = telemetry.startedAt ? formatDuration(Date.now() - telemetry.startedAt) : '00:00'
  }
  if (fpsEl) {
    fpsEl.innerHTML = telemetry.fps != null ? `${telemetry.fps.toFixed(1)}<small>FPS</small>` : '—'
  }
  if (msEl) {
    msEl.innerHTML = telemetry.frameMs != null ? `${telemetry.frameMs.toFixed(1)}<small>${tx('ms')}</small>` : '—'
  }
}

function updateShaderDrawer(): void {
  const result = el('shader-result')
  const summary = el('shader-result-text')
  if (result && summary) {
    result.hidden = !shaderResult || !!process?.active
    if (shaderResult) summary.textContent = shaderStats.summary(shaderResult.interrupted, t, getLanguage())
  }
  const drawer = el('shader-drawer')
  if (!drawer) return
  const show = !!process?.active && process.kind === 'shaders'
  drawer.hidden = !show
  // The engine caps new shader work when memory runs low (VODKA 0.7.6).
  const limitEl = el('shader-compile-limit')
  if (limitEl) {
    const limit = show ? shaderStats.compileLimit : null
    const text = !limit ? '' : limit.reason === 'commit'
      ? t('Windows is near its commit limit. Worker limit reduced to {0}.', limit.workers)
      : t('Available RAM is low. Worker limit reduced to {0}.', limit.workers)
    limitEl.hidden = !text
    if (limitEl.textContent !== text) limitEl.textContent = text
  }
  if (!show || !process) return

  const msgEl = el('shader-msg')
  const pctEl = el('shader-pct')
  const track = el('shader-track')
  const fill = el('shader-fill')
  const cTrans = el('shader-c-translated')
  const cCached = el('shader-c-cached')
  const cPipes = el('shader-c-pipelines')
  const cElapsed = el('shader-c-elapsed')
  const cancelBtn = el<HTMLButtonElement>('shader-cancel')

  const label = el('shader-counter-label')
  if (label) label.textContent = t(shaderStats.label)
  const done = process.done ?? shaderStats.done
  const total = process.total ?? shaderStats.total
  const hasDeterminate = done != null && total != null && total > 0
  const pct = hasDeterminate ? Math.min(100, Math.round((Math.min(done, total) / total) * 100)) : null

  if (msgEl) {
    if (hasDeterminate) {
      msgEl.textContent = t('Translating shaders · {0} / {1}', done.toLocaleString(getLanguage()), total.toLocaleString(getLanguage()))
    } else if (!process.message || /^preparing shaders$/i.test(process.message.trim()) || /^starting/i.test(process.message.trim())) {
      msgEl.textContent = t('Scanning game shader archives (~1–2 min on first pass)…')
    } else {
      msgEl.textContent = backendText(process.message)
    }
  }
  if (cancelBtn) cancelBtn.disabled = stopping

  if (pctEl) pctEl.textContent = pct != null ? `${pct}%` : '…'
  if (track && fill) {
    track.classList.toggle('indeterminate', !hasDeterminate)
    fill.style.width = pct != null ? `${pct}%` : '34%'
  }

  if (cTrans) {
    cTrans.textContent =
      done != null && total != null ? `${done.toLocaleString(getLanguage())} / ${total.toLocaleString(getLanguage())}` : done != null ? done.toLocaleString(getLanguage()) : '—'
  }
  if (cCached) cCached.textContent = shaderStats.cached != null ? shaderStats.cached.toLocaleString(getLanguage()) : '—'
  if (cPipes) cPipes.textContent = shaderStats.pipelines != null ? shaderStats.pipelines.toLocaleString(getLanguage()) : '—'
  if (cElapsed) {
    cElapsed.textContent = telemetry.startedAt ? formatDuration(Date.now() - telemetry.startedAt) : '00:00'
  }
}

// Guided first launch (VODKA 0.7.6): game folder, krypt.exe, saves, shaders.
// The two optional steps stay visible after the paths are valid, until Finish.
let firstRunPending = false
let firstRunSaves: { destination: string; result: string | null } | undefined
let gameVersion: { dir: string; version: string | null } | undefined

function setupStep(number: number, status: 'done' | 'now' | 'later', title: string, detail: string, actions = ''): string {
  return `<li class="setup-step ${status === 'later' ? '' : status}"${status === 'now' ? ' aria-current="step"' : ''}>
    <span class="step-num" aria-hidden="true">${status === 'done' ? icons.check : number}</span>
    <div class="step-copy">
      <strong>${esc(title)}</strong>
      ${detail}
    </div>
    ${actions ? `<div class="setup-actions">${actions}</div>` : ''}
  </li>`
}

function refreshGameVersion(): void {
  const dir = config.paths.gameDir
  if (!dir || pathStates.gameDir.state !== 'ok' || gameVersion?.dir === dir) return
  gameVersion = { dir, version: null }
  void invoke<string | null>('inspect_game_dir', { path: dir })
    .then(version => {
      if (gameVersion?.dir !== dir || !version) return
      gameVersion = { dir, version }
      if (tab === 'Play' && (!ready || firstRunPending)) renderPane()
    })
    .catch(() => {})
}

function firstRunSavesStep(): string {
  const title = t('Bring your saves')
  const dataDir = config.paths.dataDir
  if (!ready) return setupStep(3, 'later', title, `<small>${tx('Optional')}</small>`)
  if (firstRunSaves?.destination === dataDir) {
    const summary = firstRunSaves.result ?? t('Skipped. Import later from Saves.')
    return setupStep(3, 'done', title, `<small role="status">${esc(backendText(summary))}</small>`)
  }
  const sources = saveSources?.filter(src => src.dataDir !== dataDir) ?? []
  const busy = setupBusy ? ' disabled' : ''
  let detail = ''
  let actions = `<button type="button" class="btn sm ghost" id="setup-skip" data-onboard="skip"${busy}>${tx('Skip')}</button>`
  if (setupBusy === 'saves') {
    detail = `<small role="status">${tx('Importing saves…')}</small>`
  } else if (sources.length) {
    const describe = (src: SaveSource) => tx('{0} · {1} · newest {2}', t(src.label), t('Saves: {0}', src.slots),
      src.newest ? new Date(src.newest * 1000).toLocaleDateString(getLanguage()) : t('unknown date'))
    detail = sources.length === 1 ? `<small>${describe(sources[0])}</small>` : `
      <div class="select-wrap">
        <select class="select-native" id="setup-source" aria-label="${tx('Save source')}"${busy}>
          ${sources.map(src => `<option value="${esc(src.dataDir)}">${describe(src)} · ${esc(src.dataDir)}</option>`).join('')}
        </select>
        <span class="select-chevron">${icons.chevron}</span>
      </div>`
    actions += `<button type="button" class="btn sm primary" id="setup-import" data-onboard="import"
      data-source="${esc(sources[0].dataDir)}"${busy}>${tx('Import…')}</button>`
  } else if (saveSources === null) {
    detail = `<small role="status">${tx('Looking for saves…')}</small>`
  } else {
    detail = `<small>${tx('No other saves found.')}</small>`
  }
  return setupStep(3, 'now', title, detail + `<small>${tx('Import later from Saves')}</small>`, actions)
}

function firstRunShaderStep(): string {
  const current = ready && firstRunSaves?.destination === config.paths.dataDir
  const running = process?.kind === 'shaders' && process.active
  const prepared = shaderResult !== undefined && !shaderResult.interrupted
  let detail = `<small>${tx('Recommended to reduce stutter in new areas.')}</small>`
  if (running) detail = `<small role="status">${tx('Preparation continues after setup.')}</small>`
  else if (prepared) detail = `<small role="status">${tx('Shaders ready')}</small>`
  const later = !prepared && !running
  const blocked = isBusyProcess() || runtimeBusy || modsBusy || updateInstalling ? ' disabled' : ''
  const actions = current ? `
    <button type="button" class="btn sm${later ? ' ghost' : ' primary'}" id="setup-finish" data-onboard="finish">
      ${later ? tx('Later') : tx('Finish setup')}
    </button>
    ${later ? `<button type="button" class="btn sm primary" id="setup-prepare" data-onboard="prepare"${blocked}>
      ${icons.shaders}${tx('Prepare')}
    </button>` : ''}` : ''
  return setupStep(4, prepared ? 'done' : current ? 'now' : 'later', t('Prepare shaders'), detail, actions)
}

function renderFirstRunSetup(): string {
  const step1Done = pathStates.gameDir.state === 'ok'
  const step2Done = pathStates.larpExe.state === 'ok'
  if (step1Done) refreshGameVersion()
  const version = step1Done && gameVersion?.dir === config.paths.gameDir && gameVersion.version
    ? ' · ' + tx('Version {0}', gameVersion.version) : ''
  const extraIssue =
    pathStates.dataDir.detail === 'Checking…' ? ''
    : pathStates.dataDir.state !== 'ok'
      ? t('Data directory: {0}', backendText(pathStates.dataDir.detail))
      : pathStates.cacheDir.state !== 'ok'
        ? t('Cache directory: {0}', backendText(pathStates.cacheDir.detail))
        : ''
  const pcIssue = setupChecks.find(check => check.status === 'bad') ?? setupChecks.find(check => check.status === 'warn')

  return `
    <section class="onboarding-card guided-setup" aria-label="${tx('First-time setup')}">
      <ol class="setup-steps">
        ${setupStep(1, step1Done ? 'done' : 'now', t('Choose your game folder'),
          `<small class="${pathStates.gameDir.state === 'error' ? 'bad' : ''}">${esc(
            step1Done ? config.paths.gameDir : pathStates.gameDir.state === 'error' ? backendText(pathStates.gameDir.detail) : t('Folder containing game_scarlett_master.exe'),
          )}${version}</small>`,
          `<button type="button" id="choose-game" class="btn ${step1Done ? 'sm' : 'primary sm'}" data-pick="gameDir">
            ${icons.folder}<span>${step1Done ? t('Change') : t('Choose Folder')}</span>
          </button>`)}
        ${setupStep(2, step2Done ? 'done' : step1Done ? 'now' : 'later', t('Locate krypt.exe'),
          `<small class="${pathStates.larpExe.state === 'error' ? 'bad' : ''}">${esc(
            step2Done ? config.paths.larpExe : pathStates.larpExe.state === 'error' ? backendText(pathStates.larpExe.detail) : t('Found automatically when placed beside the launcher'),
          )}</small>`,
          `<button type="button" id="choose-core" class="btn ${step2Done ? 'sm' : step1Done ? 'primary sm' : 'sm'}" data-pick="larpExe">
            ${icons.folder}<span>${step2Done ? t('Change') : t('Browse')}</span>
          </button>`)}
        ${firstRunSavesStep()}
        ${firstRunShaderStep()}
      </ol>
      ${
        extraIssue
          ? `<div class="setup-extra-issue">
              <span class="dot warn"></span>
              <span>${esc(extraIssue)}</span>
              <button type="button" class="link-btn" data-jump-settings="game"
                data-focus-path="${pathStates.dataDir.state !== 'ok' ? 'dataDir' : 'cacheDir'}">${tx('Fix in Game & Paths')}</button>
            </div>`
          : ''
      }
      <button type="button" class="link-btn review-pc" id="review-pc" data-tab="Setup">
        ${icons.setup}<span>${pcIssue ? tx('{0} · Review later in System.', t(pcIssue.title)) : tx('Review PC recommendations')}</span>
      </button>
    </section>`
}

async function finishFirstRun(): Promise<void> {
  if (!firstRunPending || !ready) return
  try {
    // A fully auto-detected installation may never have written its config.
    if (boot.firstRun) await saveConfig()
    firstRunPending = false
    firstRunSaves = undefined
    if (tab === 'Play') renderPane()
    updateChrome()
  } catch {
    // saveConfig reports the error. Finish stays available to retry.
  }
}

/** Before importing saves from another install: what gets replaced, and a
 *  warning when the incoming saves are older (VODKA 0.7.6 import preview). */
async function confirmSaveImport(src: SaveSource, dataDir: string): Promise<boolean> {
  const lib = await invoke<{ active: { slots: number; newest: number } | null }>('save_library', { dataDir }).catch(() => undefined)
  const active = lib?.active
  if (!active?.slots) return true
  const when = (seconds: number | null | undefined) => seconds
    ? new Date(seconds * 1000).toLocaleString(getLanguage(), { dateStyle: 'medium', timeStyle: 'short' })
    : t('unknown date')
  const older = !!src.newest && !!active.newest && src.newest < active.newest
  const body = (older ? t('These saves are older than yours. Your newest save is from {0}.', when(active.newest)) + ' ' : '')
    + t('Your current saves are backed up first.')
  return confirmDialog(t('Import saves?'), body, t('Import saves'), older, [
    [t('Current saves'), t('Saves: {0}', active.slots) + ' · ' + when(active.newest)],
    [t(src.label), t('Saves: {0}', src.slots) + ' · ' + when(src.newest)],
  ])
}

async function runFirstRunAction(button: HTMLButtonElement): Promise<void> {
  const action = button.dataset.onboard
  if (!action || !ready || !firstRunPending) return
  const destination = config.paths.dataDir
  if (action === 'skip') {
    firstRunSaves = { destination, result: null }
  } else if (action === 'import') {
    const source = el<HTMLSelectElement>('setup-source')?.value ?? button.dataset.source ?? ''
    const src = saveSources?.find(item => item.dataDir === source)
    if (setupBusy || !src || !await confirmSaveImport(src, destination)) return
    setupBusy = 'saves'
    renderPane()
    try {
      const result = await invoke<string>('import_saves', { source, dataDir: destination })
      setupResults['saves:' + JSON.stringify([destination, source])] = result
      if (destination === config.paths.dataDir) firstRunSaves = { destination, result }
    } catch (error) {
      setNotice(error, true)
    } finally {
      setupBusy = null
    }
  } else if (action === 'prepare') {
    await launchProcess('shaders')
  } else if (action === 'finish') {
    await finishFirstRun()
    return
  }
  if (tab === 'Play') renderPane()
}

function renderMfgBannerOnPlay(): string {
  if (!isNvidiaGpu()) return ''
  const stack = dlssFgStackState()
  const fgVal = settingValue('frame_generation')
  const fgActive = fgVal !== 'default' && fgVal !== 'off'
  const genVal = settingValue('frame_generator')
  const usingDlssFg = fgActive && genVal !== 'fsr' && genVal !== 'xess'

  if (!stack.checked) return ''

  if (stack.streamlineReady && isRtx50()) {
    return `
      <div class="mfg-inline-bar">
        <div class="mfg-inline-info">
          <span class="dot ${usingDlssFg ? 'ok' : 'hollow'}"></span>
          <span>
            <strong>${tx('DLSS Frame Generation')}</strong>
            <span class="mfg-inline-sub">${usingDlssFg ? tx('Active · native on your RTX 50 card') : tx('Ready · native on your RTX 50 card (up to 4×)')}</span>
          </span>
        </div>
        <div class="mfg-inline-actions">
          ${!usingDlssFg ? `<button type="button" class="btn sm" data-action="apply-best-preset">${tx('Enable DLSS FG 2×')}</button>` : ''}
        </div>
      </div>`
  }

  if (stack.streamlineReady && stack.mfgReady) {
    const enabled = config.launch.useMfgUnlocker
    return `
      <div class="mfg-inline-bar">
        <div class="mfg-inline-info">
          <span class="dot ${enabled ? 'ok' : 'hollow'}"></span>
          <span>
            <strong>MFG-Unlocker v1.7.3</strong>
            <span class="mfg-inline-sub">${
              enabled
                ? usingDlssFg
                  ? t('Active · DLSS Frame Gen unlocked for RTX 20/30/40')
                  : t('Ready · unlocks DLSS Frame Gen (2×–4×) on RTX 20/30/40')
                : t('Installed but turned off')
            }</span>
          </span>
        </div>
        <div class="mfg-inline-actions">
          ${
            !usingDlssFg
              ? `<button type="button" class="btn sm" data-action="apply-best-preset">${tx('Enable DLSS FG 2×')}</button>`
              : ''
          }
          ${renderSwitch('option', 'useMfgUnlocker', 'Toggle built-in MFG-Unlocker', enabled)}
        </div>
      </div>`
  }

  return `
    <div class="mfg-inline-bar is-missing">
      <div class="mfg-inline-info">
        <span class="dot warn"></span>
        <span>
          <strong>${tx('Unlock Native DLSS Frame Generation')}</strong>
          <span class="mfg-inline-sub">${isRtx50() ? tx('Install NVIDIA Streamline: DLSS frame generation runs natively on your RTX 50 card.') : tx('Install Streamline + built-in MFG-Unlocker (RTX 20/30/40) — much cleaner than FSR FG.')}</span>
        </span>
      </div>
      <div class="mfg-inline-actions">
        <button type="button" class="btn sm primary" data-action="install-dlss-fg">
          ${icons.download}<span>${tx('Install & Unlock')}</span>
        </button>
      </div>
    </div>`
}

function renderXessBannerOnPlay(): string {
  if (!runtimesChecked) return ''
  const up = settingValue('upscaler')
  const fg = settingValue('frame_generation')
  const fgActive = fg !== 'default' && fg !== 'off'
  const gen = settingValue('frame_generator')
  const wantsXess = up === 'xess' || (fgActive && gen === 'xess')
  if (!wantsXess) return ''
  const missing = packages.some(pkg => pkg.id === 'xess' && pkg.status === 'Missing')
  if (!missing) return ''
  const unavailable = !config.paths.larpExe
  const disabled = unavailable || runtimeBusy || isBusyProcess() || updateInstalling
  return `
    <div class="mfg-inline-bar is-missing">
      <div class="mfg-inline-info">
        <span class="dot warn"></span>
        <span>
          <strong>${tx('Intel XeSS 3.0.2 Runtime Required')}</strong>
          <span class="mfg-inline-sub">${tx('Download verified Intel XeSS SR + Frame Gen + XeLL DLLs in one click.')}</span>
        </span>
      </div>
      <div class="mfg-inline-actions">
        <button type="button" class="btn sm primary" data-runtime="xess" data-unavailable="${unavailable}"${disabled ? ' disabled' : ''}>
          ${icons.download}<span>${tx('Install XeSS')}</span>
        </button>
      </div>
    </div>`
}

/* Home page, second row: graphics profiles and technologies. Both write the
 * same title settings as the Settings page (upscaler_mode, frame_generation,
 * upscaler, reflex, frame_rate); nothing here is display-only. */
/** Graphics page: the advanced block stays as the player left it. */
let gfxAdvancedOpen = false
/** The profile tile picked but not applied yet (null: none picked). */
let gfxPick: GfxProfileId | null = null
/** Ultra also raises the engine's experimental quality settings. */
let gfxExperimental = false
/** Last apply: the profile, what the read-back found, and when. */
let gfxResult: { id: GfxProfileId; checks: GfxCheck[]; at: number; whilePlaying: boolean; missing: string[] } | null = null
let gfxApplying = false

function gfxContext(): Omit<GfxContext, 'experimental'> {
  return { hardware, available: new Set(definitions.keys()) }
}

/**
 * A setting's value as the game uses it: `default` of one of Krypt's own
 * options is its documented default (DLSS on an NVIDIA card for the
 * upscaler, “on” for Reflex…), so “Auto” is not mistaken for “off”.
 */
function effectiveSetting(key: string): string {
  const value = settingValue(key)
  if (value !== 'default') return value
  if (key === 'upscaler' || key === 'frame_generator') return isNvidiaGpu() ? 'dlss' : 'fsr'
  const detail = definitions.get(key)?.defaultDetail
  return detail && definitions.get(key)?.choices.includes(detail) ? detail : value
}

function currentGfxProfile(): GfxProfileId | null {
  return matchingGfxProfile(effectiveSetting, config.launch.console, gfxContext())
}

/** Readable name of a setting of a profile. */
function gfxKeyLabel(key: string): string {
  if (key === 'console') return t('Console profile')
  return t(definitions.get(key)?.label ?? key)
}

function gfxValueLabel(key: string, value: string): string {
  if (key === 'console') return value === 'series-x' ? 'Series X' : 'Series S'
  if (value === 'default') return definitions.get(key)?.defaultDetail ? t('Auto') : t('Game default')
  return formatChoiceLabel(value)
}

/** Runtimes a plan needs that are not installed yet. */
function gfxMissingRuntimes(plan: GfxPlan): Package[] {
  const ids = new Set<string>([plan.upscaler])
  if (plan.generator) {
    ids.add(plan.generator)
    if (plan.generator === 'dlss') ids.add('streamline')
  }
  if (plan.settings.ray_reconstruction === 'on') ids.add('dlss-rr')
  return packages.filter(pkg => ids.has(pkg.id) && pkg.status !== 'Verified')
}

/**
 * Applies a profile, then shows only what the read-back found. Game settings
 * are read by the game when it starts: applied while it runs, they wait for
 * the next launch, and the result says so.
 */
async function applyGfxProfile(id: GfxProfileId): Promise<void> {
  if (gfxApplying) return
  if (!config.paths.dataDir) {
    setNotice(t('Configure Data Directory in Settings → Game & Paths to save settings.ini.'), true)
    return
  }
  const plan = gfxPlan(id, { ...gfxContext(), experimental: gfxExperimental })
  const next = structuredClone(config)
  if (plan.launch.console) next.launch.console = plan.launch.console
  gfxApplying = true
  updateQuickGraphics()
  // Pending edits of other settings go first, so the read-back sees one state.
  await flushSettingWrites()
  await settingsQueue
  await configQueue
  settingsRequest++
  try {
    const checks = await invoke<GfxCheck[]>('apply_graphics_profile', {
      config: next,
      changes: plan.settings,
      launchKeys: plan.launch.console ? ['console'] : [],
    })
    const consoleCheck = checks.find(c => c.key === 'console')
    if (consoleCheck?.ok) config.launch.console = consoleCheck.wanted
    gfxResult = {
      id,
      checks,
      at: Date.now(),
      whilePlaying: !!process?.active && process.kind === 'play',
      missing: gfxMissingRuntimes(plan).map(pkg => pkg.title),
    }
    gfxPick = null
  } catch (error) {
    gfxResult = {
      id,
      checks: [{ key: '', wanted: '', found: null, ok: false, error: String(error) }],
      at: Date.now(),
      whilePlaying: false,
      missing: [],
    }
  } finally {
    gfxApplying = false
  }
  try {
    values = await invoke<Values>('load_settings', { dataDir: config.paths.dataDir })
  } catch {
    // the result above already reports what could not be read
  }
  updateQuickGraphics()
  if (tab === 'Settings') refreshSettingsViewPreservingFocus()
}

/** The result of the last apply: green when every setting was read back. */
function renderGfxResult(): string {
  const r = gfxResult
  if (!r) return ''
  const name = t(GFX_PROFILE_TEXT[r.id].label)
  const time = new Date(r.at).toLocaleTimeString(getLanguage(), { hour: '2-digit', minute: '2-digit' })
  const failed = r.checks.filter(c => !c.ok)
  const verified = r.checks.length - failed.length
  if (failed.length) {
    const lines = failed
      .map(c => c.key
        ? t('{0}: wanted {1}, found {2}', gfxKeyLabel(c.key), gfxValueLabel(c.key, c.wanted), c.found === null ? t('nothing (file not read)') : gfxValueLabel(c.key, c.found))
        : '')
      .filter(Boolean)
    const reason = failed.find(c => c.error)?.error
    return `<div class="gfx-result is-error" role="alert">
      <b>${tx('Profile “{0}” was not fully applied.', name)}</b>
      <span>${tx('{0} of {1} settings verified.', verified, r.checks.length)} ${lines.map(esc).join(' · ')}</span>
      ${reason ? `<span class="gfx-result-reason">${esc(backendText(reason))}</span>` : ''}
      <button type="button" class="neo-link" data-action="gfx-retry" data-profile="${r.id}">${tx('Try again')}</button>
    </div>`
  }
  const notes = [
    r.whilePlaying ? t('The game is running: it reads these settings when it starts, so they apply at the next launch.') : t('They apply when you start the game.'),
    r.missing.length ? t('Not installed yet: {0}. The setting is saved, but it only works once you download it in Optimization.', r.missing.join(', ')) : '',
  ].filter(Boolean)
  return `<div class="gfx-result" role="status">
    <b>${tx('Profile “{0}” applied and verified.', name)}</b>
    <span>${tx('{0} of {1} settings read back from settings.ini and the launcher config at {2}.', verified, r.checks.length, time)}</span>
    ${notes.map(n => `<span>${esc(n)}</span>`).join('')}
  </div>`
}

/** What the picked profile will change, before applying. */
function renderGfxChanges(id: GfxProfileId, limit: number): string {
  const plan = gfxPlan(id, { ...gfxContext(), experimental: gfxExperimental })
  const changes = gfxChanges(plan, effectiveSetting, config.launch.console)
  if (!changes.length) return `<p class="gfx-changes-none">${tx('Nothing to change: your settings already match this profile.')}</p>`
  const shown = changes.slice(0, limit)
  const rows = shown
    .map(c => `<li><span>${esc(gfxKeyLabel(c.key))}</span><span class="gfx-from">${esc(gfxValueLabel(c.key, c.from))}</span><span aria-hidden="true">→</span><span class="gfx-to">${esc(gfxValueLabel(c.key, c.to))}</span></li>`)
    .join('')
  const more = changes.length > shown.length ? `<li class="gfx-more">${tx('and {0} more', changes.length - shown.length)}</li>` : ''
  return `<ul class="gfx-changes" aria-label="${tx('What this profile changes')}">${rows}${more}</ul>`
}

const GFX_ICON: Record<GfxProfileId, string> = {
  performance: LH_ICONS.bolt,
  balanced: LH_ICONS.scale,
  quality: LH_ICONS.gem,
  ultra: LH_ICONS.crown,
}

function renderGfxProfilesCard(full = false): string {
  const current = currentGfxProfile()
  const recommended = recommendedGfxProfile(hardware)
  const selected = gfxPick ?? current
  const gpu = compactGpuName(hardware?.gpu)
  const tiles = GFX_PROFILE_IDS.map(id => {
    const isCurrent = id === current
    return `<button type="button" class="neo-opt${id === selected ? ' is-on' : ''}" data-action="gfx-pick" data-profile="${id}" aria-pressed="${id === selected}">
        ${isCurrent ? `<span class="neo-opt-current" title="${tx('Applied now')}">${icons.check}</span>` : ''}
        ${GFX_ICON[id]}${esc(t(GFX_PROFILE_TEXT[id].label))}<small>${tx(GFX_PROFILE_TEXT[id].hint)}</small></button>`
  }).join('')
  const canApply = !!gfxPick && !gfxApplying
  const sub = current
    ? tx('Profile “{0}” is applied. Made for your {1}.', t(GFX_PROFILE_TEXT[current].label), gpu)
    : tx('Custom settings. Pick a profile to start again from a clean base.')
  const ultra = gfxPick === 'ultra'
    ? `<label class="gfx-exp"><input type="checkbox" data-gfx-experimental="1"${gfxExperimental ? ' checked' : ''}> ${tx('Also raise the experimental engine settings (shadows, water, ray tracing). Their effect on PC is not measured yet.')}</label>`
    : ''
  return `
    <section class="neo-card gfx-profiles-card" aria-label="${tx('Graphics profiles')}">
      <div class="neo-card-head"><span class="lh-head">${LH_ICONS.bars}${tx('Graphics profiles')}</span>${
        selected === recommended ? `<span class="neo-badge">★ ${tx('Recommended')}</span>` : ''
      }</div>
      <p class="neo-sub">${sub}</p>
      <div class="neo-opts">${tiles}</div>
      ${gfxPick ? renderGfxChanges(gfxPick, full ? 40 : 4) : ''}
      ${ultra}
      <button type="button" class="neo-apply" data-action="gfx-apply"${canApply ? '' : ' disabled'}>${gfxApplying ? tx('Applying…') : `✓ ${gfxPick ? tx('Apply “{0}”', t(GFX_PROFILE_TEXT[gfxPick].label)) : tx('Apply this profile')}`}</button>
      ${renderGfxResult()}
    </section>`
}

/** One switch row of the Technologies card. Every switch writes a real game setting. */
function techSwitch(icon: string, label: string, on: boolean, key: string, value: string, disabled = false, note = ''): string {
  return `<div class="neo-tech lh-tech">${icon}<span>${esc(label)}${note ? `<em>${esc(note)}</em>` : ''}</span>
    <button type="button" class="lh-sw" role="switch" aria-checked="${on}" aria-label="${esc(label)}" data-action="tech-toggle" data-key="${key}" data-value="${value}"${disabled ? ' disabled' : ''}></button></div>`
}

/**
 * Switches as on the mockup. The game uses one upscaler at a time, so the
 * DLSS, FSR and XeSS switches act as a single choice: turning one on picks it,
 * turning it off goes back to Auto.
 */
function renderTechCard(): string {
  // What really runs: Auto is DLSS on an NVIDIA card, FSR elsewhere.
  const up = effectiveSetting('upscaler')
  const fg = settingValue('frame_generation')
  const fgOn = fg !== 'default' && fg !== 'off'
  const nvidia = isNvidiaGpu()
  const auto = settingValue('upscaler') === 'default' ? t('Auto') : ''
  const genName = (() => {
    const g = settingValue('frame_generator')
    return g === 'default' ? (nvidia ? 'DLSS' : 'FSR') : formatChoiceLabel(g)
  })()
  const reshade = reshadeInstalled()
  return `
    <section class="neo-card" aria-label="${tx('Graphics technologies')}">
      <div class="neo-card-head"><span class="lh-head">${LH_ICONS.chip}${tx('Graphics technologies')}</span>
        <button type="button" class="neo-link" data-tab="Graphics">${tx('All settings')} →</button></div>
      ${techSwitch(LH_ICONS.dot, 'DLSS (NVIDIA)', up === 'dlss', 'upscaler', 'dlss', !nvidia, nvidia ? (up === 'dlss' ? auto : '') : t('NVIDIA RTX only'))}
      ${techSwitch(LH_ICONS.dot, 'FSR (AMD)', up === 'fsr', 'upscaler', 'fsr', false, up === 'fsr' ? auto : '')}
      ${techSwitch(LH_ICONS.dot, 'XeSS (Intel)', up === 'xess', 'upscaler', 'xess')}
      ${techSwitch(LH_ICONS.layers, t('Frame generation'), fgOn, 'frame_generation', '2x', false, fgOn ? genName + ' ' + formatChoiceLabel(fg) : '')}
      <div class="neo-tech lh-tech">${LH_ICONS.star}<span>ReShade<em>${reshade === null ? '' : reshade ? tx('Installed') : tx('Not installed')}</em></span><button type="button" class="neo-link" data-tab="Reshade">${tx('Manage')} ›</button></div>
      ${renderXessBannerOnPlay()}
      ${renderMfgBannerOnPlay()}
    </section>`
}

/**
 * Applies a Technologies switch. Turning an upscaler off writes “off” (the
 * game's own TAA): “default” would keep DLSS or FSR running.
 */
function toggleTech(key: string, value: string): void {
  if (key !== 'upscaler' && key !== 'frame_generation') return
  const on = key === 'upscaler'
    ? effectiveSetting('upscaler') === value
    : !['default', 'off'].includes(settingValue(key))
  const next = on ? 'off' : value
  pendingSettingWrites[key] = next
  values[key] = next
  void flushSettingWrites(key === 'upscaler' ? t('Upscaler') : t('Frame generation'))
  updateQuickGraphics()
}

/* ============================================================================
 * GRAPHICS CONTROL CENTRE (Graphics > Settings): profiles, upscaling, frame
 * generation and the advanced settings the build exposes, in one page.
 * Every control writes a real setting; technologies the card or the build
 * cannot use stay visible, greyed, with the reason.
 * ============================================================================ */

function drawGraphicsPage(): void {
  const pane = el('pane')
  const canvas = el('canvas')
  if (!pane || tab !== 'Graphics') return
  const top = canvas?.scrollTop ?? 0
  renderPane()
  if (canvas) canvas.scrollTop = top
}

/** Install state of a runtime as a small pill (with its download button). */
function gfxRuntimePill(ids: string[]): string {
  const list = ids.map(id => packages.find(pkg => pkg.id === id)).filter((pkg): pkg is Package => !!pkg)
  if (!runtimesChecked || !list.length) return ''
  const missing = list.filter(pkg => pkg.status !== 'Verified')
  if (!missing.length) return `<span class="gfx-pill is-ok">${icons.check}${tx('Installed')}</span>`
  return `<span class="gfx-pill is-warn">${icons.download}${tx('To download')}</span>`
}

interface GfxTech {
  value: string
  name: string
  about: string
  usable: boolean
  why: string
  runtimes: string[]
}

function renderGfxTechGrid(key: string, label: string, list: GfxTech[], current: string): string {
  return `<div class="gfx-tech-grid" role="radiogroup" aria-label="${esc(label)}">${list
    .map(item => {
      const on = item.value === current
      return `<button type="button" role="radio" class="gfx-tech${on ? ' is-on' : ''}" aria-checked="${on}" data-action="gfx-set" data-key="${key}" data-value="${item.value}"${item.usable ? '' : ' disabled'}>
        <b>${esc(item.name)}</b><span>${esc(item.about)}</span>
        ${item.usable ? gfxRuntimePill(item.runtimes) || `<span class="gfx-pill">${tx('Always available')}</span>` : `<span class="gfx-pill is-off">${esc(item.why)}</span>`}
      </button>`
    })
    .join('')}</div>`
}

function gfxSegment(key: string, label: string, choices: [string, string][], current: string, disabledWhy = ''): string {
  const buttons = choices
    .map(([value, text]) => `<button type="button" role="radio" class="seg-btn" aria-checked="${value === current}" data-action="gfx-set" data-key="${key}" data-value="${value}"${disabledWhy ? ' disabled' : ''}>${esc(text)}</button>`)
    .join('')
  return `<div class="segmented sm" role="radiogroup" aria-label="${esc(label)}"${disabledWhy ? ` title="${esc(disabledWhy)}"` : ''}>${buttons}</div>`
}

/* VRAM fit guide (VODKA 0.7.6): estimate, badges, Trim to fit with Undo. */
const FIT_DISMISSED = 'krypt.dismissedVramFit'
let fitDismissed: string | null = null
try { fitDismissed = localStorage.getItem(FIT_DISMISSED) } catch { /* this session only */ }
let fitTrim: { signature: string; dataDir: string; undo: ReturnType<typeof trimEdits>['undo'] } | undefined

function fitValues(): Values {
  return { ...values, ...pendingSettingWrites }
}

function currentFit(): ConfigFit {
  if (hardware) {
    const key = fitSignature(hardware, config, fitValues())
    if (fitDismissed && fitDismissed !== key) rememberFitDismissal(null)
    if (fitTrim && (fitTrim.signature !== key || fitTrim.dataDir !== config.paths.dataDir)) fitTrim = undefined
  }
  return evaluateConfigFit(hardware, config, fitValues())
}

function rememberFitDismissal(signature: string | null): void {
  fitDismissed = signature
  try {
    if (signature) localStorage.setItem(FIT_DISMISSED, signature)
    else localStorage.removeItem(FIT_DISMISSED)
  } catch { /* this session only */ }
}

function badgesFor(key: string): string {
  const badges = fitBadges(key, config.launch)
  if (!badges.length) return ''
  return renderFitBadges(badges, currentFit().flagged_controls.includes(key))
}

function fitHint(): string {
  return renderFitHint(currentFit(), !!fitTrim, !!fitDismissed)
}

function applyFitEdits(edit: ReturnType<typeof trimEdits>['apply']): void {
  let launchChanged = false
  for (const [key, value] of Object.entries(edit.launch)) {
    (config.launch as unknown as Record<string, string>)[key] = value as string
    launchChanged = true
  }
  for (const [key, value] of Object.entries(edit.settings)) saveTitleSetting(key, value)
  if (launchChanged) void saveConfig(t('Saved'))
}

function handleFitAction(action: string): void {
  if (!hardware) return
  const fit = currentFit()
  if (action === 'dismiss-fit') {
    if (fit.verdict === 'over') rememberFitDismissal(fitSignature(hardware, config, fitValues()))
    fitTrim = undefined
  } else if (action === 'undo-fit' && fitTrim) {
    applyFitEdits(fitTrim.undo)
    fitTrim = undefined
  } else if (action === 'trim-fit' && fit.verdict === 'over' && fit.trim_actions.length && !fitTrim) {
    const { apply, undo } = trimEdits(config, fitValues(), fit.trim_actions)
    applyFitEdits(apply)
    fitTrim = { signature: fitSignature(hardware, config, fitValues()), dataDir: config.paths.dataDir, undo }
  }
  updateQuickGraphics()
  if (tab === 'Settings') drawSettingsTabContent()
}

function renderGraphicsPage(): string {
  const kind = vendor(hardware)
  const series = rtxSeries(hardware?.gpu)
  const rtx = kind === 'nvidia' && series !== null
  const arc = kind === 'intel' && /\barc\b/i.test(hardware?.gpu ?? '')
  const gpu = compactGpuName(hardware?.gpu)
  const up = effectiveSetting('upscaler')
  const fg = settingValue('frame_generation')
  const fgOn = !['default', 'off'].includes(fg)
  const gen = effectiveSetting('frame_generator')

  const upscalers: GfxTech[] = [
    { value: 'dlss', name: 'NVIDIA DLSS', about: t('The sharpest on RTX cards.'), usable: rtx, why: t('NVIDIA RTX only'), runtimes: ['dlss'] },
    { value: 'fsr', name: 'AMD FSR', about: t('Works on every card.'), usable: true, why: '', runtimes: ['fsr'] },
    { value: 'xess', name: 'Intel XeSS', about: t('Made for Intel Arc, works elsewhere.'), usable: true, why: '', runtimes: ['xess'] },
    { value: 'off', name: t('None (game TAA)'), about: t('Native picture, no upscaler.'), usable: true, why: '', runtimes: [] },
  ]
  const dlssFg = rtx && (series ?? 0) >= 40
  const generators: GfxTech[] = [
    { value: 'dlss', name: t('NVIDIA Frame Generation'), about: (series ?? 0) >= 50 ? t('Up to 4× natively on RTX 50.') : t('2× on RTX 40, more with MFG-Unlocker.'), usable: dlssFg, why: rtx ? t('RTX 40 or 50 only') : t('NVIDIA RTX only'), runtimes: ['dlss', 'streamline'] },
    { value: 'fsr', name: t('AMD FSR Frame Generation'), about: t('2× on every card.'), usable: true, why: '', runtimes: ['fsr'] },
    { value: 'xess', name: t('Intel XeSS Frame Generation'), about: arc ? t('Up to 4× on Intel Arc.') : t('2× here, up to 4× on Intel Arc.'), usable: true, why: '', runtimes: ['xess'] },
  ]
  const maxMultiplier = gen === 'fsr' || (gen === 'xess' && !isIntelGpu()) ? 2 : 4
  const fgChoices: [string, string][] = [['off', t('Off')], ['2x', '2×'], ['3x', '3×'], ['4x', '4×']]
    .filter(([v]) => v === 'off' || Number(v[0]) <= maxMultiplier) as [string, string][]
  const modeChoices: [string, string][] = [
    ['performance', t('Performance')],
    ['balanced', t('Balanced')],
    ['quality', t('Quality')],
    ['ultra quality', t('Ultra quality')],
    ['native', t('Native')],
  ]

  const profiles = renderGfxProfilesCard(true)
  return `
    <div class="gfx-page">
      <p class="gfx-note">${tx('Changes made here are saved at once and used the next time the game starts. In game, F10 changes the same settings live.')}</p>
      ${fitHint()}
      ${renderFitBar(currentFit())}
      <section class="gfx-block" aria-labelledby="gfx-a">
        <h2 class="gfx-block-head" id="gfx-a"><span class="gfx-letter">A</span>${tx('Graphics profiles')}<span class="gfx-sub">${tx('made for your {0} and this build', gpu)}</span></h2>
        <p class="gfx-help">${tx('A profile sets upscaling, frame generation and detail in one go. Pick one, check what it changes, then apply. Krypt reads the files back to check.')}</p>
        ${profiles}
      </section>
      <section class="gfx-block" aria-labelledby="gfx-b">
        <h2 class="gfx-block-head" id="gfx-b"><span class="gfx-letter">B</span>${tx('Upscaling')}<span class="gfx-sub">${tx('the game draws a smaller picture, then enlarges it cleanly')}</span></h2>
        ${renderGfxTechGrid('upscaler', t('Upscaler'), upscalers, up)}
        <div class="gfx-inline"><div><b>${tx('Upscaling quality')}</b><span>${tx('Performance gives the most FPS, Native (DLAA) the finest picture.')}</span></div>
          ${gfxSegment('upscaler_mode', t('Upscaling quality'), modeChoices, effectiveSetting('upscaler_mode'), up === 'off' ? t('Choose DLSS, FSR or XeSS to adjust this.') : '')}</div>
      </section>
      <section class="gfx-block" aria-labelledby="gfx-c">
        <h2 class="gfx-block-head" id="gfx-c"><span class="gfx-letter">C</span>${tx('Frame generation')}<span class="gfx-sub">${tx('extra pictures between two real frames')}</span></h2>
        ${renderGfxTechGrid('frame_generator', t('Frame generator'), generators, gen)}
        <div class="gfx-inline"><div><b>${tx('Generated frames')}</b><span>${up === 'off' ? tx('Needs DLSS, FSR or XeSS upscaling.') : tx('Smoother, with a little more latency. Keep Reflex on.')}</span></div>
          ${gfxSegment('frame_generation', t('Generated frames'), fgChoices, fgOn ? fg : 'off', up === 'off' ? t('Needs DLSS, FSR or XeSS upscaling.') : '')}</div>
      </section>
      <section class="gfx-block" aria-labelledby="gfx-d">
        <details class="gfx-adv"${gfxAdvancedOpen ? ' open' : ''}>
          <summary><h2 class="gfx-block-head" id="gfx-d"><span class="gfx-letter">D</span>${tx('Advanced settings')}<span class="gfx-sub">${tx('only what this build really exposes')}</span></h2></summary>
          <div class="flat-rows">
            ${['resolution', 'frame_rate', 'sync_interval', 'scaling_mode', 'taa', 'upscaler_sharpening', 'reflex', 'texture_detail', 'draw_scale'].map(renderFieldByKey).join('')}
            <div class="setting-row is-unavailable"><div class="setting-info"><span class="setting-label">${tx('Dynamic resolution')}</span>
              <p class="setting-desc">${tx('This build has no dynamic resolution. Use upscaling (B) instead.')}</p></div>
              <div class="setting-control-cell"><span class="gfx-pill is-off">${tx('Not in this build')}</span></div></div>
          </div>
          <p class="gfx-note">${tx('The other engine settings stay in Settings › Advanced.')} <button type="button" class="neo-link" data-jump-settings="advanced">${tx('Open Settings')} →</button></p>
        </details>
      </section>
    </div>`
}

function renderQuickGraphicsInner(): string {
  return fitHint() + renderGfxProfilesCard() + renderTechCard()
}

function updatePerfCard(): void {
  const host = el('neo-perf')
  if (host) host.innerHTML = renderPerfInner(!!process?.active && process.kind === 'play', getLanguage())
}

function updateQuickGraphics(): void {
  const host = el('quick-graphics-body')
  if (host) replaceContent(host, renderQuickGraphicsInner())
  if (tab === 'Graphics') drawGraphicsPage()
  updateChrome()
}

function renderFactsBarInner(): string {
  const gpuShort = compactGpuName(hardware?.gpu)
  const vram = hardware?.vramBytes != null ? formatBytes(hardware.vramBytes) : ''
  const gpuLine = vram ? `${gpuShort} · ${vram}` : gpuShort
  const gameName = config.paths.gameDir ? baseName(config.paths.gameDir) : t('Not set')
  const { verified: verifiedCount, recommended, pending } = selectedRuntimes()
  const totalCount = recommended.length
  const rtOk = runtimesChecked && totalCount > 0 && verifiedCount === totalCount
  const rtLabel = !runtimesChecked
    ? t('Checking runtimes…')
    : rtOk
      ? t('{0}/{1} runtimes verified', verifiedCount, totalCount)
      : pending.some(p => p.mismatched.length) ? t('Repair required') : t('Missing runtimes: {0}', totalCount - verifiedCount)

  return `
    <span class="fact-item" title="${esc(hardware?.gpu ?? '')}">
      <span class="dot ok"></span>
      <span>${esc(gpuLine)}</span>
    </span>
    <button type="button" class="fact-item clickable" id="fact-game" data-jump-settings="game" data-focus-path="gameDir" title="${esc(config.paths.gameDir)}">
      ${icons.folder}
      <span>${esc(gameName)}</span>
    </button>
    <button type="button" class="fact-item clickable" id="fact-runtimes" data-tab="Runtimes">
      <span class="dot ${!runtimesChecked ? 'hollow' : rtOk ? 'ok' : 'warn'}"></span>
      <span>${esc(rtLabel)}</span>
    </button>`
}

function updateFactsBar(): void {
  updateDashboard()
  const bar = el('play-facts')
  if (bar) replaceContent(bar, renderFactsBarInner())
  const helper = el('pc-helper')
  if (helper) helper.outerHTML = renderPcHelper()
}

/**
 * "What your PC needs": one short card on Play. It names the detected graphics
 * card, the upscaler that suits it, and the files Krypt recommends for the
 * current settings (the same list as Runtimes), with one button that installs
 * the missing ones from their verified sources.
 */
function renderPcHelper(): string {
  const gpu = compactGpuName(hardware?.gpu)
  const vram = hardware?.vramBytes != null ? formatBytes(hardware.vramBytes) : ''
  const ram = hardware?.ramBytes ? formatBytes(hardware.ramBytes) : ''
  const cpu = hardware?.cpu ? hardware.cpu.replace(/\(R\)|\(TM\)|\s+CPU\b|\s+@.*$|\s+\d+-Core Processor/gi, '').trim() : t('{0} threads', hardware?.logicalCores ?? '?')
  const { pending } = selectedRuntimes()
  const root = larpRootDir()
  const canInstall = pending.length > 0 && !!root && runtimesChecked && !runtimeLoading
  const status = !runtimesChecked
    ? `<p class="neo-status">${tx('Checking runtimes…')}</p>`
    : pending.length
      ? `<div class="neo-needs"><p class="neo-status is-warn">${tx('{0} file(s) to download for your PC: {1}', pending.length, pending.map(p => p.title.replace(/\s+[\d.]+(-\S+)?$/, '')).join(', '))}</p>
          <button type="button" class="btn sm primary" data-runtime="all" data-unavailable="${!canInstall}">${icons.download}<span>${tx('Download what is missing ({0})', pending.length)}</span></button></div>`
      : `<p class="neo-status is-ok">✓ ${tx('Everything is ready. You can start the game.')}</p>`
  return `
      <section class="neo-card neo-glass" id="pc-helper" aria-label="${tx('Your setup')}">
        <div class="neo-card-head"><span>${tx('Your setup')}</span><span class="neo-muted">${tx('detected')}</span></div>
        <dl class="neo-kv">
          <dt>CPU</dt><dd>${esc(cpu)}</dd>
          <dt>GPU</dt><dd>${esc(vram ? gpu + ' · ' + vram : gpu)}</dd>
          ${ram ? `<dt>RAM</dt><dd>${esc(ram)}</dd>` : ''}
        </dl>
        ${status}
      </section>`
}

const DISCORD_PROMPT_KEY = 'krypt.discordPrompted'

/** Before the first launch the player must open the Krypt Discord invite; Play stays locked until then. */
function promptDiscordBeforeFirstPlay(): Promise<boolean> {
  try {
    if (localStorage.getItem(DISCORD_PROMPT_KEY)) return Promise.resolve(true)
  } catch {
    return Promise.resolve(true)
  }
  if (document.querySelector('dialog.discord-prompt')) return Promise.resolve(false)
  return new Promise(resolve => {
    let joined = false
    const dialog = document.createElement('dialog')
    dialog.className = 'version-picker discord-prompt'
    dialog.setAttribute('aria-labelledby', 'discord-prompt-title')
    dialog.innerHTML = `
      <h2 id="discord-prompt-title">${tx('Join the Discord to play')}</h2>
      <p>${tx('Krypt requires joining its Discord server before the first launch. You will get update announcements, help and news.')}</p>
      <div class="version-actions">
        <button class="btn" type="button">${tx('Cancel')}</button>
        <button class="btn primary" type="button" autofocus>${tx('Join the Discord')}</button>
      </div>`
    const [cancel, action] = dialog.querySelectorAll('button')
    cancel.onclick = () => dialog.close()
    action.onclick = () => {
      if (!joined) {
        joined = true
        void invoke<void>('open_link', { name: 'discord' }).catch(() => {})
        action.textContent = t('I joined, play')
        return
      }
      try { localStorage.setItem(DISCORD_PROMPT_KEY, '1') } catch {}
      dialog.close()
    }
    dialog.onclose = () => {
      dialog.remove()
      let ok = false
      try { ok = !!localStorage.getItem(DISCORD_PROMPT_KEY) } catch {}
      resolve(ok)
    }
    app.append(dialog)
    dialog.showModal()
  })
}

function renderPlay(): string {
  if (!ready || firstRunPending) {
    return `
      <div class="play-stack lh-setup">
        ${renderFirstRunSetup()}
        <footer class="facts-bar" id="play-facts">${renderFactsBarInner()}</footer>
      </div>`
  }

  return `
    <div class="play-stack neo-home">
      ${renderDashboardHero()}
      <div class="callout" id="shader-result" hidden>
        <p class="callout-text" id="shader-result-text" role="status"></p>
        <button type="button" class="btn sm ghost" data-action="dismiss-shader-result">${tx('Dismiss')}</button>
      </div>
      <div class="shader-drawer" id="shader-drawer" aria-label="${tx('Shader preparation')}" hidden>
        <div class="shader-drawer-top">
          <div class="shader-drawer-title">
            <span class="dot live"></span>
            <span>${tx('Preparing Shaders')}</span>
            <span class="shader-drawer-msg" id="shader-msg">${tx('Starting…')}</span>
          </div>
          <div class="shader-drawer-right">
            <label class="console-autoscroll">
              ${tx('Play when done')}
              ${renderSwitch('advanced', 'play-after', 'Play when done', playAfterShaders)}
            </label>
            <span class="shader-pct" id="shader-pct">…</span>
            <button type="button" class="btn sm" id="shader-cancel" data-action="stop-process">${tx('Cancel')}</button>
          </div>
        </div>
        <div class="progress-track indeterminate" id="shader-track" role="progressbar" aria-label="${tx('Shader preparation progress')}">
          <div class="progress-fill" id="shader-fill"></div>
        </div>
        <dl class="shader-counters">
          <div class="shader-counter"><dt id="shader-counter-label">${tx('Processed')}</dt><dd id="shader-c-translated">—</dd></div>
          <div class="shader-counter"><dt>${tx('Cached')}</dt><dd id="shader-c-cached">—</dd></div>
          <div class="shader-counter"><dt>${tx('Pipelines')}</dt><dd id="shader-c-pipelines">—</dd></div>
          <div class="shader-counter"><dt>${tx('Elapsed')}</dt><dd id="shader-c-elapsed">00:00</dd></div>
        </dl>
        <p class="callout-text" id="shader-compile-limit" role="status" hidden></p>
      </div>
      <div class="neo-row">
        <div class="neo-row-pair" id="quick-graphics-body">${renderQuickGraphicsInner()}</div>
        <section class="neo-card" id="neo-perf" aria-label="${tx('Performance in game')}">${renderPerfInner(!!process?.active && process.kind === 'play', getLanguage())}</section>
      </div>
      ${renderDashboardExtras()}
      <footer class="facts-bar" id="play-facts">${renderFactsBarInner()}</footer>
    </div>`
}

/* ============================================================================
 * Dashboard (top of the Play page): banner, launch button, component status,
 * news from the latest GitHub release and shortcuts. Everything shown here is
 * read from real launcher state; nothing is decorative-only.
 * ============================================================================ */

/** Original sunset artwork drawn in SVG: sun, horizon grid and palm silhouettes. */
const HERO_ART = `<svg class="vc-hero-art" viewBox="0 0 640 260" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
  <defs>
    <linearGradient id="vc-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1a1030"/><stop offset="0.6" stop-color="#3a1640"/><stop offset="1" stop-color="#ff4f8b" stop-opacity="0.55"/></linearGradient>
    <linearGradient id="vc-sun" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffb347"/><stop offset="0.55" stop-color="#ff7a45"/><stop offset="1" stop-color="#ff4f8b"/></linearGradient>
    <clipPath id="vc-sun-cut"><rect x="0" y="0" width="640" height="118"/><rect x="0" y="124" width="640" height="10"/><rect x="0" y="139" width="640" height="8"/><rect x="0" y="151" width="640" height="6"/><rect x="0" y="161" width="640" height="4"/></clipPath>
  </defs>
  <rect width="640" height="260" fill="url(#vc-sky)"/>
  <circle cx="452" cy="168" r="92" fill="url(#vc-sun)" clip-path="url(#vc-sun-cut)"/>
  <rect y="168" width="640" height="92" fill="#120c1e"/>
  <g stroke="#9b5cff" stroke-opacity="0.55" stroke-width="1">
    <path d="M0 176H640M0 188H640M0 204H640M0 226H640M0 254H640"/>
    <path d="M452 168L452 260M452 168L330 260M452 168L208 260M452 168L86 260M452 168L-36 260M452 168L574 260M452 168L696 260M452 168L818 260"/>
  </g>
  <path d="M0 168H640" stroke="#2de2e6" stroke-opacity="0.8" stroke-width="1.5"/>
  <g fill="#0b0712">
    <path d="M566 260 C568 220 572 190 580 150 L584 150 C578 190 576 222 576 260Z"/>
    <path d="M582 150c-18-6-36-2-52 8 16-4 32-4 46 2-16 2-30 10-40 22 14-10 30-16 44-16-8 8-12 18-14 30 8-12 16-22 26-28 4 10 6 22 4 34 6-12 8-26 4-38 12 0 24 6 34 16-6-12-18-22-32-26 14-4 30-2 42 6-10-10-26-16-44-14 6-8 16-14 28-16-14-2-28 4-38 14-2-6-4-10-8-12z"/>
    <path d="M604 260 C606 232 610 212 616 186 L619 186 C614 212 612 234 612 260Z"/>
    <path d="M617 186c-12-4-24-1-35 5 11-2 22-2 31 1-11 2-20 7-27 15 9-7 20-11 30-11-5 5-8 12-9 20 5-8 11-15 17-19 3 7 4 15 3 23 4-8 5-17 3-25 8 0 16 4 23 11-4-8-12-15-21-17 9-3 20-1 28 4-7-7-17-11-29-9 4-5 11-9 19-11-9-1-19 3-25 9-1-4-3-7-6-8z"/>
  </g>
</svg>`

function dashboardState(): { dot: string; text: string } {
  if (process?.active && process.kind === 'play') return { dot: 'live', text: t('Game running') }
  if (process?.active) return { dot: 'live', text: t('Preparing Shaders') }
  if (ready) return { dot: 'ok', text: t('Ready to play') }
  return { dot: 'warn', text: t('Setup required') }
}

function dashboardChips(): string {
  const { verified, recommended } = selectedRuntimes()
  const rtOk = runtimesChecked && recommended.length > 0 && verified === recommended.length
  const presence = presenceSummary()
  const update = updateInfo
    ? updateInfo.updateAvailable
      ? { dot: 'live', text: t('Update v{0}', updateInfo.latestVersion) }
      : { dot: 'ok', text: t('Launcher up to date') }
    : { dot: 'hollow', text: t('Checking…') }
  const chip = (dot: string, text: string, target: string) =>
    `<button type="button" class="vc-chip" ${target}><span class="dot ${dot}"></span><span>${esc(text)}</span></button>`
  return [
    chip(pathStates.gameDir.state === 'ok' ? 'ok' : 'warn', pathStates.gameDir.state === 'ok' ? t('Game found') : t('Game not found'), 'data-jump-settings="game" data-focus-path="gameDir"'),
    chip(!runtimesChecked ? 'hollow' : rtOk ? 'ok' : 'warn', !runtimesChecked ? t('Checking runtimes…') : t('{0}/{1} runtimes verified', verified, recommended.length), 'data-tab="Runtimes"'),
    chip(presence.dot, presence.text, 'data-tab="Discord"'),
    chip(update.dot, update.text, 'data-action="check-update"'),
  ].join('')
}

function dashboardStats(): string {
  const stat = (label: string, value: string) =>
    `<div class="vc-stat"><span class="vc-stat-label">${esc(label)}</span><span class="vc-stat-value">${esc(value)}</span></div>`
  const game = pathStates.gameDir.state === 'ok' && config.paths.gameDir ? baseName(config.paths.gameDir) : t('Not set')
  const up = settingValue('upscaler')
  const resolution = config.launch.resolution && config.launch.resolution !== 'default'
    ? formatChoiceLabel(config.launch.resolution)
    : t('Auto')
  const fps = settingValue('frame_rate')
  return [
    stat(t('Game'), game),
    stat(t('Upscaler'), up === 'default' ? t('Auto') : formatChoiceLabel(up)),
    stat(t('Output'), resolution),
    stat(t('FPS cap'), fps === 'default' ? t('Auto') : fps + ' FPS'),
  ].join('')
}

function renderDashboardHero(): string {
  const state = dashboardState()
  return `
    <section class="lh-top" aria-label="${tx('Dashboard')}">
      <div class="lh-launch">
        <button type="button" class="btn primary btn-launch lh-play" id="hero-launch" data-action="hero-play">${icons.play}<span>${tx('Launch Krypt')}</span></button>
        <p class="vc-hero-state" id="vc-hero-state"><span class="dot ${state.dot}"></span><span>${esc(state.text)}</span></p>
      </div>
      <div class="lh-side">
        ${renderPcHelper()}
        <section class="neo-card neo-glass" aria-label="${tx('News')}">
          <div class="neo-card-head"><span class="lh-head">${LH_ICONS.news}${tx('News')}</span><button type="button" class="neo-link" data-action="open-link" data-link="releases">${tx('See all')} →</button></div>
          <div id="vc-news">${renderNewsInner()}</div>
        </section>
      </div>
    </section>`
}

/** First lines of the latest release notes, as plain text. */
function newsLines(notes: string): string[] {
  return notes
    .split(/\r?\n/)
    .map(line => line.replace(/^#+\s*|^[-*]\s+|\*\*|`/g, '').trim())
    .filter(line => line && !/^https?:\/\//.test(line))
    .slice(0, 4)
}

function renderNewsInner(): string {
  if (!updateInfo) return `<p class="neo-empty">${tx('Checking…')}</p>`
  const first = newsLines(updateInfo.notes ?? '').find(line => !/^(nouveaut|what'?s new)/i.test(line)) ?? ''
  return `<div class="neo-news"><span class="neo-thumb" aria-hidden="true" style="background-image:url('${heroScene}')"></span><p><b>${esc(updateInfo.releaseName || 'Krypt v' + updateInfo.latestVersion)}</b>${esc(first)}</p></div>`
}

/** Below the hero: only the release news. The side menu already reaches every page. */
function renderDashboardExtras(): string {
  const presence = presenceSummary()
  const tile = (target: string, icon: string, title: string, sub: string, end: string) =>
    `<button type="button" class="neo-card neo-tile" ${target}><span class="neo-tile-icon">${icon}</span><span><b>${tx(title)}</b><small>${tx(sub)}</small></span>${end}</button>`
  return `
    <div class="neo-tiles">
      ${tile('data-tab="Mods"', LH_ICONS.puzzle, 'Mods & Extensions', 'Customize your experience', '<span class="neo-chev">›</span>')}
      ${tile('data-action="open-link" data-link="discord"', LH_ICONS.discord, 'Discord Rich Presence', 'Shows your game on Discord', `<span class="neo-pill ${presence.dot}">${esc(presence.dot === 'ok' ? t('Active') : presence.text)}</span>`)}
      ${tile('data-tab="Setup"', LH_ICONS.sync, 'Maintenance', 'Check, repair and optimize', '<span class="neo-chev">›</span>')}
    </div>`
}

/** Refreshes the dashboard in place (no full redraw, so focus is kept). */
function updateDashboard(): void {
  const stateEl = el('vc-hero-state')
  if (stateEl) {
    const state = dashboardState()
    stateEl.innerHTML = `<span class="dot ${state.dot}"></span><span>${esc(state.text)}</span>`
  }
  const stats = el('vc-stats')
  if (stats) stats.innerHTML = dashboardStats()
  const chips = el('vc-chips')
  if (chips && !chips.contains(document.activeElement)) chips.innerHTML = dashboardChips()
  const news = el('vc-news')
  if (news && !news.contains(document.activeElement)) news.innerHTML = renderNewsInner()
  const hero = el<HTMLButtonElement>('hero-launch')
  const bar = el<HTMLButtonElement>('topbar-launch')
  if (hero && bar) {
    const running = !!process?.active
    hero.disabled = bar.disabled
    hero.title = bar.title
    hero.classList.toggle('is-running', running)
    const label = running ? bar.querySelector('span')?.textContent ?? '' : starting ? t('Starting…') : t('Launch Krypt')
    hero.innerHTML = `${running ? icons.stop : icons.play}<span>${esc(label)}</span>`
  }
}

/* ============================================================================
 * SETTINGS VIEW (Downhill Revived Style: Clean Tabs, Flat Rows, Auto-Save)
 * ============================================================================ */

function renderTitleSettingRow(def: Definition): string {
  const isRes = def.launchOnly && def.key === 'resolution'
  const current = isRes ? config.launch.resolution : displayChoice(def.key)
  const modified = isRes ? isLaunchModified('resolution') : isTitleModified(def.key)
  const dim = getFieldDimState(def.key)
  const id = 'setting-' + def.key
  const desc = dim.disabled && dim.offHint ? dim.offHint
    : def.key === 'upscaler_mode' && isSeriesS() && !nativeAvailable()
      ? 'Series S DLAA requires DLSS and a resolution up to 2560×1440.'
      : friendlyDescriptions[def.key] ?? def.description

  let controlHtml = ''
  let cellClass = 'setting-control-cell'

  if (!isRes && (def.key === 'upscaler_sharpening' || def.key === 'gamma' || def.key === 'first_person_fov' || hdrSliderFields.includes(def.key))) {
    const sl = formatSliderReadout(def.key, current)
    controlHtml = `
      <div class="slider-control">
        <input type="range" id="${id}" class="slider-input ${sl.isDefault ? 'is-default' : ''}"
          data-slider="${esc(def.key)}" min="${sl.min}" max="${sl.max}" step="1" value="${sl.index}"
          style="--fill:${sl.pct}%" aria-label="${tx(def.label)}" aria-valuetext="${esc(sl.text)}"${dim.disabled ? ' disabled' : ''}>
        <span class="slider-readout ${sl.isDefault ? 'is-default' : ''}" id="slider-readout-${esc(def.key)}">${esc(sl.text)}</span>
      </div>`
  } else if (def.key === 'upscaler_mode') {
    cellClass += ' wide'
    controlHtml = renderUpscalerModeSelectHtml(id, dim.disabled)
  } else if (!isRes && titleSwitchOff[def.key]) {
    controlHtml = renderSwitch('title-switch', def.key, def.label, current === 'on', dim.disabled)
  } else if (!isRes && segmentedTitleControls[def.key]) {
    const segOptions = def.key === 'frame_generation' ? frameGenerationOptions() : segmentedTitleControls[def.key]
    controlHtml = renderSegmentedHtml('setting', def.key, current, segOptions, dim.disabled)
  } else if (!isRes && isBinarySwitchDef(def)) {
    controlHtml = renderSegmentedHtml('setting', def.key, current, automaticSwitchOptions, dim.disabled)
  } else {
    cellClass += ' wide'
    const defaultLabel = isRes
      ? defaultResolutionLabel()
      : def.defaultDetail
        ? t('Auto ({0})', formatChoiceLabel(def.defaultDetail))
        : t('Auto')
    const opts: [string, string][] = [
      ['default', defaultLabel],
      ...def.choices.map(choice => [choice, formatChoiceLabel(choice)] as [string, string]),
    ]
    const attr = isRes ? 'data-option="resolution"' : `data-setting="${esc(def.key)}"`
    controlHtml = `
      <div class="select-wrap">
        <select id="${id}" class="select-native" ${attr}${dim.disabled ? ' disabled' : ''}>
          ${opts.map(([v, l]) => `<option value="${esc(v)}"${current === v ? ' selected' : ''}>${tx(l)}</option>`).join('')}
        </select>
        <span class="select-chevron">${icons.chevron}</span>
      </div>`
  }

  return `
    <div class="setting-row ${modified ? 'is-modified' : ''} ${dim.disabled ? 'is-dimmed' : ''}" data-row-key="${esc(def.key)}">
      <div class="setting-info">
        <div class="setting-label-row">
          ${!isRes && !titleSwitchOff[def.key] && (segmentedTitleControls[def.key] || isBinarySwitchDef(def))
            ? `<span class="setting-label">${tx(def.label)}</span>`
            : `<label class="setting-label" for="${id}">${tx(def.label)}</label>`}
          ${badgesFor(def.key)}
          <span class="mod-dot" title="${esc(t('Modified from default'))}"></span>
        </div>
        ${def.advanced ? '' : '<p class="setting-desc">' + tx(desc) + '</p>'}
      </div>
      <div class="${cellClass}">
        <button type="button" class="btn sm icon-only ghost revert-btn"
          data-revert-kind="${isRes ? 'option' : 'setting'}" data-revert-key="${esc(def.key)}"
          title="${tx('Reset {0}', t(def.label))}" aria-label="${tx('Reset {0}', t(def.label))}"${dim.disabled ? ' disabled' : ''}>${icons.revert}</button>
        ${controlHtml}
      </div>
    </div>`
}

// Some catalogs use "Native" for display resolution. Give controller input
// its own translation key while keeping the English selector compact.
function launchChoiceLabel(label: string): string {
  return label === 'Native input' && getLanguage() === 'en' ? 'Native' : t(label)
}

function renderLaunchFieldRow(field: LaunchFieldMeta): string {
  const id = field.control === 'dll' ? 'path-mfgUnlocker' : 'option-' + field.key
  const val = config.launch[field.key]
  const modified = isLaunchModified(field.key)
  const dim = getFieldDimState(field.key)

  let desc = dim.disabled && dim.offHint ? dim.offHint : field.description
  let extraAction = ''

  if (field.key === 'dsInput' && val === 'native') {
    desc = t('Other controllers pause while a PlayStation controller is connected.')
  }
  if (field.key === 'dsInput' && val === 'sdl') {
    desc = t('SDL requires SDL3.dll. Trigger and light bar settings are saved for Auto or Native. USB haptics remain available.')
    // Runtime checks cover the executable folder only. A custom LARP_SDL_PATH
    // can still work, and a missing license alone does not prevent SDL loading.
    const sdl = runtimesChecked && packages.find(pkg => pkg.id === 'sdl')
    if (sdl && (sdl.missing.includes('SDL3.dll') || sdl.mismatched.includes('SDL3.dll'))) {
      desc += ' ' + t('Check SDL3.dll in Runtimes or in your custom SDL folder.')
    }
  }

  if (field.key === 'useMfgUnlocker' && !dim.disabled) {
    const stack = dlssFgStackState()
    if (stack.checked) {
      if (!stack.streamlineReady || !stack.mfgReady) {
        desc = t('Requires Streamline and the frame generation unlocker.')
        extraAction = `<button type="button" class="btn sm primary" data-action="install-dlss-fg">${icons.download}<span>${tx('Install')}</span></button>`
      }
    }
  }

  if (field.control === 'dll') {
    const strVal = String(val ?? '')
    return `
      <div class="setting-row is-path-row ${modified ? 'is-modified' : ''}" data-row-key="${esc(field.key)}">
        <div class="setting-path-head">
          <div class="setting-info">
            <div class="setting-label-row">
              <label class="setting-label" for="${id}">${tx(field.label)}</label>
              <span class="mod-dot" title="${tx('Modified from default')}"></span>
            </div>
            <p class="setting-desc">${tx(desc)}</p>
          </div>
          <button type="button" class="btn sm icon-only ghost revert-btn"
            data-revert-kind="option" data-revert-key="${esc(field.key)}"
            title="${tx('Clear {0}', t(field.label))}" aria-label="${tx('Clear {0}', t(field.label))}">${icons.revert}</button>
        </div>
        <div class="path-input-group">
          <input class="input" id="${id}" data-path="mfgUnlocker" spellcheck="false"
            value="${esc(strVal)}" placeholder="${tx('Auto · uses built-in mfg/MFGUnlocker.dll')}" title="${esc(strVal)}">
          ${strVal ? `<button type="button" class="btn sm icon-only ghost" data-clear-path="mfgUnlocker" title="${tx('Clear override')}" aria-label="${tx('Clear override')}">${icons.close}</button>` : ''}
          <button type="button" class="btn sm" id="browse-mfgUnlocker" data-pick="mfgUnlocker">${icons.folder}<span>${tx('Browse')}</span></button>
        </div>
      </div>`
  }

  let controlHtml = ''
  let cellClass = 'setting-control-cell'

  if (field.control === 'segmented' && field.choices) {
    controlHtml = renderSegmentedHtml(
      'option',
      field.key,
      String(val),
      field.choices.map(([v, l]) => ({ value: v, label: l })),
      dim.disabled,
    )
  } else if (field.control === 'select' && field.choices) {
    cellClass += ' wide'
    controlHtml = `
      <div class="select-wrap">
        <select id="${id}" class="select-native" data-option="${esc(field.key)}"${dim.disabled ? ' disabled' : ''}>
          ${field.choices.map(([v, l]) => `<option value="${esc(v)}"${String(val) === v ? ' selected' : ''}>${esc(launchChoiceLabel(l))}</option>`).join('')}
        </select>
        <span class="select-chevron">${icons.chevron}</span>
      </div>`
  } else if (field.control === 'toggle') {
    controlHtml = extraAction + renderSwitch('option', field.key, field.label, Boolean(val), dim.disabled)
  } else {
    cellClass += ' num-cell'
    controlHtml = `
      <div class="num-wrap ${field.unit ? 'has-unit' : ''}">
        <input id="${id}" class="input" type="number" data-option="${esc(field.key)}"
          value="${val == null ? '' : esc(val)}"
          ${field.min != null ? `min="${field.min}"` : ''}
          ${field.max != null ? `max="${field.max}"` : ''}
          step="${field.control === 'integer' ? '1' : 'any'}"
          placeholder="${esc(t(field.placeholder ?? ''))}"${dim.disabled ? ' disabled' : ''}>
        ${field.unit ? `<span class="num-unit">${esc(field.unit)}</span>` : ''}
      </div>`
  }

  return `
    <div class="setting-row ${modified ? 'is-modified' : ''} ${dim.disabled ? 'is-dimmed' : ''}" data-row-key="${esc(field.key)}">
      <div class="setting-info">
        <div class="setting-label-row">
          ${field.control === 'segmented'
            ? `<span class="setting-label">${tx(field.label)}</span>`
            : `<label class="setting-label" for="${id}">${tx(field.label)}</label>`}
          ${badgesFor(field.key)}
          <span class="mod-dot" title="${esc(t('Modified from default'))}"></span>
        </div>
        <p class="setting-desc">${esc(t(desc))}</p>
      </div>
      <div class="${cellClass}">
        <button type="button" class="btn sm icon-only ghost revert-btn"
          data-revert-kind="option" data-revert-key="${esc(field.key)}"
          title="${tx('Reset {0}', t(field.label))}" aria-label="${tx('Reset {0}', t(field.label))}"${dim.disabled ? ' disabled' : ''}>${icons.revert}</button>
        ${controlHtml}
      </div>
    </div>`
}

function pathIndicator(key: keyof Paths) {
  const { state, detail } = pathStates[key]
  return {
    dot: 'dot ' + (state === 'ok' ? 'ok' : state === 'optional' ? 'hollow' : 'warn'),
    label: 'path-state-inline ' + (state === 'ok' ? 'ok' : state === 'optional' ? '' : 'warn'),
    invalid: state === 'error' || state === 'missing',
    detail: backendText(detail),
  }
}

function renderPathSettingRow(key: keyof Paths): string {
  const field = pathFields.find(f => f.key === key)!
  const val = key === 'cacheDir' && cacheEdit ? cacheEdit.value : config.paths[key]
  const status = pathIndicator(key)
  const clearBtn =
    field.optional && val
      ? `<button type="button" class="btn sm icon-only ghost" data-clear-path="${field.key}" title="${tx('Clear {0}', t(field.label))}" aria-label="${tx('Clear {0}', t(field.label))}">${icons.close}</button>`
      : ''

  return `
    <div class="setting-row is-path-row" data-path-row="${field.key}">
      <div class="setting-path-head">
        <div class="setting-info">
          <div class="setting-label-row">
            <span class="${status.dot}" id="path-dot-${field.key}"></span>
            <label class="setting-label" for="path-${field.key}">${tx(field.label)}</label>
            <span class="${status.label}" id="path-state-${field.key}">${esc(status.detail)}</span>
          </div>
          <p class="setting-desc">${tx(field.help)}</p>
        </div>
      </div>
      <div class="path-input-group">
        <input class="input" id="path-${field.key}" data-path="${field.key}" spellcheck="false"
          aria-describedby="path-state-${field.key}" aria-invalid="${status.invalid}"
          value="${esc(val)}" placeholder="${tx(field.help)}" title="${esc(val)}">
        ${clearBtn}
        ${field.key === 'cacheDir' ? `<button type="button" class="btn sm" id="open-cache" data-action="open-cache">${tx('Open shader cache')}</button>` : ''}
        <button type="button" class="btn sm" id="browse-${field.key}" data-pick="${field.key}">${icons.folder}<span>${tx('Browse')}</span></button>
      </div>
    </div>`
}

function renderFieldByKey(key: string): string {
  const def = definitions.get(key)
  if (def) return renderTitleSettingRow(def)
  const lf = launchFields.find(f => f.key === key)
  if (lf) return renderLaunchFieldRow(lf)
  return ''
}

function renderUpscalingCallout(): string {
  const nvidia = isNvidiaGpu()
  const stack = dlssFgStackState()

  if (!nvidia) {
    return `
      <div class="callout" role="note">
        <div class="callout-body">
          <span class="callout-icon">${icons.info}</span>
          <p class="callout-text">
            ${vendor(hardware) === 'amd' ? tx('Use FSR on Radeon. DLSS requires an NVIDIA RTX card.') : tx('Try FSR Quality with 2× frame generation on AMD or Intel.')}
          </p>
        </div>
        <div class="callout-actions">
          <button type="button" class="btn sm primary" data-action="apply-best-preset">${tx('Apply FSR 2× Setup')}</button>
        </div>
      </div>`
  }

  const needsInstall = stack.checked && (!stack.streamlineReady || !stack.mfgReady)
  return `
    <div class="callout" role="note">
      <div class="callout-body">
        <span class="callout-icon">${icons.spark}</span>
        <p class="callout-text">
          ${t('Use DLSS frame generation for smoother motion on RTX cards.')}
        </p>
      </div>
      <div class="callout-actions">
        ${
          needsInstall
            ? `<button type="button" class="btn sm primary" data-action="install-dlss-fg">${icons.download}<span>${tx('Install DLSS FG + MFG')}</span></button>`
            : ''
        }
        <button type="button" class="btn sm ${needsInstall ? '' : 'primary'}" data-action="apply-best-preset">${tx('Apply RTX preset')}</button>
      </div>
    </div>`
}

function renderDlssRuntimeCallouts(): string {
  if (!runtimesChecked) return ''
  const dlssAvailable = !getFieldDimState('dlssInt8').disabled
  const fg = settingValue('frame_generation')
  const fgActive = fg !== 'default' && fg !== 'off'
  const wantsXess = settingValue('upscaler') === 'xess' || (fgActive && settingValue('frame_generator') === 'xess')
  const features = [
    { enabled: wantsXess, id: 'xess', label: 'Intel XeSS 3.0.2' },
    { enabled: dlssAvailable && settingValue('ray_reconstruction') === 'on', id: 'dlss-rr', label: t('DLSS Ray Reconstruction') },
    { enabled: dlssAvailable && config.launch.dlssInt8 !== 'off', id: 'dlss-int8', label: t('DLSS INT8 Accelerator') },
  ]
  const unavailable = !config.paths.larpExe
  const disabled = unavailable || runtimeBusy || isBusyProcess() || updateInstalling
  return features
    .filter(({ enabled, id }) => enabled && packages.some(pkg => pkg.id === id && pkg.status === 'Missing'))
    .map(({ id, label }) => `
      <div class="callout" role="note">
        <div class="callout-body">
          <span class="callout-icon">${icons.info}</span>
          <p class="callout-text">${tx('Install {0} to use this option.', label)}</p>
        </div>
        <div class="callout-actions">
          <button type="button" class="btn sm primary" data-runtime="${esc(id)}" data-unavailable="${unavailable}"${disabled ? ' disabled' : ''}>
            ${icons.download}<span>${tx('Install {0}', label)}</span>
          </button>
        </div>
      </div>`)
    .join('')
}

function formatKeyLabel(token: string): string {
  const map: Record<string, string> = {
    Mouse1: t('LMB'),
    Mouse2: t('RMB'),
    Mouse3: t('MMB'),
    Mouse4: t('MB4'),
    Mouse5: t('MB5'),
    WheelUp: t('Wheel ↑'),
    WheelDown: t('Wheel ↓'),
    CapsLock: 'Caps',
    Backspace: 'Bksp',
    Left: '←',
    Up: '↑',
    Right: '→',
    Down: '↓',
  }
  if (map[token]) return map[token]
  if (/^0x[0-9a-f]{2}$/i.test(token)) {
    const code = Number.parseInt(token.slice(2), 16)
    if (code >= 0x70 && code <= 0x7b) return `F${code - 0x6f}`
    if (code >= 0x60 && code <= 0x69) return `Num${code - 0x60}`
    const vkNames: Record<number, string> = {
      0x14: 'Caps',
      0x21: 'PgUp',
      0x22: 'PgDn',
      0x23: 'End',
      0x24: 'Home',
      0x2d: 'Ins',
      0x2e: 'Del',
      0xa0: 'LShift',
      0xa1: 'RShift',
      0xa2: 'LCtrl',
      0xa3: 'RCtrl',
      0xa4: 'LAlt',
      0xa5: 'RAlt',
      0xba: ';',
      0xbb: '=',
      0xbc: ',',
      0xbd: '-',
      0xbe: '.',
      0xbf: '/',
      0xc0: '`',
      0xdb: '[',
      0xdc: '\\',
      0xdd: ']',
      0xde: "'",
    }
    if (vkNames[code]) return vkNames[code]
  }
  return token
}

function domKeyToToken(event: KeyboardEvent): string | null {
  const { code, key } = event
  // Numpad and top-row digits have distinct Windows virtual keys. For
  // letters prefer the keyboard layout, with a fallback for non-Latin input.
  if (/^Numpad[0-9]$/.test(code)) return 'Num' + code.slice(6)
  if (/^Digit[0-9]$/.test(code)) return code.slice(5)
  if (/^[a-z0-9]$/i.test(key)) return key.toUpperCase()
  if (/^Key[A-Z]$/.test(code)) return code.slice(3)
  const named: Record<string, string> = {
    Backspace: 'Backspace',
    Tab: 'Tab',
    Enter: 'Enter',
    NumpadEnter: 'Enter',
    ShiftLeft: 'Shift',
    ShiftRight: 'Shift',
    ControlLeft: 'Ctrl',
    ControlRight: 'Ctrl',
    AltLeft: 'Alt',
    AltRight: 'Alt',
    CapsLock: 'CapsLock',
    Space: 'Space',
    ArrowLeft: 'Left',
    ArrowUp: 'Up',
    ArrowRight: 'Right',
    ArrowDown: 'Down',
  }
  if (named[code]) return named[code]
  if (/^F([1-9]|1[0-2])$/.test(code)) {
    return code
  }
  const extraVk: Record<string, number> = {
    CapsLock: 0x14,
    PageUp: 0x21,
    PageDown: 0x22,
    End: 0x23,
    Home: 0x24,
    Insert: 0x2d,
    Delete: 0x2e,
    Semicolon: 0xba,
    Equal: 0xbb,
    Comma: 0xbc,
    Minus: 0xbd,
    Period: 0xbe,
    Slash: 0xbf,
    Backquote: 0xc0,
    BracketLeft: 0xdb,
    Backslash: 0xdc,
    BracketRight: 0xdd,
    Quote: 0xde,
  }
  if (extraVk[code] != null) {
    return '0x' + extraVk[code].toString(16).toUpperCase().padStart(2, '0')
  }
  return null
}

function mouseButtonToToken(button: number): string | null {
  switch (button) {
    case 0:
      return 'Mouse1'
    case 2:
      return 'Mouse2'
    case 1:
      return 'Mouse3'
    case 3:
      return 'Mouse4'
    case 4:
      return 'Mouse5'
    default:
      return null
  }
}

function bindingPaths() {
  const { bindings, gameDir, dataDir } = config.paths
  return { bindingsPath: bindings, gameDir, dataDir }
}

function applyBindings(payload: BindingsPayload): void {
  bindingsState = payload.bindings ?? undefined
  bindingsSource = payload.source
  bindingsError = payload.error ?? undefined
}

async function refreshBindings(notify = false): Promise<void> {
  if (bindingsSaveTimer !== undefined) void persistBindings()
  const revision = ++bindingsRevision
  bindingsLoading = true
  bindingsError = undefined
  try {
    await bindingsQueue
    if (revision !== bindingsRevision) return
    const payload = await invoke<BindingsPayload>('load_bindings', bindingPaths())
    if (revision !== bindingsRevision) return
    applyBindings(payload)
    if (notify) {
      if (payload.error) setNotice(payload.error, true)
      else setNotice(t('Reloaded bindings.ini from disk.'))
    }
  } catch (error) {
    if (revision !== bindingsRevision) return
    bindingsState = undefined
    bindingsSource = undefined
    bindingsError = error instanceof Error ? error.message : String(error)
    if (notify) setNotice(error, true)
  } finally {
    if (revision === bindingsRevision) {
      bindingsLoading = false
      if (tab === 'Settings' && settingsTab === 'keybinds') drawSettingsTabContent()
    }
  }
}

// Both saves and resets replace the whole file. Serialize immutable snapshots
// and ignore stale responses so older edits cannot win on disk or on screen.
function persistBindings(label = t('Saved'), reset = false): Promise<void> {
  window.clearTimeout(bindingsSaveTimer)
  bindingsSaveTimer = undefined
  if (!bindingsSource || (!bindingsState && !reset)) return bindingsQueue
  // Queued edits from the same load share the last written revision.
  // A reload starts a new chain and cannot retarget an older edit.
  const expected = bindingsSource
  const revision = ++bindingsRevision
  const paths = bindingPaths()
  const snapshot = reset ? undefined : structuredClone(bindingsState)
  bindingsLoading = reset
  if (reset) {
    // A second edit must start with the restored defaults, never the old map.
    bindingsState = undefined
    drawSettingsTabContent()
  }
  savingCount++
  updateSyncPill()
  bindingsQueue = bindingsQueue.then(async () => {
    const payload = reset
      ? await invoke<BindingsPayload>('reset_bindings', { ...paths, expected })
      : await invoke<BindingsPayload>('save_bindings', { ...paths, expected, bindings: snapshot })
    Object.assign(expected, payload.source)
    if (revision !== bindingsRevision) return
    applyBindings(payload)
    // A first save may have fallen back to the data folder: keep the label in step.
    const path = document.getElementById('kb-toolbar-path')
    if (path) path.title = path.textContent = payload.source.path
    if (config.paths.bindings !== payload.source.path) {
      config.paths.bindings = payload.source.path
      await saveConfig()
    }
    if (revision === bindingsRevision) flashSaved(label)
  }).catch(error => {
    if (revision !== bindingsRevision) return
    if (error === 'bindings-changed') {
      bindingsState = undefined
      bindingsSource = undefined
      capturingBind = null
      bindingsError = t('Bindings changed on disk. Your edit was not saved. Reload and try again.')
      reportSaveFailure(bindingsError)
      if (!reset && tab === 'Settings') drawSettingsTabContent()
      return
    }
    bindingsError = error instanceof Error ? error.message : String(error)
    reportSaveFailure(error)
  }).finally(() => {
    savingCount = Math.max(0, savingCount - 1)
    updateSyncPill()
    if (reset && revision === bindingsRevision) {
      bindingsLoading = false
      if (tab === 'Settings' && settingsTab === 'keybinds') drawSettingsTabContent()
    }
  })
  return bindingsQueue
}

function scheduleBindingsSave(label = t('Saved'), delay = 180): void {
  bindingsRevision++
  bindingsLoading = false
  window.clearTimeout(bindingsSaveTimer)
  bindingsSaveTimer = window.setTimeout(() => {
    void persistBindings(label)
  }, delay)
}

// A binding save can enqueue a config save when it creates bindings.ini.
// Include edits made while waiting, and stop launch/update if a write fails.
async function flushPendingWrites(): Promise<void> {
  const previousFailure = lastSaveFailure
  while (true) {
    if (colorSaveTimer !== undefined) {
      window.clearTimeout(colorSaveTimer)
      colorSaveTimer = undefined
      void saveConfig().catch(() => undefined)
    }
    if (bindingsSaveTimer !== undefined) void persistBindings()
    void flushSettingWrites()
    const pending = [configQueue, settingsQueue, bindingsQueue]
    await Promise.all(pending)
    if (pending[0] === configQueue && pending[1] === settingsQueue && pending[2] === bindingsQueue &&
        colorSaveTimer === undefined && bindingsSaveTimer === undefined && settingFlushTimer === undefined) break
  }
  if (lastSaveFailure && lastSaveFailure !== previousFailure) throw lastSaveFailure.error
}

function commitCapturedKey(token: string): void {
  if (!capturingBind || !bindingsState) return
  const { action, index } = capturingBind
  capturingBind = null
  const current = [...(bindingsState.keys[action] ?? [])]
  const existingIdx = current.findIndex(k => k.toLowerCase() === token.toLowerCase())
  // Replacing a slot with a key that already belongs to the same action
  // removes only the old slot. Never overwrite an unrelated third key.
  if (index === null) {
    if (existingIdx === -1) current.push(token)
  } else if (existingIdx !== -1 && existingIdx !== index) {
    current.splice(index, 1)
  } else {
    current[index] = token
  }
  bindingsState.keys[action] = current
  drawSettingsTabContent()
  const selected = current.findIndex(k => k.toLowerCase() === token.toLowerCase())
  el(`bind-${action}-${selected}`)?.focus({ preventScroll: true })
  void persistBindings(t('Keybind saved'))
}

/** Settings › Game & folders: one click to the things people look for most. */
function renderShortcutsSection(): string {
  const item = (icon: string, label: string, desc: string, attrs: string, disabled = false) => `
    <button type="button" class="shortcut" ${attrs}${disabled ? ' disabled' : ''}>
      <span class="shortcut-icon">${icon}</span>
      <span class="shortcut-text"><b>${tx(label)}</b><span>${tx(desc)}</span></span>
    </button>`
  const { verified, recommended } = selectedRuntimes()
  const components = !runtimesChecked
    ? t('Checking…')
    : verified === recommended.length ? t('All installed') : t('{0} to download', recommended.length - verified)
  return `
    <div class="adv-section">
      <h3 class="adv-section-title">${esc(t('Shortcuts'))}</h3>
      <div class="shortcut-grid">
        <button type="button" class="shortcut" data-tab="Runtimes">
          <span class="shortcut-icon">${icons.runtimes}</span>
          <span class="shortcut-text"><b>${tx('Components & downloads')}</b><span>${esc(components)}</span></span>
        </button>
        ${item(icons.refresh, 'Check for updates', 'Looks for a new Krypt version now.', 'data-action="check-update"', updateInstalling)}
        ${item(icons.folder, 'Game folder', 'Opens the folder with the game files.', 'data-action="open-game-dir"', !config.paths.gameDir)}
        ${item(icons.folder, 'Settings folder', 'Opens settings.ini and your saves.', 'data-action="open-config-dir"', !config.paths.dataDir)}
        ${item(icons.revert, 'Reset graphics', 'Back to the game defaults, after a confirmation.', 'data-action="reset-graphics"')}
        ${item(icons.palette, 'Launcher display', 'Language and interface size, just below.', 'data-action="focus-appearance"')}
      </div>
    </div>`
}

function renderAppearanceSection(): string {
  const currentLang = config.language
  const langSelectHtml = `
    <div class="select-wrap">
      <select id="launcher-language" class="select-native" data-launcher-language="1">
        ${LAUNCHER_LANGUAGES.map(([code, label]) => `<option value="${esc(code)}"${currentLang === code ? ' selected' : ''}>${esc(code === 'auto' ? t(label) : label)}</option>`).join('')}
      </select>
      <span class="select-chevron">${icons.chevron}</span>
    </div>`

  return `
    <div class="adv-section">
      <h3 class="adv-section-title">${esc(t('Appearance & Language'))}</h3>
      <div class="flat-rows">
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-label-row">
              <label class="setting-label" for="launcher-language">${esc(t('Launcher Language'))}</label>
            </div>
            <p class="setting-desc">${esc(t('System Default follows Windows.'))}</p>
          </div>
          <div class="setting-control-cell wide">${langSelectHtml}</div>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-label-row">
              <span class="setting-label">${esc(t('Interface size'))}</span>
            </div>
            <p class="setting-desc">${esc(t('Auto shrinks the interface in a small window and enlarges it gently on a big screen (about 115 % in full screen at 1080p, at most 130 %).'))}</p>
          </div>
          <div class="setting-control-cell">${renderUiScaleControl()}</div>
        </div>
      </div>
    </div>`
}

function renderBindingSwitch(key: keyof Bindings, label: string, description: string): string {
  return `
    <div class="setting-row">
      <div class="setting-info">
        <div class="setting-label-row"><label class="setting-label" for="kb-bool-${key}">${tx(label)}</label></div>
        <p class="setting-desc">${tx(description)}</p>
      </div>
      <div class="setting-control-cell">${renderSwitch('kb-bool', key, label, Boolean(bindingsState?.[key]))}</div>
    </div>`
}

function renderKeybindsTab(): string {
  if (bindingsLoading && !bindingsState) {
    return `<div class="empty-state">${tx('Loading bindings.ini…')}</div>`
  }
  if (!bindingsState) {
    return `<div class="empty-state">${esc(bindingsError ? backendText(bindingsError) : t('Could not load bindings.ini.'))}
      <div style="margin-top:10px"><button type="button" class="btn sm" data-action="reload-bindings">${icons.refresh}<span>${tx('Retry')}</span></button></div>
    </div>`
  }
  const b = bindingsState
  const aimSliderPct = Math.max(0, Math.min(100, ((b.aimSensitivity - 0.0001) / (0.01 - 0.0001)) * 100))
  const stickSliderPct = Math.max(0, Math.min(100, ((b.sensitivity - 0.01) / (0.5 - 0.01)) * 100))

  const conflicts = bindingConflicts(b.keys, boot.singleKeyActions)
  const actionLabels = new Map(keybindGroups.flatMap(g => g.actions.map(a => [a.key, t(a.label)] as const)))
  const groupsHtml = keybindGroups
    .map(group => {
      const rowsHtml = group.actions
        .map(action => {
          const bound = b.keys[action.key] ?? []
          const single = boot.singleKeyActions.includes(action.key)
          const isCapturingHere = capturingBind?.action === action.key
          const warnings = (conflicts.get(action.key) ?? []).map(({ index, others }) => {
            const names = others.map(key => actionLabels.get(key) ?? key).join(', ')
            const clear = tx('Clear {0}', t(action.label))
            const keyLabel = bound.length > 1 ? esc(formatKeyLabel(bound[index])) : ''
            return `<div class="kb-conflict">
              ${keyLabel ? `<bdi>${keyLabel}</bdi> · ` : ''}${tx('Also bound to {0}', names)} ·
              <button type="button" class="link-btn" data-kb-remove="${esc(action.key)}" data-kb-index="${index}"
                ${keyLabel ? `aria-label="${clear} · ${keyLabel}"` : ''}>${clear}</button>
            </div>`
          }).join('')
          const pillsHtml = bound
            .map((token, idx) => {
              if (isCapturingHere && capturingBind?.index === idx) {
                return `<span class="kb-capture-box">
                  <span class="kb-capture-prompt" role="status">${tx('Press key / mouse…')}</span>
                  <button type="button" class="btn sm ghost" data-kb-bind-esc="1" title="${tx('Bind Escape key')}">Esc</button>
                  <button type="button" class="btn sm ghost" id="bind-${esc(action.key)}-${capturingBind?.index ?? 'add'}" data-kb-cancel="1">${tx('Cancel')}</button>
                </span>`
              }
              return `<span class="kb-pill">
                <button type="button" class="kb-pill-key" id="bind-${esc(action.key)}-${idx}" data-kb-capture="${esc(action.key)}" data-kb-index="${idx}" title="${tx('Click to rebind ({0})', token)}">${esc(formatKeyLabel(token))}</button>
                <button type="button" class="kb-pill-remove" data-kb-remove="${esc(action.key)}" data-kb-index="${idx}" aria-label="${tx('Remove {0} from {1}', token, t(action.label))}">${icons.close}</button>
              </span>`
            })
            .join('')

          const addCaptureHtml =
            isCapturingHere && capturingBind?.index === null
              ? `<span class="kb-capture-box">
                  <span class="kb-capture-prompt" role="status">${tx('Press key / mouse…')}</span>
                  <button type="button" class="btn sm ghost" data-kb-bind-esc="1" title="${tx('Bind Escape key')}">Esc</button>
                  <button type="button" class="btn sm ghost" id="bind-${esc(action.key)}-${capturingBind?.index ?? 'add'}" data-kb-cancel="1">${tx('Cancel')}</button>
                </span>`
              : `<button type="button" class="kb-add-btn" id="bind-${esc(action.key)}-add" data-kb-capture="${esc(action.key)}">${bound.length ? t('+ Add') : t('+ Bind')}</button>`

          return `
            <div class="setting-row">
              <div class="setting-info">
                <div class="setting-label-row">
                  <span class="setting-label">${tx(action.label)}</span>
                  <span class="kb-pad-tag">${tx(action.pad)}</span>
                </div>
                <p class="setting-desc">${tx(action.description)}</p>
              </div>
              <div class="setting-control-cell">
                <div class="kb-pills" role="group" aria-label="${tx(action.label)}">${pillsHtml}${single && bound.length ? '' : addCaptureHtml}</div>
                ${single && bound.length > 1 ? `<strong role="alert">${tx('Keep only one key for this action.')}</strong>` : ''}
                ${warnings}
              </div>
            </div>`
        })
        .join('')

      if (group.collapsible) {
        return `
          <details class="card adv-disclosure" id="kb-look-disclosure"${lookKeysOpen ? ' open' : ''}>
            <summary>
              <span class="card-head-left">
                <span class="card-title">${tx(group.title)}</span>
                <span class="card-subtitle">${tx('Hold Alt + mouse or use I/J/K/L for 360° minigames (hotwiring, lockpicking, fishing)')}</span>
              </span>
              <span class="chevron">${icons.chevron}</span>
            </summary>
            <div class="flat-rows inset">${rowsHtml}</div>
          </details>`
      }

      return `
        <div class="adv-section">
          <h3 class="adv-section-title">${tx(group.title)}</h3>
          <div class="flat-rows">${rowsHtml}</div>
        </div>`
    })
    .join('')

  return `
    <div class="kb-toolbar">
      <div class="kb-toolbar-meta">
        <span id="kb-toolbar-path" class="kb-toolbar-path" title="${esc(bindingsSource?.path ?? '')}">${esc(bindingsSource?.path || 'bindings.ini')}${bindingsSource?.digest ? '' : tx(' (will be created on edit)')}</span>
        <span class="kb-toolbar-hint">${tx('Click any binding to rebind with keyboard, mouse buttons (LMB–MB5), or scroll wheel. Esc cancels capture.')}</span>
      </div>
      <button type="button" class="btn sm ghost" data-action="reload-bindings" title="${tx('Reload bindings.ini from disk')}">
        ${icons.refresh}<span>${tx('Reload')}</span>
      </button>
    </div>

    <div class="adv-section">
      <h3 class="adv-section-title">${tx('DualSense Controller')}</h3>
      <div class="flat-rows">${dualsenseFields.map(renderFieldByKey).join('')}</div>
    </div>

    <div class="adv-section">
      <h3 class="adv-section-title">${tx('Mouse, Aim & Sprint')}</h3>
      <div class="flat-rows">
        ${renderBindingSwitch('nativeAim', 'Native 1:1 Mouse Aim',
          'Hooks the game camera for raw 1:1 mouse input without stick acceleration.')}

        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-label-row"><label class="setting-label" id="kb-label-aimSensitivity" for="kb-range-aimSensitivity">${tx('1:1 Aim Sensitivity')}</label></div>
            <p class="setting-desc">${tx('Radians per mouse count when Native 1:1 Aim is enabled (default 0.0015).')}</p>
          </div>
          <div class="setting-control-cell">
            <div class="kb-sens-control">
              <input type="range" class="slider-input" id="kb-range-aimSensitivity" data-kb-range="aimSensitivity" min="0.0001" max="0.01" step="0.0001"
                value="${Math.min(0.01, Math.max(0.0001, b.aimSensitivity))}" style="--fill:${aimSliderPct}%">
              <input type="number" class="input num" id="kb-num-aimSensitivity" aria-labelledby="kb-label-aimSensitivity" data-kb-num="aimSensitivity" min="0.00005" max="0.05" step="0.0001"
                value="${b.aimSensitivity}">
            </div>
          </div>
        </div>

        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-label-row"><label class="setting-label" id="kb-label-sensitivity" for="kb-range-sensitivity">${tx('Stick Look Sensitivity')}</label></div>
            <p class="setting-desc">${tx('Fallback right-stick deflection per pixel when Native Aim is off or in weapon wheel (default 0.135).')}</p>
          </div>
          <div class="setting-control-cell">
            <div class="kb-sens-control">
              <input type="range" class="slider-input" id="kb-range-sensitivity" data-kb-range="sensitivity" min="0.01" max="0.5" step="0.005"
                value="${Math.min(0.5, Math.max(0.01, b.sensitivity))}" style="--fill:${stickSliderPct}%">
              <input type="number" class="input num" id="kb-num-sensitivity" aria-labelledby="kb-label-sensitivity" data-kb-num="sensitivity" min="0.005" max="5" step="0.005"
                value="${b.sensitivity}">
            </div>
          </div>
        </div>

        ${renderBindingSwitch('invertY', 'Invert Y-Axis',
          'Swaps vertical up and down look direction for 1:1 mouse aim.')}

        ${renderBindingSwitch('menuMouse', 'Menu & Map Mouse Cursor',
          'Enables hover selection, left/right click, wheel scroll, and map dragging with the mouse.')}

        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-label-row"><span class="setting-label">${tx('On-Screen Button Prompts')}</span></div>
            <p class="setting-desc">${tx('Shows PC keyboard key caps matching your bindings.ini, PlayStation symbols, or Xbox icons (applies on next launch).')}</p>
          </div>
          <div class="setting-control-cell">
            ${renderChoices('kb-prompts', 'prompts', 'On-Screen Button Prompts', b.prompts, promptStyleOptions)}
          </div>
        </div>

        ${renderBindingSwitch('nativeActions', 'Native PC Actions',
          'Use the game’s keyboard controls for driving and other actions.')}

        ${renderBindingSwitch('autoPadLayout', 'Automatic controller layout',
          'Match on-foot keyboard controls to the in-game controller layout. Turn off to use your button bindings directly.')}

        ${renderBindingSwitch('wheelWeaponSwitch', 'Scroll-Wheel Weapon Switch',
          'Scroll wheel cycles weapons on foot and items inside the Weapon Wheel (Map zoom and Menus unaffected).')}

        ${renderBindingSwitch('keyboardDriving', 'Per-Seat Keyboard Driving & Aircraft',
          'W/S gas and brake, Space for handbrake, boat jump or cinematic Auto Drive. In flight, W/S control throttle, Shift/Ctrl pitch, Q/E yaw and G landing gear. F5 toggles keyboard driving.')}

        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-label-row"><span class="setting-label">${tx('Vehicle Camera Auto-Center')}</span></div>
            <p class="setting-desc">${tx('Auto holds the camera free for 1.5s after mouse motion (GTA V PC feel). F8 cycles live in-game.')}</p>
          </div>
          <div class="setting-control-cell">
            ${renderChoices('kb-autocenter', 'vehicleAutoCenter', 'Vehicle Camera Auto-Center', b.vehicleAutoCenter, autoCenterOptions)}
          </div>
        </div>

        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-label-row"><span class="setting-label">${tx('Sprint Mode')}</span></div>
            <p class="setting-desc">${tx('Only used with an extra sprint key.')}</p>
          </div>
          <div class="setting-control-cell">
            ${renderChoices('kb-sprint', 'sprintMode', 'Sprint Mode', b.sprintMode, sprintModeOptions)}
          </div>
        </div>
      </div>
    </div>

    ${groupsHtml}`
}

// Keep the same keyboard target through synchronous UI redraws. A reset button
// disappears when the value returns to its default, so focus its control instead.
function replaceContent(host: HTMLElement, html: string): void {
  const active = document.activeElement
  const previous = active instanceof HTMLElement && host.contains(active) ? active : null
  const rowKey = previous?.dataset.revertKey ?? previous?.dataset.clearPath
  host.innerHTML = html
  if (!previous) return
  const next = rowKey
    ? el('path-' + rowKey) ?? host.querySelector<HTMLElement>(`[data-row-key="${CSS.escape(rowKey)}"] :is(input, select, [role="radio"][tabindex="0"])`)
    : previous.id ? el(previous.id) : null
  next?.focus({ preventScroll: true })
}

function syncSettingsFilterUi(): void {
  const input = el<HTMLInputElement>('settings-query')
  if (input && input.value !== settingsQuery) input.value = settingsQuery
  const clear = el('settings-query-clear')
  if (clear) clear.hidden = !settingsQuery
  el('changed-filter')?.setAttribute('aria-pressed', String(changedOnly))
}

const SETTINGS_SEARCH_TABS = ['graphics', 'upscaling', 'game', 'keybinds', 'advanced'] as const

function settingsSearchTerms(query: string): string[] {
  return [...new Set(query.trim().toLowerCase().split(/\s+/).filter(Boolean))].sort((a, b) => b.length - a.length)
}

function highlightTerms(text: string, terms: string[]): string {
  if (!terms.length) return esc(text)
  const pattern = terms.map(term => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
  return text.split(new RegExp('(' + pattern + ')', 'giu'))
    .map((part, i) => i % 2 ? `<mark>${esc(part)}</mark>` : esc(part)).join('')
}

/** Words a row can be found by: its visible text, its key and its choices, in English and in French. */
function settingSearchText(row: HTMLElement, key: string, section: string): string {
  const def = definitions.get(key)
  const launch = launchFields.find(f => f.key === key)
  const parts = [
    row.querySelector('.setting-info')?.textContent ?? '', key, section, t(section),
    row.closest('.adv-section')?.querySelector('.adv-section-title')?.textContent ?? '',
    def?.label, def?.description, friendlyDescriptions[key], launch?.label, launch?.description,
    ...(def?.choices ?? []), ...(launch?.choices?.map(c => c[1]) ?? []),
    ...(segmentedTitleControls[key] ?? []).map(o => o.label),
  ]
  if (key === 'neural_rendering' || key === 'neural_rendering_scale') parts.push('DLSS5', 'DLSS 5')
  return parts.flatMap(part => part ? [part, t(part)] : []).join(' ').toLowerCase()
}

function drawSettingsSearch(host: HTMLElement): void {
  const terms = settingsSearchTerms(settingsQuery)
  const fragment = document.createDocumentFragment()
  const labels = new Map(settingsTabs.map(item => [item.id as string, item.label]))
  const savedSearch = search
  for (const id of SETTINGS_SEARCH_TABS) {
    if (id === 'advanced' && !showAdvanced()) continue
    const block = document.createElement('section')
    block.className = 'settings-group'
    if (id === 'advanced') {
      search = ''
      drawAdvancedTab(block)
      search = savedSearch
      block.querySelector('.adv-search-row')?.remove()
    } else {
      block.innerHTML = settingsTabHtml(id) ?? ''
    }
    const section = labels.get(id) ?? id
    for (const row of block.querySelectorAll<HTMLElement>('.setting-row')) {
      const key = row.dataset.rowKey ?? ''
      const keep = (!changedOnly || row.classList.contains('is-modified')) &&
        (!terms.length || terms.every(term => settingSearchText(row, key, section).includes(term)))
      if (!keep) {
        row.remove()
        continue
      }
      for (const item of row.querySelectorAll<HTMLElement>('.setting-label, .setting-desc')) {
        if (!item.childElementCount) item.innerHTML = highlightTerms(item.textContent ?? '', terms)
      }
    }
    if (!block.querySelector('.setting-row')) continue
    block.querySelector('.kb-toolbar')?.remove()
    for (const extra of block.querySelectorAll(':scope > :not(.flat-rows, .adv-section, details, .kb-groups, .settings-content)')) {
      if (!extra.querySelector('.setting-row')) extra.remove()
    }
    for (const group of block.querySelectorAll('.adv-section, details, .flat-rows, .adv-group-title')) {
      if (group.classList.contains('adv-group-title')) {
        if (!group.nextElementSibling?.querySelector('.setting-row')) group.remove()
      } else if (!group.querySelector('.setting-row')) group.remove()
    }
    for (const details of block.querySelectorAll('details')) details.open = true
    block.insertAdjacentHTML('afterbegin', `<h3 class="adv-section-title">${highlightTerms(t(section), terms)}</h3>`)
    fragment.append(block)
  }
  if (!fragment.childElementCount) {
    const empty = document.createElement('div')
    empty.className = 'empty-state'
    empty.setAttribute('role', 'status')
    empty.textContent = terms.length ? t('No settings match “{0}”.', settingsQuery.trim()) : t('All settings are at default.')
    fragment.append(empty)
  }
  host.setAttribute('aria-labelledby', 'settings-query')
  for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-settings-tab]')) btn.setAttribute('aria-selected', 'false')
  const resetBtn = el<HTMLButtonElement>('reset-tab-btn')
  if (resetBtn) resetBtn.hidden = true
  const wrapper = document.createElement('div')
  wrapper.append(fragment)
  replaceContent(host, wrapper.innerHTML)
}

/** The rows of one Settings tab (all but Advanced, which draws its own search). */
function settingsTabHtml(id: string): string | undefined {
  if (id === 'graphics') {
    return `
      ${renderFitBar(currentFit())}
      <div class="flat-rows">${graphicsTabFields.map(renderFieldByKey).join('')}</div>
      <div class="adv-section">
        <h3 class="adv-section-title">${esc(t('Post-Processing & Screen Effects'))}</h3>
        <div class="flat-rows">${postfxFields.map(renderFieldByKey).join('')}</div>
      </div>
      <div class="adv-section">
        <h3 class="adv-section-title">${esc(t('World & Performance'))}</h3>
        <div class="flat-rows">${worldFields.map(renderFieldByKey).join('')}</div>
      </div>`
  }

  if (id === 'upscaling') {
    return `
      ${renderUpscalingCallout()}
      ${renderDlssRuntimeCallouts()}
      ${renderFitBar(currentFit())}
      <div class="flat-rows">${upscalingTabFields.map(renderFieldByKey).join('')}</div>`
  }

  if (id === 'keybinds') {
    if (!bindingsState && !bindingsLoading && !bindingsError) {
      void refreshBindings()
    }
    return renderKeybindsTab()
  }

  if (id === 'game') {
    return `
      ${renderShortcutsSection()}
      ${renderAppearanceSection()}
      <div class="flat-rows">
        <div class="setting-row">
          <div class="setting-info">
            <label class="setting-label" for="advanced-show">${tx('Show advanced settings')}</label>
            <p class="setting-desc">${tx('Adds the Advanced tab with engine settings. Leave it off unless you know what they do.')}</p>
          </div>
          <div class="setting-control-cell">${renderSwitch('advanced', 'show', 'Show advanced settings', showAdvanced())}</div>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <span class="setting-label">${tx('Krypt version')}</span>
            <p class="setting-desc"><bdi dir="ltr">v${esc(boot.appVersion)}</bdi></p>
          </div>
          <div class="setting-control-cell">
            <button type="button" class="btn sm" data-action="previous-versions">
              ${icons.revert}<span>${tx('Previous versions')}</span>
            </button>
          </div>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <label class="setting-label" for="advanced-remember-window">${tx('Remember window size and maximized state')}</label>
            <p class="setting-desc">${tx('Krypt opens where you left it, at the same size.')}</p>
          </div>
          <div class="setting-control-cell">${renderSwitch('advanced', 'remember-window', 'Remember window size and maximized state', config.rememberWindowState !== false)}</div>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <span class="setting-label">${tx('Desktop shortcut')}</span>
            <p class="setting-desc">${tx('One click starts the game with these settings, without opening the launcher.')}</p>
          </div>
          <div class="setting-control-cell shortcut-actions">
            <button type="button" class="btn sm" data-action="shortcut-create">${icons.copy}<span>${tx('Create shortcut')}</span></button>
            <button type="button" class="btn sm" data-action="shortcut-remove">${icons.revert}<span>${tx('Remove shortcut')}</span></button>
          </div>
        </div>
        ${gameTabLaunchFields.map(renderFieldByKey).join('')}
      </div>
      <div class="adv-section">
        <h3 class="adv-section-title">${esc(t('Paths & Driver Profile'))}</h3>
        <div class="flat-rows">
          ${gameTabPathKeys.map(renderPathSettingRow).join('')}
          <div class="setting-row">
            <div class="setting-info">
              <span class="setting-label">${tx('Coming from LarpCity?')}</span>
              <p class="setting-desc">${tx('Bring your story saves over. Your current Krypt saves are backed up first, never deleted.')}</p>
            </div>
            <div class="setting-control-cell">
              <button type="button" class="btn sm" data-action="show-saves">
                ${icons.folder}<span>${tx('Import saves')}</span>
              </button>
            </div>
          </div>
          ${isNvidiaGpu() ? `<div class="setting-row">
            <div class="setting-info">
              <div class="setting-label-row">
                <span class="setting-label">${tx('NVIDIA Driver Shader Profile')}</span>
              </div>
              <p class="setting-desc">${tx('Changes NVIDIA driver settings. May ask for administrator approval.')}</p>
            </div>
            <div class="setting-control-cell">
              <button type="button" class="btn sm" data-process="profile">${icons.spark}<span>${tx('Apply NV Profile')}</span></button>
            </div>
          </div>` : ''}
        </div>
      </div>`
  }

  return undefined
}

function drawSettingsTabContent(): void {
  const host = el('settings-content')
  if (!host) return

  // Update underline tabs active state
  for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-settings-tab]')) {
    const active = btn.dataset.settingsTab === settingsTab
    btn.setAttribute('aria-selected', String(active))
    btn.tabIndex = active ? 0 : -1
    if (active) host.setAttribute('aria-labelledby', btn.id)
  }

  // Update Reset Tab button label/visibility
  const resetBtn = el<HTMLButtonElement>('reset-tab-btn')
  if (resetBtn) {
    resetBtn.hidden = settingsTab === 'game'
  }

  if (settingsQuery.trim() || changedOnly) {
    drawSettingsSearch(host)
    return
  }
  const html = settingsTabHtml(settingsTab)
  if (html !== undefined) {
    replaceContent(host, html)
    if (settingsTab === 'game') updateChrome()
    return
  }
  drawAdvancedTab(host)
}

function drawAdvancedTab(host: HTMLElement): void {
  // Advanced tab: search bar + Engine Tuning + Overrides + Untested 65 engine fields
  const words = search.toLowerCase().trim().split(/\s+/).filter(Boolean)
  const matches = (...parts: string[]): boolean => {
    if (!words.length) return true
    const hay = parts.map(part => `${part} ${t(part)}`).join(' ').toLowerCase()
    return words.every(w => hay.includes(w))
  }

  const filterKeys = (keys: string[], groupLabel: string, searchAliases: string): string =>
    keys
      .map(key => {
        const def = definitions.get(key)
        if (def && matches(groupLabel, searchAliases, key, def.label, def.description, friendlyDescriptions[key] ?? '', ...(segmentedTitleControls[key] ?? []).map(item => item.label), ...def.choices, ...def.choices.map(formatChoiceLabel))) {
          return renderTitleSettingRow(def)
        }
        const lf = launchFields.find(f => f.key === key)
        const choices = lf?.choices?.map(c => c[1]) ?? []
        if (lf && matches(groupLabel, searchAliases, key, lf.label, lf.description, ...choices)) {
          return renderLaunchFieldRow(lf)
        }
        return ''
      })
      .join('')

  const engineHtml = filterKeys(advancedEngineFields, 'Engine & Performance Tuning', 'engine performance tuning')
  const overridesHtml =
    filterKeys(advancedOverrideFields, 'Overrides & Entitlements', 'overrides entitlements mfg unlocker') +
    (matches('shader replacements folder override', 'shaderReplace', t('Shader Replacements Folder')) ? renderPathSettingRow('shaderReplace') : '')

  const advancedDefs = [...definitions.values()].filter(def => def.advanced)
  let untestedCount = 0
  const untestedGroupsHtml = advancedGroups
    .map(group => {
      const defs = advancedDefs.filter(
        def =>
          advancedGroup(def) === group &&
          matches('Untested Title Graphics', 'untested engine graphics', group, def.key, def.label, def.description, ...def.choices, ...def.choices.map(formatChoiceLabel)),
      )
      if (!defs.length) return ''
      untestedCount += defs.length
      return `<div class="adv-group-title">${tx(group)} · ${defs.length}</div>
        <div class="flat-rows inset">${defs.map(renderTitleSettingRow).join('')}</div>`
    })
    .join('')

  let sections = ''
  if (engineHtml) {
    sections += `
      <div class="adv-section">
        <h3 class="adv-section-title">${tx('DLSS and performance')}</h3>
        <div class="flat-rows">${engineHtml}</div>
      </div>`
  }
  if (overridesHtml) {
    sections += `
      <div class="adv-section">
        <h3 class="adv-section-title">${tx('Overrides & Entitlements')}</h3>
        <div class="flat-rows">${overridesHtml}</div>
      </div>`
  }
  if (untestedGroupsHtml) {
    const isOpen = words.length > 0 || untestedOpen
    sections += `
      <details class="card adv-disclosure" id="advanced-disclosure"${isOpen ? ' open' : ''}>
        <summary>
          <span class="card-head-left">
            <span class="card-title">${tx('Experimental graphics')}</span>
            <span class="card-subtitle">${tx('{0} raw engine settings · host effect untested', untestedCount)}</span>
          </span>
          <span class="chevron">${icons.chevron}</span>
        </summary>
        ${untestedGroupsHtml}
      </details>`
  }

  // Filtering must not replace the active input (including during IME composition).
  const results = sections || `<div class="empty-state">${tx('No advanced settings match “{0}”.', search.trim())}</div>`
  const existing = host.querySelector<HTMLElement>('#advanced-results')
  if (existing) {
    replaceContent(existing, results)
    const clear = el('search-clear')
    if (clear) clear.hidden = !search
    return
  }
  host.innerHTML = `
    <div class="adv-search-row">
      <div class="search-wrap">
        <span class="search-icon">${icons.search}</span>
        <input type="text" class="input" id="setting-search" value="${esc(search)}"
          placeholder="${tx('Filter advanced & engine settings…')}" autocomplete="off" spellcheck="false" aria-label="${tx('Filter advanced settings')}">
        <button type="button" class="search-clear" id="search-clear" data-action="clear-search" aria-label="${tx('Clear search')}"${search ? '' : ' hidden'}>${icons.close}</button>
      </div>
      <button type="button" class="btn sm ghost" data-action="reload-settings" title="${tx('Reload settings.ini from disk')}">
        ${icons.refresh}<span>${tx('Reload INI')}</span>
      </button>
    </div>
    <div id="advanced-results" class="settings-content">${results}</div>`
}

/** The engine's advanced tab is for experienced players: hidden until asked for. */
const ADVANCED_KEY = 'krypt.showAdvanced'
function showAdvanced(): boolean {
  try {
    return localStorage.getItem(ADVANCED_KEY) === '1' || settingsTab === 'advanced'
  } catch {
    return settingsTab === 'advanced'
  }
}

function renderSettings(): string {
  return `
    <div class="settings-shell">
      <div class="adv-search-row settings-search-row">
        <div class="search-wrap">
          <span class="search-icon">${icons.search}</span>
          <input type="text" class="input" id="settings-query" value="${esc(settingsQuery)}"
            placeholder="${tx('Search settings…')}" autocomplete="off" spellcheck="false"
            aria-label="${tx('Search settings')}" aria-keyshortcuts="Control+K">
          <button type="button" class="search-clear" id="settings-query-clear" data-action="clear-settings-query" aria-label="${tx('Clear search')}"${settingsQuery ? '' : ' hidden'}>${icons.close}</button>
        </div>
        <button type="button" class="btn sm ghost" id="changed-filter" data-action="changed-filter" aria-pressed="${changedOnly}">
          ${tx('Changed only')}
        </button>
      </div>
      <div class="tabs-row">
        <div class="underline-tabs" role="tablist" aria-label="${tx('Settings categories')}">
          ${settingsTabs
            .filter(item => item.id !== 'advanced' || showAdvanced())
            .map(
              item => `<button type="button" class="underline-tab" role="tab" id="category-${item.id}" aria-controls="settings-content" data-settings-tab="${item.id}" aria-selected="${settingsTab === item.id}">${esc(t(item.label))}</button>`,
            )
            .join('')}
        </div>
        <div class="settings-header-right">
          <span class="sync-pill" id="settings-sync-pill" role="status"><span class="dot ok"></span><span>${esc(t('Auto-saved'))}</span></span>
          <button type="button" class="link-btn quiet" id="reset-tab-btn" data-action="reset-tab">
            ${icons.revert}<span>${esc(t('Reset tab'))}</span>
          </button>
        </div>
      </div>
      <div class="settings-content" id="settings-content" role="tabpanel"></div>
    </div>`
}

function syncSliderInPlace(key: string): void {
  const current = settingValue(key)
  const slider = document.querySelector<HTMLInputElement>(`input[data-slider="${CSS.escape(key)}"]`)
  if (!slider) return
  const sl = formatSliderReadout(key, current)
  slider.value = String(sl.index)
  slider.setAttribute('aria-valuetext', sl.text)
  slider.style.setProperty('--fill', `${sl.pct}%`)
  slider.classList.toggle('is-default', sl.isDefault)
  const readout = el('slider-readout-' + key)
  if (readout) {
    readout.textContent = sl.text
    readout.classList.toggle('is-default', sl.isDefault)
  }
  const row = slider.closest<HTMLElement>('.setting-row')
  if (row) row.classList.toggle('is-modified', isTitleModified(key))
}

function refreshSettingsViewPreservingFocus(): void {
  if (tab === 'Play') {
    updateQuickGraphics()
    return
  }
  if (tab === 'Graphics') {
    drawGraphicsPage()
    return
  }
  if (tab !== 'Settings') return
  drawSettingsTabContent()
}

/* ============================================================================
 * RUNTIMES VIEW
 * ============================================================================ */

function runtimeFolderFor(pkg: Package): string {
  const root = larpRootDir()
  if (!root) return ''
  return pkg.folder ? `${root}\\${pkg.folder}` : root
}

function renderRuntimeBadgeHtml(status: string): string {
  if (status === 'Verified') return `${icons.shieldCheck}<span>${tx('SHA-256 Verified')}</span>`
  if (status === 'Downloading') return `<span class="dot live"></span><span>${tx('Downloading')}</span>`
  if (status === 'Installed') return `<span class="dot warn"></span><span>${tx('Hash Mismatch')}</span>`
  return `<span class="dot hollow"></span><span>${tx('Missing')}</span>`
}

function renderRuntimes(): string {
  const root = larpRootDir()
  const { recommended, optional, pending, verified: verifiedCount } = selectedRuntimes()
  const canInstallAll = pending.length > 0 && !!root && runtimesChecked && !runtimeLoading

  const listHtml = packages.length
    ? [...recommended, ...optional]
        .map((pkg, index) => {
          const isDownloading = runtimeBusy && runtimeProgress?.id === pkg.id
          const status = isDownloading ? 'Downloading' : pkg.status
          const installLabel = pkg.status === 'Installed' ? t('Repair') : t('Install')
          const highlight = runtimeHighlights[pkg.id]
          const folderDisp = pkg.folder ? `${pkg.folder}\\` : '.\\'
          const dotCls =
            status === 'Verified'
              ? 'ok'
              : status === 'Downloading'
                ? 'live'
                : status === 'Installed'
                  ? 'warn'
                  : 'hollow'
          const missingNote = pkg.missing.length ? t('Missing: {0}', pkg.missing.join(', ')) : ''
          const mismatchNote = pkg.mismatched.length ? t('SHA-256 differs: {0}', pkg.mismatched.join(', ')) : ''

          return `
            ${index === recommended.length ? `<h3 class="adv-section-title">${tx('Other downloads')}</h3>` : ''}
            <article class="runtime-row">
              <div class="runtime-info">
                <div class="runtime-title-line">
                  <span class="dot ${dotCls}" id="rt-dot-${esc(pkg.id)}"></span>
                  <h2 class="runtime-title" id="package-${esc(pkg.id)}">${tx(pkg.title)}</h2>
                  ${highlight ? `<span class="runtime-tag">${tx(highlight)}</span>` : ''}
                  <span class="runtime-folder-tag">${esc(folderDisp)}</span>
                </div>
                <p class="runtime-detail">${tx(pkg.detail)}${pkg.status !== 'Verified' && pkg.size ? ` · ${esc(downloadSize(pkg.size))}` : ''}</p>
                ${missingNote ? `<p class="runtime-files-note">${esc(missingNote)}</p>` : ''}
                ${mismatchNote ? `<p class="runtime-files-note">${esc(mismatchNote)}</p>` : ''}
              </div>
              <div class="runtime-actions" role="group" aria-labelledby="package-${esc(pkg.id)}">
                <span class="verify-badge" id="badge-${esc(pkg.id)}" data-status="${esc(status)}">${renderRuntimeBadgeHtml(status)}</span>
                ${
                  pkg.status !== 'Verified'
                    ? `<button type="button" class="btn sm primary" data-runtime="${esc(pkg.id)}" data-unavailable="${!config.paths.larpExe}">${icons.download}<span>${installLabel}</span></button>`
                    : ''
                }
                <button type="button" class="btn sm" data-runtime="import" data-package="${esc(pkg.id)}" data-unavailable="${!config.paths.larpExe}" title="${tx('Import local verified files')}">
                  ${icons.upload}<span>${tx('Import')}</span>
                </button>
                <button type="button" class="btn sm ghost" id="folder-${esc(pkg.id)}" data-open-runtime-folder="${esc(pkg.id)}" ${!root ? 'disabled' : ''} title="${tx('Open {0}', runtimeFolderFor(pkg) || t('runtime folder'))}">
                  ${icons.folder}<span>${tx('Folder')}</span>
                </button>
              </div>
              <div class="runtime-progress-slot" id="progress-${esc(pkg.id)}" hidden>
                <div class="runtime-progress-meta">
                  <span id="progress-label-${esc(pkg.id)}"></span>
                  <span id="progress-pct-${esc(pkg.id)}"></span>
                </div>
                <div class="progress-track indeterminate" id="progress-track-${esc(pkg.id)}">
                  <div class="progress-fill" id="progress-fill-${esc(pkg.id)}"></div>
                </div>
              </div>
            </article>`
        })
        .join('')
    : `<div class="empty-state">${runtimeLoading ? t('Verifying local runtime SHA-256 digests…') : t('Configure krypt.exe first to inspect runtimes.')}</div>`

  return `
    <div class="runtimes-stack">
      <section class="runtimes-header-bar">
        <div class="runtimes-summary">
          <div class="runtimes-summary-top">
            <span class="card-title">${tx('Recommended for your GPU')}</span>
            <span class="readiness-pill">
              <span class="dot ${verifiedCount === recommended.length && recommended.length > 0 ? 'ok' : 'warn'}"></span>
              <span>${tx('{0}/{1} Verified', verifiedCount, recommended.length)}</span>
            </span>
          </div>
          <div class="runtimes-dir">
            <span class="runtimes-dir-text" title="${esc(root || t('Not configured'))}">${esc(root || t('Configure krypt.exe to set runtime directory'))}</span>
            ${root ? `<button type="button" class="btn sm icon-only ghost" data-action="copy-runtime-dir" title="${tx('Copy runtime folder path')}" aria-label="${tx('Copy runtime folder path')}">${icons.copy}</button>` : ''}
          </div>
        </div>
        <div class="runtimes-top-actions">
          <button type="button" class="btn sm" data-action="refresh-runtimes"${runtimeLoading ? ' disabled' : ''}>
            ${icons.refresh}<span>${tx('Recheck')}</span>
          </button>
          <button type="button" class="btn sm" data-open-runtime-folder="" ${!root ? 'disabled' : ''}>
            ${icons.folder}<span>${tx('Open Folder')}</span>
          </button>
          <button type="button" class="btn primary" data-runtime="all" data-unavailable="${!canInstallAll}">
            ${icons.download}<span>${pending.length ? tx('Install recommended') : recommended.length && runtimesChecked ? tx('All recommended runtimes are verified.') : tx('Checking runtimes…')}</span>
          </button>
        </div>
      </section>

      <section class="card" id="runtime-list" aria-label="${tx('Runtime packages')}">
        ${listHtml}
      </section>
    </div>`
}

/**
 * While a download runs, every install button for it, on any page, says so
 * with its progress; the page is drawn again when it ends.
 */
function drawInstallButtons(): void {
  if (!runtimeBusy || !runtimeProgress) return
  const { id, bytes, total } = runtimeProgress
  const pct = total ? Math.min(100, Math.round((Math.min(bytes, total) / total) * 100)) : null
  const label = pct != null ? t('Installing… {0}%', pct) : t('Installing…')
  const selector = `[data-runtime="${CSS.escape(id)}"], [data-runtime="all"], [data-action="install-dlss-fg"]`
  for (const btn of document.querySelectorAll<HTMLButtonElement>(selector)) {
    btn.disabled = true
    btn.classList.add('is-installing')
    btn.innerHTML = `<span class="btn-spinner" aria-hidden="true"></span><span>${esc(label)}</span>`
  }
}

function drawRuntimeProgress(): void {
  drawInstallButtons()
  for (const pkg of packages) {
    const slot = el('progress-' + pkg.id)
    const badge = el('badge-' + pkg.id)
    const dot = el('rt-dot-' + pkg.id)
    if (!slot || !badge) continue

    const update = runtimeProgress
    if (runtimeBusy && update?.id === pkg.id) {
      slot.hidden = false
      badge.dataset.status = 'Downloading'
      badge.innerHTML = renderRuntimeBadgeHtml('Downloading')
      if (dot) dot.className = 'dot live'

      const labelEl = el('progress-label-' + pkg.id)
      const pctEl = el('progress-pct-' + pkg.id)
      const track = el('progress-track-' + pkg.id)
      const fill = el('progress-fill-' + pkg.id)

      const sizeText = update.total
        ? `${formatBytes(update.bytes)} / ${formatBytes(update.total)}`
        : update.bytes > 0
          ? formatBytes(update.bytes)
          : ''
      const message = backendText(update.message)
      if (labelEl) labelEl.textContent = sizeText ? `${message} · ${sizeText}` : message

      const hasTotal = update.total != null && update.total > 0
      const pct = hasTotal ? Math.min(100, Math.round((Math.min(update.bytes, update.total!) / update.total!) * 100)) : null
      if (pctEl) pctEl.textContent = pct != null ? `${pct}%` : '…'
      if (track && fill) {
        track.classList.toggle('indeterminate', !hasTotal)
        fill.style.width = pct != null ? `${pct}%` : '34%'
      }
    } else {
      slot.hidden = true
      badge.dataset.status = pkg.status
      badge.innerHTML = renderRuntimeBadgeHtml(pkg.status)
      if (dot) {
        dot.className = 'dot ' + (pkg.status === 'Verified' ? 'ok' : pkg.status === 'Installed' ? 'warn' : 'hollow')
      }
    }
  }
}

/* ============================================================================
 * CONSOLE VIEW
 * ============================================================================ */

function logMatches(line: StoredLogLine): boolean {
  if (logFilter !== 'all' && line.category !== logFilter) return false
  const query = logSearch.trim().toLowerCase()
  return !query || line.text.toLowerCase().includes(query)
}

function filteredLogs(): StoredLogLine[] {
  return logLines.filter(logMatches)
}

function logFilterCounts(): { all: number; game: number; shaders: number } {
  let game = 0
  let shaders = 0
  for (const line of logLines) {
    if (line.category === 'shaders') shaders++
    else game++
  }
  return { all: logLines.length, game, shaders }
}

function formatPlainLog(line: StoredLogLine): string {
  return `[${line.timestamp}] [${line.source}] ${line.text}\n`
}

function createLogRowElement(line: StoredLogLine): HTMLDivElement {
  const row = document.createElement('div')
  row.className = 'log-row'
  row.dataset.source = line.source

  const time = document.createElement('span')
  time.className = 'log-time'
  time.textContent = line.timestamp

  const src = document.createElement('span')
  src.className = 'log-src'
  src.textContent = line.source === 'stdout' ? 'OUT' : line.source === 'stderr' ? 'ERR' : 'SYS'

  const msg = document.createElement('span')
  msg.className = 'log-msg'
  msg.textContent = line.text

  row.append(time, src, msg)
  return row
}

function updateConsoleFilterCounts(): void {
  const counts = logFilterCounts()
  const cAll = el('log-count-all')
  const cGame = el('log-count-game')
  const cShaders = el('log-count-shaders')
  if (cAll) cAll.textContent = String(counts.all)
  if (cGame) cGame.textContent = String(counts.game)
  if (cShaders) cShaders.textContent = String(counts.shaders)
  if (tab === 'Console') {
    const meta = el('topbar-meta')
    if (meta) meta.textContent = getTopbarSubtitle()
  }
}

function renderConsole(): string {
  const counts = logFilterCounts()
  return `
    <div class="console-shell">
      <div class="console-toolbar">
        ${renderChoices('log-filter', 'console', 'Console output filter', logFilter, [
          { value: 'all', label: 'All', count: counts.all },
          { value: 'game', label: 'Game', count: counts.game },
          { value: 'shaders', label: 'Shaders', count: counts.shaders },
        ])}
        <div class="search-wrap console-search">
          <span class="search-icon">${icons.search}</span>
          <input type="text" class="input" id="log-search" value="${esc(logSearch)}"
            placeholder="${tx('Filter lines…')}" autocomplete="off" spellcheck="false" aria-label="${tx('Filter log lines')}">
        </div>
        <div class="console-actions">
          <label class="console-autoscroll">
            ${tx('Auto-scroll')}
            ${renderSwitch('autoscroll', 'console', 'Auto-scroll', autoScroll)}
          </label>
          <button type="button" class="btn sm" id="copy-logs-btn" data-action="copy-logs">${icons.copy}<span>${tx('Copy')}</span></button>
          <button type="button" class="btn sm" data-action="copy-diagnostics">${icons.copy}<span>${tx('Copy diagnostics')}</span></button>
          <button type="button" class="btn sm" data-action="clear-logs">${tx('Clear')}</button>
          <button type="button" class="btn sm" data-action="open-logs">${icons.folder}<span>${tx('Open Logs Folder')}</span></button>
        </div>
      </div>
      <div class="console-surface">
        <div class="console-output" id="log-console" role="log" aria-label="${tx('Process output')}" tabindex="0"></div>
        <button type="button" class="btn sm primary jump-latest" id="jump-latest" data-action="jump-latest" hidden>${tx('Jump to latest')}</button>
      </div>
    </div>`
}

function appendConsoleLines(lines: StoredLogLine[], reset = false): void {
  const output = el('log-console')
  if (!output) return

  const matching = lines.filter(logMatches)

  if (reset) {
    output.replaceChildren()
    if (!matching.length) {
      const empty = logLines.length && logSearch.trim() ? tx('No lines match.') : tx('No logs yet. Start the game or prepare shaders.')
      output.innerHTML = `<div class="console-empty">${empty}</div>`
      return
    }
  } else {
    if (!matching.length) return
    const empty = output.querySelector('.console-empty')
    if (empty) empty.remove()
  }

  const fragment = document.createDocumentFragment()
  for (const line of matching) fragment.append(createLogRowElement(line))
  output.append(fragment)

  while (output.childElementCount > MAX_LOG_LINES) {
    output.firstElementChild?.remove()
  }

  if (autoScroll) {
    output.scrollTop = output.scrollHeight
    const jump = el('jump-latest')
    if (jump) jump.hidden = true
  }
}

/* ============================================================================
 * PALETTE STUDIO (Slide-over Drawer)
 * ============================================================================ */

function setPaletteOpen(next: boolean): void {
  paletteOpen = next
  const frame = el('app-frame')
  if (frame) frame.inert = next
  const drawer = el('palette-drawer')
  const backdrop = el('drawer-backdrop')
  const trigger = el('palette-trigger')
  if (drawer) {
    drawer.classList.toggle('open', next)
    drawer.setAttribute('aria-hidden', String(!next))
  }
  if (backdrop) backdrop.classList.toggle('open', next)
  if (trigger) trigger.setAttribute('aria-expanded', String(next))

  if (next) {
    drawPaletteDrawer()
    drawer?.querySelector<HTMLElement>('button, input')?.focus()
  } else {
    trigger?.focus()
  }
}

function drawPaletteDrawer(): void {
  const body = el('palette-drawer-body')
  const resetBtn = el<HTMLButtonElement>('palette-reset-btn')
  if (!body) return

  const activePreset = detectActivePreset(config.theme)
  const custom = hasCustomTokenOverrides(config.theme)
  const resolved = resolveEffectiveTokens(config.theme)

  const presetsHtml = PALETTE_PRESETS.map(preset => {
    const isPressed = preset.id === activePreset && !custom
    return `
      <button type="button" class="preset-card" id="preset-${preset.id}" data-preset="${preset.id}" aria-pressed="${isPressed}">
        <span class="preset-card-left">
          <span class="preset-chip" aria-hidden="true">
            <span style="background:${preset.tokens.bg}"></span>
            <span style="background:${preset.tokens.surface}"></span>
            <span style="background:${preset.tokens.accent}"></span>
          </span>
          <span>
            <span class="preset-name">${tx(preset.name)}</span><br>
            <span class="preset-tagline">${tx(preset.tagline)}</span>
          </span>
        </span>
        <span class="preset-check">${icons.check}</span>
      </button>`
  }).join('')

  const coreHtml = CORE_TOKEN_KEYS.map(key => {
    const meta = THEME_TOKENS.find(t => t.key === key)!
    const val = resolved[key]
    return `
      <div class="swatch-field">
        <span class="swatch-field-label">${tx(meta.label)}</span>
        <div class="swatch-input-row">
          <input type="color" class="swatch-picker" data-swatch-picker="${key}" value="${val}" aria-label="${tx('{0} color picker', t(meta.label))}">
          <input type="text" class="swatch-hex" data-swatch-hex="${key}" value="${val}" maxlength="7" spellcheck="false" aria-label="${tx('{0} hex', t(meta.label))}">
        </div>
      </div>`
  }).join('')

  const allTokensHtml = THEME_TOKENS.map(meta => {
    const val = resolved[meta.key]
    return `
      <div class="token-row">
        <span class="token-row-label" title="--${meta.key}">${tx(meta.label)}</span>
        <input type="color" class="swatch-picker" data-swatch-picker="${meta.key}" value="${val}" aria-label="${tx('{0} picker', t(meta.label))}">
        <input type="text" class="swatch-hex" data-swatch-hex="${meta.key}" value="${val}" maxlength="7" spellcheck="false" aria-label="${tx('{0} hex', t(meta.label))}">
      </div>`
  }).join('')

  replaceContent(body, `
    <div>
      <div class="drawer-section-label">${tx('Color Presets')}</div>
      <div class="preset-list">${presetsHtml}</div>
    </div>
    <div>
      <div class="drawer-section-label">${tx('Quick Swatches')}</div>
      <div class="swatch-grid">${coreHtml}</div>
    </div>
    <details class="tokens-disclosure" id="palette-tokens-disclosure"${tokensOpen ? ' open' : ''}>
      <summary>
        <span>${tx('All 14 CSS Tokens')}</span>
        <span class="chevron">${icons.chevron}</span>
      </summary>
      <div class="token-list">${allTokensHtml}</div>
    </details>`)

  if (resetBtn) {
    resetBtn.textContent = custom ? t('Reset Overrides') : t('Reset Default')
    resetBtn.disabled = !custom && activePreset === 'ember'
  }
}

function applyTokenColorChange(tokenKey: string, hexValue: string, fromCoreAccent = false): void {
  const normalized = normalizeHex(hexValue)
  if (!isValidHex(normalized)) return

  if (detectActivePreset(config.theme) === 'ink') {
    const inkTokens = getPreset('ink').tokens
    config.theme.colors = { ...inkTokens, ...config.theme.colors }
  }

  config.theme.colors[tokenKey] = normalized

  if (fromCoreAccent && tokenKey === 'accent') {
    const autoInk = contrastInkForHex(normalized)
    config.theme.colors['accent-fg'] = autoInk
    for (const input of document.querySelectorAll<HTMLInputElement>(
      `[data-swatch-picker="accent-fg"], [data-swatch-hex="accent-fg"]`,
    )) {
      input.value = autoInk
      input.removeAttribute('aria-invalid')
    }
  }

  for (const input of document.querySelectorAll<HTMLInputElement>(
    `[data-swatch-picker="${CSS.escape(tokenKey)}"], [data-swatch-hex="${CSS.escape(tokenKey)}"]`,
  )) {
    if (document.activeElement !== input) input.value = normalized
    input.removeAttribute('aria-invalid')
  }

  applyThemeToDocument(config.theme)
  updatePaletteTrigger()

  const activePreset = detectActivePreset(config.theme)
  const custom = hasCustomTokenOverrides(config.theme)
  for (const btn of document.querySelectorAll<HTMLButtonElement>('.preset-card[data-preset]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.preset === activePreset && !custom))
  }
  const resetBtn = el<HTMLButtonElement>('palette-reset-btn')
  if (resetBtn) {
    resetBtn.textContent = custom ? t('Reset Overrides') : t('Reset Default')
    resetBtn.disabled = !custom && activePreset === 'ember'
  }

  scheduleColorSave()
}

/* ============================================================================
 * Main View Renderer
 * ============================================================================ */

function renderPane(): void {
  const canvas = el('canvas')
  const pane = el('pane')
  if (!canvas || !pane) return

  canvas.classList.toggle('is-console', tab === 'Console')
  document.documentElement.dataset.tab = tab
  pane.setAttribute('aria-labelledby', 'tab-' + navOf(tab).tabs[0])

  switch (tab) {
    case 'Play':
      replaceContent(pane, renderPlay())
      break
    case 'Setup':
      replaceContent(pane, renderSetup())
      if (document.activeElement?.id === 'saves-heading') document.activeElement.scrollIntoView({ block: 'start' })
      break
    case 'Saves':
      replaceContent(pane, renderSavesPane(savesContext()))
      break
    case 'Settings':
      pane.innerHTML = renderSettings()
      drawSettingsTabContent()
      break
    case 'Mods':
      replaceContent(pane, renderMods(mods, config.paths.modsDir, config.launch.disableNativeMods, modsLocked(), renderPandaMart(panda, modsLocked())))
      break
    case 'Runtimes':
      replaceContent(pane, renderRuntimes())
      drawRuntimeProgress()
      break
    case 'Trophies':
      replaceContent(pane, renderTrophiesPane())
      break
    case 'Stats':
      replaceContent(pane, renderStatsPane())
      break
    case 'Cheats':
      replaceContent(pane, renderCheatsPane())
      break
    case 'Graphics':
      replaceContent(pane, renderGraphicsPage())
      break
    case 'Reshade':
      replaceContent(pane, renderReshadePane(config.paths.larpExe))
      break
    case 'Dlss':
      replaceContent(pane, renderDlssPane(hardware, config.paths.larpExe))
      break
    case 'Console':
      pane.innerHTML = renderConsole()
      appendConsoleLines(logLines, true)
      wireConsoleScroll()
      break
  }
  const sub = subNav()
  if (sub) pane.insertAdjacentHTML('afterbegin', sub)

  updateChrome()
}

function setAutoScroll(enabled: boolean): void {
  autoScroll = enabled
  const toggle = el<HTMLInputElement>('autoscroll-console')
  if (toggle) toggle.checked = enabled
  if (enabled) {
    const output = el('log-console')
    if (output) output.scrollTop = output.scrollHeight
    const jump = el('jump-latest')
    if (jump) jump.hidden = true
  }
}

function wireConsoleScroll(): void {
  const output = el('log-console')
  if (!output) return
  output.addEventListener('scroll', () => {
    const atBottom = output.scrollHeight - output.scrollTop - output.clientHeight < 36
    const jump = el('jump-latest')
    if (!atBottom && autoScroll) {
      setAutoScroll(false)
      if (jump) jump.hidden = false
    } else if (atBottom && !autoScroll) {
      if (jump) jump.hidden = true
    }
  })
}

/* ============================================================================
 * Backend Data Sync & IPC Actions
 * ============================================================================ */

async function refreshReady(): Promise<void> {
  const allKeys: (keyof Paths)[] = ['gameDir', 'larpExe', 'dataDir', 'cacheDir', 'bindings', 'shaderReplace']
  const snapshot = allKeys.map(k => config.paths[k])

  const results = await Promise.allSettled(
    allKeys.map((key, i) => invoke<void>('check_path', { key, path: snapshot[i] })),
  )

  if (allKeys.some((k, i) => config.paths[k] !== snapshot[i])) return

  const wasReady = ready
  allKeys.forEach((key, i) => {
    const field = pathFields.find(f => f.key === key)!
    const raw = snapshot[i]
    const res = results[i]
    if (res.status === 'fulfilled') {
      if (field.optional && !raw) {
        pathStates[key] = { state: 'optional', detail: key === 'shaderReplace' ? 'Auto' : 'Optional' }
      } else {
        pathStates[key] = { state: 'ok', detail: field.optional ? 'Active' : 'Ready' }
      }
    } else {
      const reason = String(res.reason ?? 'Invalid path')
      pathStates[key] = {
        state: raw ? 'error' : 'missing',
        detail: raw ? reason : 'Not set',
      }
    }
  })

  ready = pathsReady('play', pathStates)
  if (tab === 'Play' && (wasReady !== ready || !ready)) {
    renderPane()
  } else if (tab === 'Play') {
    updateFactsBar()
    updateChrome()
  } else {
    if (tab === 'Settings' && settingsTab === 'advanced') drawSettingsTabContent()
    if (tab === 'Settings' && settingsTab === 'game') {
      // A blur can finish validation between mousedown and click. Leave the
      // controls mounted and refresh only the path indicators.
      for (const key of gameTabPathKeys) {
        const status = pathIndicator(key)
        const dot = el('path-dot-' + key)
        const label = el('path-state-' + key)
        if (dot) dot.className = status.dot
        if (label) {
          label.className = status.label
          label.textContent = status.detail
        }
        el('path-' + key)?.setAttribute('aria-invalid', String(status.invalid))
      }
    }
    updateChrome()
  }
}

async function refreshSettings(report = false): Promise<void> {
  if (savingCount > 0 || Object.keys(pendingSettingWrites).length > 0 || !config.paths.dataDir) return
  const request = ++settingsRequest
  try {
    const snapshot = await invoke<Values>('load_settings', { dataDir: config.paths.dataDir })
    if (request !== settingsRequest) return
    const changed = JSON.stringify(snapshot) !== JSON.stringify(values)
    values = snapshot
    if (changed) {
      if (tab === 'Play' || tab === 'Graphics') updateQuickGraphics()
      else if (tab === 'Settings' && settingsTab !== 'keybinds' && settingsTab !== 'game') refreshSettingsViewPreservingFocus()
    }
    if (report) setNotice(t('Reloaded settings.ini from disk.'))
  } catch (error) {
    if (report && request === settingsRequest) setNotice(error, true)
  }
}

function changePath(key: keyof Paths | 'mfgUnlocker', value: string): Promise<boolean> {
  if (updateInstalling) return Promise.resolve(false)
  if (key !== 'cacheDir') return savePath(key, value)
  // The input's change event runs on blur, before Open receives its click.
  // Keep that edit's result even if validation finishes before the click.
  const edit: CacheEdit = { value }
  cacheEdit = edit
  edit.saved = savePath(key, value, edit)
  return edit.saved
}

async function savePath(key: keyof Paths | 'mfgUnlocker', value: string, edit?: CacheEdit): Promise<boolean> {
  const revision = updateRevision
  const previous = key === 'mfgUnlocker' ? config.launch.mfgUnlocker : config.paths[key]
  const original = el<HTMLInputElement>('path-' + key)
  const syncInput = (next: string) => {
    const input = edit ? el<HTMLInputElement>('path-cacheDir') : original
    if (input) input.value = input.title = next
  }
  const pending = edit && cacheWrite
  if (edit && pending) {
    try {
      await pending.done
    } catch {
      if (edit !== cacheEdit || revision !== updateRevision) return false
      if (value === pending.value) {
        syncInput(edit.value = config.paths.cacheDir)
        return false
      }
    }
    if (edit !== cacheEdit || revision !== updateRevision) return false
  }
  if (value === (edit ? config.paths.cacheDir : previous)) {
    if (edit) {
      syncInput(value)
      await refreshReady()
      return edit === cacheEdit && revision === updateRevision && pathStates.cacheDir.state === 'ok'
    }
    return true
  }
  let saved = false
  try {
    await invoke<void>('check_path', { key, path: value })
    if (revision === updateRevision && (key === 'dataDir' || key === 'bindings' || key === 'gameDir')) {
      await flushPendingWrites()
    }
    if (edit && edit !== cacheEdit) return false
    if (revision !== updateRevision) {
      syncInput(key === 'mfgUnlocker' ? config.launch.mfgUnlocker : config.paths[key])
      return false
    }
    if (key === 'bindings' || key === 'gameDir') {
      bindingsRevision++
      bindingsState = undefined
      bindingsLoading = false
      capturingBind = null
    }
    if (key === 'mfgUnlocker') config.launch.mfgUnlocker = value
    else if (!edit) config.paths[key] = value
    if (key === 'dataDir') {
      saveSourcesRequest++
      saveSources = null
      if (tab === 'Setup') {
        renderPane()
        void refreshSaveSources()
      }
    }
    syncInput(value)
    setNotice()
    const label = key === 'mfgUnlocker' ? t('Custom MFG DLL') : pathFields.find(f => f.key === key)?.label
    if (edit) {
      const done = saveConfig(label, value)
      cacheWrite = { value, done }
      try {
        await done
      } finally {
        cacheWrite = undefined
        if (!cacheEdit) syncInput(config.paths.cacheDir)
      }
    } else await saveConfig(label)
    saved = true
    if (edit && (edit !== cacheEdit || revision !== updateRevision)) return false

    if (key === 'dataDir') {
      settingsRequest++
      values = {}
      await refreshSettings()
      if (previous) {
        setNotice(t('Data folder changed. Existing saves in "{0}" were not moved — use PC Setup → Import Saves if you want to copy them here.', previous))
      }
    }
    if (key === 'bindings' || key === 'gameDir') await refreshBindings()
    if (key === 'larpExe') {
      packages = []
      runtimesChecked = false
      runtimeRequest++
      void refreshRuntimes(tab === 'Runtimes')
    }
    if (tab === 'Settings' && !edit) drawSettingsTabContent()
    await refreshReady()
    return !edit || pathStates.cacheDir.state === 'ok'
  } catch (error) {
    if (edit && (edit !== cacheEdit || revision !== updateRevision)) return false
    if (edit && !saved) syncInput(edit.value = config.paths.cacheDir)
    else if (!edit && (key === 'mfgUnlocker' ? config.launch.mfgUnlocker : config.paths[key]) === previous) syncInput(previous)
    setNotice(error, true)
    return false
  }
}

async function pickPath(key: keyof Paths | 'mfgUnlocker'): Promise<void> {
  if (updateInstalling) return
  const revision = updateRevision
  const before = key === 'cacheDir' ? cacheEdit : undefined
  const field = pathFields.find(f => f.key === key)
  const ext = key === 'mfgUnlocker' ? 'dll' : field?.ext
  const current = key === 'mfgUnlocker' ? config.launch.mfgUnlocker : config.paths[key]
  const chosen = await open({
    title: t('Select {0}', t(field?.label ?? 'MFG-Unlocker DLL')),
    directory: !ext,
    multiple: false,
    defaultPath: current || undefined,
    filters: ext ? [{ name: t('{0} files', ext.toUpperCase()), extensions: [ext] }] : undefined,
  })
  if (key === 'cacheDir' && cacheEdit !== before) return
  if (revision === updateRevision && typeof chosen === 'string') await changePath(key, chosen)
}

async function launchProcess(kind: ProcessKind): Promise<void> {
  if (isBusyProcess() || runtimeBusy || modsBusy || updateInstalling) return
  if (!pathsReady(kind, pathStates)) return
  starting = true
  resetLiveMetrics(kind)
  updateChrome()
  setNotice()

  try {
    // Blur starts path validation before Play or Prepare gets the click.
    // That work can still be waiting to enter the config queue.
    const revision = updateRevision
    const needsCache = kind !== 'profile'
    if (needsCache && cacheEdit && !cacheEdit.saved) void changePath('cacheDir', cacheEdit.value.trim())
    const edit = needsCache ? cacheEdit : undefined
    if (edit && !await edit.saved) {
      if (cacheEdit === edit) cacheEdit = undefined
      return
    }
    await flushPendingWrites()
    if (needsCache && edit !== cacheEdit) return
    if (revision !== updateRevision || updateInstalling || !pathsReady(kind, pathStates)) return
    await invoke<void>('start_process', { config, kind, changes: {} })
  } catch (error) {
    telemetry.startedAt = null
    setNotice(error, true)
  } finally {
    starting = false
    updateChrome()
  }
}

/** Quick play shortcut: wait for the paths check, then Play; the window stays hidden unless it fails. */
let quickPlay = false
async function startQuickPlay(): Promise<void> {
  quickPlay = true
  try {
    await refreshReady()
    await launchProcess('play')
  } catch {
    // Shown below.
  }
  if (!process?.active) {
    quickPlay = false
    void invoke('show_main_window')
  }
}

async function stopProcess(): Promise<void> {
  if (stopping || !process?.active) return
  stopping = true
  updateChrome()
  try {
    await invoke<void>('stop_process')
  } catch (error) {
    stopping = false
    setNotice(error, true)
    updateChrome()
  }
}

async function refreshRuntimes(rerender = true): Promise<void> {
  const request = ++runtimeRequest
  runtimeLoading = true
  if (rerender && tab === 'Runtimes') renderPane()
  try {
    const next = await invoke<Package[]>('runtime_status', { larpExe: config.paths.larpExe })
    if (request === runtimeRequest) {
      packages = next
      runtimesChecked = true
    }
  } catch (error) {
    if (request === runtimeRequest && rerender) setNotice(error, true)
  } finally {
    if (request === runtimeRequest) {
      runtimeLoading = false
      if (tab === 'Runtimes') renderPane()
      else if (tab === 'Play') {
        updateQuickGraphics()
        updateFactsBar()
      } else if (tab === 'Settings' && (settingsTab === 'upscaling' ||
        (settingsTab === 'keybinds' && config.launch.dsInput === 'sdl'))) {
        drawSettingsTabContent()
        updateChrome()
      } else {
        updateChrome()
      }
    }
  }
}

/** Installs asked for while krypt.exe runs; done when it closes. */
let queuedInstall: string[] | null = null

function queueInstall(ids: string[]): void {
  queuedInstall = [...new Set([...(queuedInstall ?? []), ...ids])]
  const what = process?.kind === 'shaders' ? t('the shader preparation') : t('the game')
  setNotice(t('Queued: it installs by itself as soon as {0} ends.', what))
}

function runQueuedInstall(): void {
  const ids = queuedInstall
  queuedInstall = null
  if (ids?.length) void installRuntimeIds(ids, true)
}

/**
 * Downloads runtimes, only after the player agreed in the confirmation
 * (Krypt never downloads on its own). `confirmed`: already asked, for an
 * install queued while the game ran.
 */
async function installRuntimeIds(ids: string[], confirmed = false): Promise<void> {
  if (!config.paths.larpExe) {
    setNotice(t('Krypt is not set up yet: open System > PC Setup first.'), true)
    return
  }
  if (!ids.length) return
  if (!confirmed) {
    const list = ids.map(id => packages.find(pkg => pkg.id === id)).filter((pkg): pkg is Package => !!pkg)
    if (runtimeBusy || !(await confirmDownload(list))) return
  }
  if (isBusyProcess()) {
    queueInstall(ids)
    return
  }
  if (runtimeBusy) return
  runtimeBusy = true
  runtimeRequest++
  runtimeLoading = false
  setNotice()
  updateChrome()

  try {
    const larpExe = config.paths.larpExe
    for (const id of ids) {
      runtimeProgress = { id, message: t('Installing {0}…', id), bytes: 0, total: null }
      updateChrome()
      drawRuntimeProgress()
      packages = await invoke<Package[]>('install_runtimes', { larpExe, id })
    }
    runtimesChecked = true
    setNotice(t('Runtime installation complete.'))
  } catch (error) {
    setNotice(error, true)
    await refreshRuntimes(false)
  } finally {
    runtimeBusy = false
    runtimeProgress = undefined
    if (tab === 'Runtimes' || tab === 'Graphics') renderPane()
    else if (tab === 'Play') {
      updateQuickGraphics()
      updateFactsBar()
    } else if (tab === 'Settings') {
      drawSettingsTabContent()
      updateChrome()
    } else {
      updateChrome()
    }
  }
}

async function runRuntimeAction(act: string, id?: string): Promise<void> {
  if (!config.paths.larpExe) {
    setNotice(t('Krypt is not set up yet: open System > PC Setup first.'), true)
    return
  }
  if (act === 'all') {
    await installRuntimeIds(selectedRuntimes().pending.map(pkg => pkg.id))
    return
  }
  if (act !== 'import') {
    await installRuntimeIds([act])
    return
  }
  if (runtimeBusy || isBusyProcess()) {
    setNotice(t('Close the game or wait for the shader preparation to end, then import.'), true)
    return
  }
  let files: string[] = []
  if (act === 'import') {
    const selection = await open({
      title: t('Import runtime files'),
      multiple: true,
      filters: [{ name: t('Runtime files'), extensions: ['dll', 'zip', 'nupkg', 'txt'] }],
    })
    files = Array.isArray(selection) ? selection : selection ? [selection] : []
    if (!files.length || runtimeBusy || isBusyProcess()) return
  }

  runtimeBusy = true
  runtimeRequest++
  runtimeLoading = false
  runtimeProgress = {
    id: id ?? act,
    message: 'Preparing…',
    bytes: 0,
    total: null,
  }
  updateChrome()
  drawRuntimeProgress()
  setNotice()

  try {
    const larpExe = config.paths.larpExe
    packages =
      act === 'import'
        ? await invoke<Package[]>('import_runtime', { larpExe, id, files })
        : await invoke<Package[]>('install_runtimes', { larpExe, id: act })
    runtimesChecked = true
    setNotice(act === 'import' ? t('Verified and imported runtime files.') : t('Runtime installation complete.'))
  } catch (error) {
    setNotice(error, true)
    await refreshRuntimes(false)
  } finally {
    runtimeBusy = false
    runtimeProgress = undefined
    if (tab === 'Runtimes') renderPane()
    else if (tab === 'Play') {
      updateQuickGraphics()
      updateFactsBar()
    } else if (tab === 'Settings') {
      drawSettingsTabContent()
      updateChrome()
    } else {
      updateChrome()
    }
  }
}

async function openRuntimeFolderDialog(pkgId: string): Promise<void> {
  const root = larpRootDir()
  if (!root) return
  const pkg = packages.find(p => p.id === pkgId)
  const targetDir = pkg && pkg.status !== 'Missing' && pkg.folder ? `${root}\\${pkg.folder}` : root
  try {
    await open({
      title: pkg ? `${t(pkg.title)} — ${targetDir}` : t('Runtime Directory — {0}', root),
      directory: true,
      multiple: false,
      defaultPath: targetDir,
    })
  } catch {
    await open({
      title: t('Runtime Directory — {0}', root),
      directory: true,
      multiple: false,
      defaultPath: root,
    })
  }
}

/* ============================================================================
 * Settings Mutation & Presets
 * ============================================================================ */

function setLaunchOptionValue(key: keyof LaunchOptions, value: string | boolean | number | null): void {
  Object.assign(config.launch, { [key]: value })
  const field = launchFields.find(f => f.key === key)
  const label = key === 'resolution' ? t('Resolution') : t(field?.label ?? key)
  const choice = field?.choices?.find(([id]) => id === String(value))
  const valStr = choice ? launchChoiceLabel(choice[1])
    : typeof value === 'boolean' ? (value ? t('On') : t('Off'))
    : value == null ? t('Default') : formatChoiceLabel(String(value))
  void saveConfig(`${label}: ${valStr}`).catch(() => undefined)
  refreshSettingsViewPreservingFocus()
}

function handleLaunchInput(target: HTMLInputElement | HTMLSelectElement, key: keyof LaunchOptions): void {
  if (!target.reportValidity()) return
  const field = launchFields.find(f => f.key === key)
  let value: string | boolean | number | null = target.value
  if (target instanceof HTMLInputElement) {
    if (target.type === 'checkbox') value = target.checked
    else if (target.type === 'number') value = target.value === '' ? null : target.valueAsNumber
  } else if (key === 'subrenderWorkers') {
    value = Number(target.value)
  }
  if (
    typeof value === 'number' &&
    (!Number.isFinite(value) || (field?.control === 'integer' && !Number.isSafeInteger(value)))
  ) {
    setNotice(t('Enter a valid number for {0}.', t(field?.label ?? key)), true)
    return
  }
  setLaunchOptionValue(key, value)
}

function applyBestPreset(): void {
  const nvidia = isNvidiaGpu()
  if (nvidia) {
    // The unlocker is only for RTX 20/30/40; RTX 50 cards do it natively.
    const unlocker = !isRtx50()
    if (config.launch.useMfgUnlocker !== unlocker) {
      config.launch.useMfgUnlocker = unlocker
      void saveConfig(unlocker ? t('MFG-Unlocker: On') : undefined).catch(() => undefined)
    }
    pendingSettingWrites.upscaler = 'dlss'
    pendingSettingWrites.upscaler_mode = 'quality'
    pendingSettingWrites.frame_generation = '2x'
    pendingSettingWrites.frame_generator = 'dlss'
    pendingSettingWrites.reflex = 'on'
    values.upscaler = 'dlss'
    values.upscaler_mode = 'quality'
    values.frame_generation = '2x'
    values.frame_generator = 'dlss'
    values.reflex = 'on'
    void flushSettingWrites(t('DLSS Quality + DLSS FG 2× + Reflex'))
  } else {
    pendingSettingWrites.upscaler = 'fsr'
    pendingSettingWrites.upscaler_mode = 'quality'
    pendingSettingWrites.frame_generation = '2x'
    pendingSettingWrites.frame_generator = 'fsr'
    values.upscaler = 'fsr'
    values.upscaler_mode = 'quality'
    values.frame_generation = '2x'
    values.frame_generator = 'fsr'
    void flushSettingWrites(t('FSR Quality + FSR FG 2×'))
  }
  refreshSettingsViewPreservingFocus()
}

/** Puts settings back to the game default (removed from settings.ini) or the launch default. Returns true when launch options changed. */
function resetSettingKeys(keys: string[]): boolean {
  let launchChanged = false
  for (const key of keys) {
    if (key === 'resolution') {
      config.launch.resolution = boot.defaultLaunch.resolution
      launchChanged = true
      continue
    }
    const def = definitions.get(key)
    if (def && !def.launchOnly) {
      delete values[key]
      pendingSettingWrites[key] = 'default'
    } else if (key in boot.defaultLaunch) {
      Object.assign(config.launch, { [key]: boot.defaultLaunch[key as keyof LaunchOptions] })
      launchChanged = true
    }
  }
  return launchChanged
}

/** Settings › Game & folders shortcut: graphics and upscaling back to defaults, after a confirmation. */
async function resetGraphicsSettings(): Promise<void> {
  const ok = await confirmDialog(
    t('Reset graphics settings?'),
    t('Graphics, upscaling and frame generation go back to the game defaults. Your keybinds, paths and mods do not change.'),
    t('Reset'),
  )
  if (!ok) return
  const launchChanged = resetSettingKeys([...graphicsTabFields, ...postfxFields, ...worldFields, ...upscalingTabFields])
  if (tab === 'Settings') drawSettingsTabContent()
  if (launchChanged) await saveConfig(t('Graphics settings reset'))
  await flushSettingWrites(t('Graphics settings reset'))
}

async function resetActiveSettingsTab(): Promise<void> {
  if (settingsTab === 'keybinds') {
    capturingBind = null
    await persistBindings(t('Keybinds reset'), true)
    return
  }

  const resetKeys = resetSettingKeys
  let launchChanged = false
  let tabLabel = ''
  if (settingsTab === 'graphics') {
    tabLabel = 'Graphics'
    launchChanged = resetKeys([...graphicsTabFields, ...postfxFields, ...worldFields])
  } else if (settingsTab === 'upscaling') {
    tabLabel = 'Upscaling & Frame Gen'
    launchChanged = resetKeys(upscalingTabFields)
  } else if (settingsTab === 'advanced') {
    tabLabel = 'Advanced'
    const allAdv = [
      ...advancedEngineFields,
      ...advancedOverrideFields,
      ...[...definitions.values()].filter(d => d.advanced).map(d => d.key),
    ]
    launchChanged = resetKeys(allAdv)
  }

  drawSettingsTabContent()
  if (launchChanged) await saveConfig(t('{0} reset', t(tabLabel)))
  await flushSettingWrites(t('{0} reset', t(tabLabel)))
}

/* ============================================================================
 * PC Setup
 * ============================================================================ */

let setupChecks: SetupCheck[] = []
let setupLoading = false
let setupBusy: string | null = null
let setupResults: Record<string, string> = {}
let saveSources: SaveSource[] | null = null
let savesExtra: string | null = null
let saveSourcesRequest = 0
let saveSourcesNotice: typeof notice

/** Mirrors `pcsetup::recommended_preset` (Rust): console and texture detail by VRAM. */
function recommendedPreset(): { console: string; texture: string } | null {
  const gb = (hardware?.vramBytes ?? 0) / 2 ** 30
  if (gb <= 0) return null
  if (gb < 7) return { console: 'series-s', texture: '2 levels down' }
  if (gb < 11) return { console: 'series-s', texture: 'default' }
  return null
}

async function refreshSetup(): Promise<void> {
  await Promise.all([refreshPcChecks(), refreshSaveSources()])
}

// Folder picks can arrive while the startup PC checks are still running.
async function refreshSaveSources(): Promise<void> {
  const request = ++saveSourcesRequest
  const dataDir = config.paths.dataDir
  if (!dataDir) return
  try {
    const sources = await invoke<(SaveSource & { chosen: boolean })[]>('find_saves', { dataDir, extra: savesExtra })
    if (request !== saveSourcesRequest) return
    saveSources = sources
    if (savesExtra && !sources.some(src => src.chosen)) {
      setNotice(t('No saves found in that folder (looked for data\\7952987A\\saves).'), true)
      saveSourcesNotice = notice
    } else {
      if (saveSourcesNotice && notice === saveSourcesNotice) setNotice()
      saveSourcesNotice = undefined
    }
  } catch (error) {
    if (request !== saveSourcesRequest) return
    saveSources = []
    setNotice(error, true)
    saveSourcesNotice = notice
  }
  if (tab === 'Setup') renderPane()
}

async function refreshPcChecks(): Promise<void> {
  if (setupLoading) return
  setupLoading = true
  if (tab === 'Setup') renderPane()
  try {
    setupChecks = await invoke<SetupCheck[]>('pc_checks', {
      config,
      console: config.launch.console,
      texture: settingValue('texture_detail'),
    })
  } catch (error) {
    setNotice(error, true)
  } finally {
    setupLoading = false
    if (tab === 'Setup') renderPane()
    updateSetupBadge()
  }
}

function updateSetupBadge(): void {
  const badge = el('nav-badge-setup')
  if (!badge) return
  const problems = setupChecks.filter(c => c.status === 'bad' || c.status === 'warn').length
  badge.hidden = problems === 0
  badge.textContent = String(problems)
}

async function applySetupFix(id: string): Promise<boolean> {
  setupBusy = id
  if (tab === 'Setup') renderPane()
  try {
    if (id === 'preset') {
      const preset = recommendedPreset()
      if (preset) {
        if (config.launch.console !== preset.console) {
          config.launch.console = preset.console
          await saveConfig(t('Console: Series S'))
        }
        if (preset.texture !== 'default' && settingValue('texture_detail') !== preset.texture) {
          saveTitleSetting('texture_detail', preset.texture, t('Texture Detail'))
          await flushSettingWrites(t('Recommended settings'))
        }
      }
      setupResults[id] = t('Recommended settings applied.')
    } else if (id === 'gpu') {
      await invoke<void>('open_link', { name: 'larpcity-releases' })
    } else if (id === 'driver') {
      await invoke<void>('open_link', { name: 'nvidia-driver' })
    } else {
      setupResults[id] = await invoke<string>('pc_fix', { config, id })
    }
    return true
  } catch (error) {
    setupResults[id] = String(error)
    return false
  } finally {
    setupBusy = null
  }
}

// Opening links and removing files require an explicit click on their own row.
function isBulkSetupFix(check: SetupCheck): boolean {
  return Boolean(check.fix) && !['gpu', 'driver', 'shaders'].includes(check.id)
}

async function applyAllSetupFixes(): Promise<void> {
  const fixable = setupChecks.filter(isBulkSetupFix)
  const errors: string[] = []
  for (const check of fixable) {
    if (!await applySetupFix(check.id)) errors.push(backendText(setupResults[check.id]))
  }
  await refreshSetup()
  if (errors.length) {
    setNotice(errors.join('\n'), true)
    return
  }
  const reboot = fixable.some(c => c.reboot)
  setNotice(reboot ? t('Recommended fixes applied. Restart Windows so the pagefile / GPU scheduling changes take effect.') : t('Recommended fixes applied.'))
}

function renderSetupRow(check: SetupCheck): string {
  const dot = check.status === 'ok' ? 'ok' : check.status === 'info' ? 'hollow' : 'warn'
  const label = check.status === 'ok' ? t('OK') : check.status === 'bad' ? t('Fix needed') : check.status === 'warn' ? t('Recommended') : t('Info')
  const busy = setupBusy === check.id
  const result = setupResults[check.id]
  const flags = [check.admin ? t('asks for admin') : '', check.reboot ? t('needs a restart') : ''].filter(Boolean).join(' · ')
  return `
    <article class="runtime-row setup-row" data-status="${esc(check.status)}">
      <div class="runtime-info">
        <div class="runtime-title-line">
          <span class="dot ${dot}"></span>
          <h2 class="runtime-title">${tx(check.title)}</h2>
          <span class="runtime-tag setup-tag-${esc(check.status)}">${esc(label)}</span>
        </div>
        <p class="runtime-detail">${esc(backendText(check.detail))}</p>
        ${result ? `<p class="runtime-files-note">${esc(backendText(result))}</p>` : ''}
      </div>
      <div class="runtime-actions" role="group" aria-label="${tx(check.title)}">
        ${
          check.fix
            ? `<button type="button" class="btn sm ${check.status === 'bad' ? 'primary' : ''}" data-action="setup-fix" data-fix="${esc(check.id)}"${busy || setupBusy ? ' disabled' : ''} title="${esc(flags)}">
                ${busy ? icons.refresh : icons.check}<span>${esc(busy ? t('Applying…') : t(check.fix))}</span>
              </button>`
            : ''
        }
        ${flags && check.fix ? `<span class="setup-flags">${esc(flags)}</span>` : ''}
      </div>
    </article>`
}

function renderSaves(): string {
  const dataDir = config.paths.dataDir
  if (!dataDir) return ''
  const list = saveSources ?? []
  const rows = list.length
    ? list
        .map(src => {
          const when = src.newest ? new Date(src.newest * 1000).toLocaleString(getLanguage()) : t('unknown date')
          const result = setupResults['saves:' + JSON.stringify([dataDir, src.dataDir])]
          return `
            <article class="runtime-row">
              <div class="runtime-info">
                <div class="runtime-title-line">
                  <span class="dot ok"></span>
                  <h2 class="runtime-title">${tx(src.label)}</h2>
                  <span class="runtime-tag">${tx('Saves: {0}', src.slots)}</span>
                </div>
                <p class="runtime-detail">${tx('{0} · newest {1}', src.dataDir, when)}</p>
                ${result ? `<p class="runtime-files-note">${esc(backendText(result))}</p>` : ''}
              </div>
              <div class="runtime-actions" role="group" aria-label="${esc(src.dataDir)}">
                <button type="button" class="btn sm primary" data-action="saves-import" data-source="${esc(src.dataDir)}" data-destination="${esc(dataDir)}"${setupBusy ? ' disabled' : ''}>
                  ${icons.download}<span>${tx('Import saves')}</span>
                </button>
              </div>
            </article>`
        })
        .join('')
    : `<div class="empty-state">${saveSources === null ? t('Looking for LarpCity saves…') : t('No LarpCity saves found automatically. Pick the LarpCity folder (the one with larp.exe or its data folder).')}</div>`
  return `
    <section class="runtimes-header-bar">
      <div class="runtimes-summary">
        <div class="runtimes-summary-top">
          <h2 class="card-title" id="saves-heading" tabindex="-1">${tx('Coming from LarpCity?')}</h2>
        </div>
        <p class="runtime-detail">${tx('Save destination')} <bdi dir="ltr" class="mod-path">${esc(dataDir)}</bdi></p>
        <p class="runtime-detail">${tx('Bring your story saves over. Your current Krypt saves are backed up first, never deleted.')}</p>
      </div>
      <div class="runtimes-top-actions">
        <button type="button" class="btn sm" id="saves-browse" data-action="saves-browse">${icons.folder}<span>${tx('Pick folder')}</span></button>
      </div>
    </section>
    <section class="card" aria-label="${tx('LarpCity saves')}">${rows}</section>`
}

function renderSetup(): string {
  const problems = setupChecks.filter(c => c.status === 'bad' || c.status === 'warn')
  const fixable = setupChecks.filter(isBulkSetupFix)
  const needsAdmin = fixable.some(c => c.admin)
  const list = setupChecks.length
    ? setupChecks.map(renderSetupRow).join('')
    : `<div class="empty-state">${setupLoading ? t('Checking your PC…') : t('Press Recheck to check your PC.')}</div>`
  return `
    <div class="runtimes-stack">
      <section class="runtimes-header-bar">
        <div class="runtimes-summary">
          <div class="runtimes-summary-top">
            <span class="card-title">${tx('PC Setup')}</span>
            <span class="readiness-pill">
              <span class="dot ${problems.length ? 'warn' : setupChecks.length ? 'ok' : 'hollow'}"></span>
              <span>${setupLoading ? t('Checking…') : problems.length ? t('{0} to look at', problems.length) : setupChecks.length ? t('Checks complete') : t('Not checked')}</span>
            </span>
          </div>
          <p class="runtime-detail">${needsAdmin ? tx('Some fixes ask for administrator approval once. ') : ''}${tx('Nothing changes until you press a button.')}</p>
        </div>
        <div class="runtimes-top-actions">
          <button type="button" class="btn sm" id="setup-recheck" data-action="setup-recheck"${setupLoading ? ' disabled' : ''}>${icons.refresh}<span>${tx('Recheck')}</span></button>
          <button type="button" class="btn primary" id="setup-apply-all" data-action="setup-apply-all"${!fixable.length || setupBusy || setupLoading ? ' disabled' : ''}>
            ${icons.check}<span>${fixable.length ? t('Apply all recommended ({0})', fixable.length) : t('No automatic fixes')}</span>
          </button>
        </div>
      </section>
      <section class="card" aria-label="${tx('PC checks')}">${list}</section>
      ${renderSaves()}
    </div>`
}

function focusPath(key: string): void {
  const input = el('path-' + key)
  input?.focus({ preventScroll: true })
  input?.closest('.setting-row')?.scrollIntoView({ block: 'center' })
}

// A second click while "Copied" is showing must restore the original label, not "Copied".
function flashCopied(button: HTMLButtonElement, ms: number): void {
  const active = copyFeedback.get(button)
  if (active) window.clearTimeout(active.timer)
  const html = active?.html ?? button.innerHTML
  button.innerHTML = `${icons.check}<span>${tx('Copied')}</span>`
  const timer = window.setTimeout(() => {
    button.innerHTML = html
    copyFeedback.delete(button)
  }, ms)
  copyFeedback.set(button, { html, timer })
}

/** Shows who is playing in the side menu. */
function refreshProfileChip(): void {
  const slot = el('profile-chip-slot')
  if (slot) slot.innerHTML = profileChip()
}

function selectTab(next: Tab, focus = false, fromMenu = false): void {
  // A menu entry opens the page last used inside it.
  if (fromMenu) next = lastInNav.get(navOf(next).label) ?? next
  lastInNav.set(navOf(next).label, next)
  if (tab !== next) {
    tab = next
    if (tab === 'Mods') mods = undefined
    if (notice && !notice.error) setNotice()
    renderPane()
    const canvas = el('canvas')
    if (canvas) canvas.scrollTop = 0
    if (tab === 'Settings' || tab === 'Play') void refreshSettings()
    if (tab === 'Play' && reshadeInstalled() === null) void loadReshade(config.paths.larpExe, () => tab === 'Play' && updateQuickGraphics())
    if (tab === 'Runtimes' && !runtimeBusy) void refreshRuntimes()
    if (tab === 'Setup') void refreshSetup()
    if (tab === 'Saves') void loadSaveLibrary(savesContext().dataDir, () => tab === 'Saves' && renderPane())
    if (tab === 'Mods') void refreshMods()
    if (tab === 'Reshade') void loadReshade(config.paths.larpExe, () => tab === 'Reshade' && renderPane())
    if (tab === 'Dlss') void loadDlss(config, () => tab === 'Dlss' && renderPane())
    if (tab === 'Trophies') void loadRules().then(() => loadTrophies(() => tab === 'Trophies' && renderPane()))
    if (tab === 'Stats') void loadStats(() => tab === 'Stats' && renderPane())
  }
  if (focus) el('tab-' + navOf(next).tabs[0])?.focus()
}

/* ============================================================================
 * Named Actions
 * ============================================================================ */

async function runAction(name: string, triggerBtn?: HTMLButtonElement): Promise<void> {
  if (name.startsWith('reshade-')) {
    await runReshadeAction(name, triggerBtn, config.paths.larpExe, () => tab === 'Reshade' && renderPane())
    return
  }
  if (name.startsWith('dlss-') || name.startsWith('dlss5-')) {
    await runDlssAction(name, triggerBtn, config, () => tab === 'Dlss' && renderPane())
    return
  }
  // The LarpCity import buttons (saves-browse, saves-import) stay below, synchronous up to their first IPC.
  if (name.startsWith('saves-') && name !== 'saves-browse' && name !== 'saves-import' && (await runSavesAction(name, triggerBtn, savesContext(), () => tab === 'Saves' && renderPane()))) return
  if (name.startsWith('profiles-')) {
    await runProfilesAction(name, triggerBtn, () => tab === 'Stats' && renderPane(), async () => {
      await loadStats(() => tab === 'Stats' && renderPane())
      refreshProfileChip()
    })
    refreshProfileChip()
    return
  }
  if (name.startsWith('trophies-')) {
    if (await runTrophiesExtraAction(name, triggerBtn, config, () => tab === 'Trophies' && renderPane())) return
    await runTrophiesAction(name, triggerBtn, () => tab === 'Trophies' && renderPane())
    return
  }
  switch (name) {
    case 'mods-refresh':
      await refreshMods()
      break
    case 'trim-fit':
    case 'undo-fit':
    case 'dismiss-fit':
      handleFitAction(name)
      break
    case 'shortcut-create':
    case 'shortcut-remove': {
      const outcome = await invoke<string>('desktop_shortcut', { remove: name === 'shortcut-remove' })
      const text: Record<string, string> = {
        created: t('Shortcut "Krypt - Jouer" created on the desktop'),
        updated: t('Shortcut "Krypt - Jouer" updated on the desktop'),
        removed: t('Desktop shortcut removed'),
        absent: t('No quick-play shortcut found'),
      }
      setNotice(text[outcome] ?? outcome)
      break
    }
    case 'pandamart-install':
      await installPandaMart()
      break
    case 'pandamart-check':
      await refreshPandaMart(true)
      break
    case 'pandamart-page':
      await invoke('open_link', { name: 'pandamart' })
      break
    case 'pandamart-remove':
      if (await confirmDialog(t('Remove PandaMart?'), t('The mod file is removed from the mods folder. Your pandamart.ini and phonemod.ini stay.'), t('Remove'), true)) {
        await changeMods(() => invoke('pandamart_remove', { larpExe: config.paths.larpExe }))
        await refreshPandaMart(false)
      }
      break
    case 'mods-open':
      await invoke('open_mods_folder', { config, kind: triggerBtn?.dataset.folder })
      break
    case 'mods-clear':
    case 'mods-browse':
      await changeMods(() => chooseModFolder(name === 'mods-clear'))
      break
    case 'dismiss-shader-result':
      shaderResult = undefined
      updateShaderDrawer()
      break
    case 'dismiss-notice':
      setNotice()
      break
    case 'notice-open-setup':
      capturingBind = null
      selectTab('Setup', true)
      break
    case 'notice-open-runtimes':
      capturingBind = null
      selectTab('Runtimes', true)
      el('package-agility')?.scrollIntoView({ block: 'nearest' })
      break
    case 'notice-pick-game':
      if (capturingBind) {
        capturingBind = null
        drawSettingsTabContent()
      }
      await pickPath('gameDir')
      break
    case 'notice-open-graphics':
      capturingBind = null
      settingsTab = 'graphics'
      if (tab === 'Settings') drawSettingsTabContent()
      else selectTab('Settings')
      el('category-graphics')?.focus()
      break
    case 'hero-play':
    case 'topbar-launch':
      if (process?.active) await stopProcess()
      else {
        if (await promptDiscordBeforeFirstPlay()) await launchProcess('play')
      }
      break
    case 'stop-process':
      await stopProcess()
      break
    case 'rail-status':
      if (process?.active || process?.failed) selectTab('Console')
      else selectTab('Play')
      break
    case 'global-search':
      if (tab !== 'Settings') selectTab('Settings')
      el<HTMLInputElement>('settings-query')?.focus()
      break
    case 'open-palette':
      setPaletteOpen(!paletteOpen)
      break
    case 'close-palette':
      setPaletteOpen(false)
      break
    case 'win-min':
      await getCurrentWindow().minimize()
      break
    case 'win-max':
      await getCurrentWindow().toggleMaximize()
      await syncWindowMaxState()
      break
    case 'win-close':
      if (!updateLocksClose()) await getCurrentWindow().close()
      break
    case 'palette-reset': {
      const activePreset = detectActivePreset(config.theme)
      const custom = hasCustomTokenOverrides(config.theme)
      config.theme = custom ? buildThemeForPreset(activePreset) : buildThemeForPreset('ember')
      applyThemeToDocument(config.theme)
      drawPaletteDrawer()
      updatePaletteTrigger()
      await saveConfig()
      break
    }
    case 'palette-copy': {
      const css = formatCssTokensSnippet(config.theme)
      await navigator.clipboard.writeText(css)
      if (triggerBtn) flashCopied(triggerBtn, 1600)
      break
    }
    case 'clear-search': {
      search = ''
      const inp = el<HTMLInputElement>('setting-search')
      if (inp) {
        inp.value = ''
        inp.focus()
      }
      drawSettingsTabContent()
      break
    }
    case 'apply-best-preset':
      applyBestPreset()
      break
    case 'gfx-pick': {
      const id = triggerBtn?.dataset.profile as GfxProfileId | undefined
      if (id) {
        gfxPick = id === currentGfxProfile() && gfxPick === null ? null : id
        updateQuickGraphics()
      }
      break
    }
    case 'gfx-set': {
      const key = triggerBtn?.dataset.key ?? ''
      const value = triggerBtn?.dataset.value ?? ''
      if (key && value && definitions.has(key)) {
        saveTitleSetting(key, value)
        drawGraphicsPage()
      }
      break
    }
    case 'gfx-retry': {
      const id = triggerBtn?.dataset.profile as GfxProfileId | undefined
      if (id) await applyGfxProfile(id)
      break
    }
    case 'tech-toggle':
      toggleTech(triggerBtn?.dataset.key ?? '', triggerBtn?.dataset.value ?? '')
      break
    case 'gfx-apply':
      if (gfxPick) await applyGfxProfile(gfxPick)
      break
    case 'install-dlss-fg': {
      const stack = dlssFgStackState()
      const toInstall = stack.missingIds.length ? stack.missingIds : isRtx50() ? ['streamline'] : ['streamline', 'mfg']
      await installRuntimeIds(toInstall)
      if (isNvidiaGpu()) {
        applyBestPreset()
      }
      break
    }
    case 'reload-settings':
      await refreshSettings(true)
      break
    case 'reload-bindings':
      capturingBind = null
      await refreshBindings(true)
      break
    case 'copy-diagnostics': {
      try {
        const report = await invoke<string>('build_diagnostics', {
          config, failure: lastFailure ?? null,
          lines: logLines.slice(-400).map(line => `[${line.source}] ${line.text}`),
        })
        await navigator.clipboard.writeText(report)
        setNotice(t('Diagnostics copied with personal paths removed'))
      } catch (error) {
        setNotice(error, true)
      }
      break
    }
    case 'report-issue':
      void invoke<void>('open_link', { name: 'issues' }).catch(error => setNotice(error, true))
      break
    case 'clear-settings-query':
      settingsQuery = ''
      syncSettingsFilterUi()
      drawSettingsTabContent()
      el<HTMLInputElement>('settings-query')?.focus()
      break
    case 'changed-filter':
      changedOnly = !changedOnly
      syncSettingsFilterUi()
      drawSettingsTabContent()
      break
    case 'reset-tab':
      await resetActiveSettingsTab()
      break
    case 'refresh-runtimes':
      await refreshRuntimes()
      break
    case 'copy-runtime-dir': {
      const dir = larpRootDir()
      if (!dir) break
      await navigator.clipboard.writeText(dir)
      setNotice(t('Copied runtime directory path.'))
      break
    }
    case 'jump-latest': {
      setAutoScroll(true)
      el('log-console')?.focus()
      break
    }
    case 'copy-logs': {
      const visible = filteredLogs()
      if (!visible.length) break
      await navigator.clipboard.writeText(visible.map(formatPlainLog).join(''))
      if (triggerBtn) flashCopied(triggerBtn, 1400)
      break
    }
    case 'clear-logs':
      logLines = []
      updateConsoleFilterCounts()
      appendConsoleLines([], true)
      setNotice()
      break
    case 'open-cache': {
      if (updateInstalling) return
      const revision = updateRevision
      if (cacheEdit && !cacheEdit.saved) void changePath('cacheDir', cacheEdit.value.trim())
      const edit = cacheEdit
      if (edit) {
        const saved = await edit.saved
        if (cacheEdit !== edit || revision !== updateRevision || updateInstalling) return
        cacheEdit = undefined
        if (!saved || config.paths.cacheDir !== edit.value) return
      } else if (cacheWrite) {
        try { await cacheWrite.done } catch { return }
        await refreshReady()
        if (pathStates.cacheDir.state !== 'ok') return
        if (cacheEdit || revision !== updateRevision || updateInstalling) return
      }
      if (triggerBtn?.isConnected === false) return
      await invoke<void>('open_cache', { path: config.paths.cacheDir })
      break
    }
    case 'open-logs':
      await invoke<void>('open_logs')
      break
    case 'open-game-dir':
      await invoke<void>('open_game_dir', { path: config.paths.gameDir })
      break
    case 'open-config-dir':
      await invoke<void>('open_config_dir', { dataDir: config.paths.dataDir })
      break
    case 'reset-graphics':
      await resetGraphicsSettings()
      break
    case 'focus-appearance': {
      const target = el('launcher-language')
      target?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
      target?.focus({ preventScroll: true })
      break
    }
    case 'open-link':
      await invoke<void>('open_link', { name: triggerBtn?.dataset.link ?? '' })
      break
    case 'setup-recheck':
      setupResults = {}
      await refreshSetup()
      break
    case 'setup-pagefile':
      if (setupChecks.some(c => c.id === 'pagefile' && c.fix)) {
        const ok = await applySetupFix('pagefile')
        await refreshSetup()
        setNotice(setupResults.pagefile, !ok)
      }
      break
    case 'setup-fix': {
      const id = triggerBtn?.dataset.fix ?? ''
      if (id) {
        await applySetupFix(id)
        await refreshSetup()
      }
      break
    }
    case 'setup-apply-all':
      await applyAllSetupFixes()
      break
    case 'show-saves':
      if (pathStates.dataDir.state !== 'ok') {
        focusPath('dataDir')
      } else {
        selectTab('Setup')
        el('saves-heading')?.focus()
        el('saves-heading')?.scrollIntoView({ block: 'start' })
      }
      break
    case 'saves-browse': {
      const chosen = await open({ title: t('Select your LarpCity folder'), directory: true, multiple: false })
      if (typeof chosen === 'string') {
        savesExtra = chosen
        saveSources = null
        if (tab === 'Setup') renderPane()
        await refreshSaveSources()
      }
      break
    }
    case 'saves-import': {
      const source = triggerBtn?.dataset.source ?? ''
      const dataDir = triggerBtn?.dataset.destination
      const src = saveSources?.find(item => item.dataDir === source)
      if (!dataDir || dataDir !== config.paths.dataDir || setupBusy || !src) break
      if (!await confirmSaveImport(src, dataDir)) break
      const resultKey = 'saves:' + JSON.stringify([dataDir, source])
      setupBusy = 'saves'
      renderPane()
      try {
        setupResults[resultKey] = await invoke<string>('import_saves', { source, dataDir })
      } catch (error) {
        setupResults[resultKey] = String(error)
      } finally {
        setupBusy = null
        renderPane()
      }
      break
    }
    case 'previous-versions':
      await showPreviousVersions()
      break
    case 'check-update':
      await checkForUpdates(true)
      break
    case 'install-update':
      await installUpdate()
      break
    case 'dismiss-update':
      updateDismissed = true
      drawUpdateUi()
      break
  }
}

/* ============================================================================
 * Auto-Updater (GitHub Releases, git.gtahub.st mirror)
 * ============================================================================ */

// Lock the editable regions, keeping the progress banner and window buttons
// available. A picker opened before the lock may return even after a failed
// update. Its result belongs to the previous revision and must be discarded.
function setUpdateEditingLocked(locked: boolean): void {
  updateInstalling = locked
  if (locked) {
    updateRevision++
    cacheEdit = undefined
    const cache = el<HTMLInputElement>('path-cacheDir')
    if (cache) cache.value = cache.title = config.paths.cacheDir
    capturingBind = null
  }
  for (const region of document.querySelectorAll<HTMLElement>('.rail, .page-head, #pane, .actionbar, #palette-drawer')) {
    region.inert = locked
  }
}

function updateLocksClose(): boolean {
  return updateInstalling && (updateProgress?.stage === 'installing' || updateProgress?.stage === 'restarting')
}

function drawUpdateUi(): void {
  updateDashboard()
  const close = document.querySelector<HTMLButtonElement>('[data-action="win-close"]')
  if (close) close.disabled = updateLocksClose()
  const version = boot?.appVersion || '0.2.0'
  const railBtn = el<HTMLButtonElement>('rail-update-btn')
  if (railBtn) {
    railBtn.disabled = updateChecking || updateInstalling
    railBtn.classList.toggle('has-update', Boolean(updateInfo?.updateAvailable))
    if (updateInstalling) {
      railBtn.innerHTML = `<span class="dot live"></span><span class="rail-update-label">${tx('Updating…')}</span>`
    } else if (updateChecking) {
      railBtn.innerHTML = `<span class="rail-update-ver">v${esc(version)}</span><span class="rail-update-label">${tx('Checking…')}</span>`
    } else if (updateInfo?.updateAvailable) {
      railBtn.innerHTML = `<span class="dot live"></span><span class="rail-update-label">${tx('Update v{0}', updateInfo.latestVersion)}</span>`
      railBtn.title = t('Krypt v{0} is available — click to install', updateInfo.latestVersion)
    } else {
      railBtn.innerHTML = `<span class="rail-update-ver">v${esc(version)}</span><span class="rail-update-label">${tx('Check updates')}</span>`
      railBtn.title = t('Krypt v{0} — check for updates (GitHub, mirror git.gtahub.st)', version)
    }
  }

  const banner = el('update-banner')
  if (!banner) return
  const show = updateInstalling || (Boolean(updateInfo?.updateAvailable) && !updateDismissed)
  banner.hidden = !show
  if (!show) return

  if (updateInstalling) {
    const p = updateProgress
    const msg = p?.message ? backendText(p.message) : t('Preparing update…')
    const hasTotal = p?.total != null && p.total > 0
    const pct = hasTotal ? Math.min(100, Math.round((p!.bytes / p!.total!) * 100)) : null
    const detail =
      p?.stage === 'downloading' && hasTotal
        ? `${formatBytes(p.bytes)} / ${formatBytes(p.total!)} (${pct}%)`
        : p?.stage === 'downloading' && p.bytes > 0
          ? formatBytes(p.bytes)
          : ''
    banner.innerHTML = `
      <div class="update-banner-head">
        <div class="update-banner-copy">
          <strong>${esc(msg)}</strong>
          ${detail ? `<small>${esc(detail)}</small>` : ''}
        </div>
      </div>
      <div class="update-banner-track${pct == null ? ' indeterminate' : ''}">
        <div class="update-banner-fill" style="width:${pct ?? 35}%"></div>
      </div>`
    return
  }

  if (updateInfo?.updateAvailable) {
    const sizeText = updateInfo.assetSize ? ` · ${formatBytes(updateInfo.assetSize)}` : ''
    const busy = isBusyProcess() || runtimeBusy || modsBusy || !!setupBusy
    banner.innerHTML = `
      <div class="update-banner-head">
        <div class="update-banner-copy">
          <strong>${tx('Krypt v{0} is available', updateInfo.latestVersion)}</strong>
          <small>${tx('Installed v{0}{1} · Verified with SHA-256 from {2}', updateInfo.currentVersion, sizeText, updateInfo.source ?? 'GitHub')}</small>
        </div>
        <div class="update-banner-actions">
          <button type="button" class="btn sm ghost" data-action="dismiss-update">${tx('Later')}</button>
          <button type="button" class="btn sm primary" data-action="install-update"${busy ? ' disabled' : ''}>
            <span>${tx('Update & Restart')}</span>
          </button>
        </div>
      </div>`
  }
}

async function checkForUpdates(manual: boolean): Promise<void> {
  if (updateChecking || updateInstalling) return
  if (manual && updateInfo?.updateAvailable && updateDismissed) {
    updateDismissed = false
    drawUpdateUi()
    return
  }
  updateChecking = true
  drawUpdateUi()
  try {
    const info = await invoke<UpdateInfo>('check_update')
    updateInfo = info
    if (info.updateAvailable) {
      updateDismissed = false
    } else if (manual) {
      setNotice(t('Krypt v{0} is up to date.', info.currentVersion))
    }
  } catch (error) {
    if (manual) setNotice(error, true)
  } finally {
    updateChecking = false
    drawUpdateUi()
  }
}

// Fetch only on request. Keep the selected tag local to this dialog, separate
// from the latest-version banner and any in-flight startup update check.
async function showPreviousVersions(): Promise<void> {
  if (updateInstalling || modsBusy || setupBusy || document.querySelector('dialog.version-picker')) return
  const dialog = document.createElement('dialog')
  dialog.className = 'version-picker'
  dialog.setAttribute('aria-labelledby', 'version-title')
  dialog.innerHTML = `
    <h2 id="version-title">${tx('Previous versions')}</h2>
    <p role="status">${tx('Loading versions…')}</p>
    <div class="select-wrap" hidden>
      <select class="select-native" aria-label="${tx('Choose a version')}"></select>
      <span class="select-chevron">${icons.chevron}</span>
    </div>
    <div class="version-actions">
      <button class="btn" type="button" autofocus>${tx('Cancel')}</button>
      <button class="btn primary" type="button" hidden disabled>${tx('Roll back')}</button>
    </div>`
  const title = dialog.querySelector('h2')!
  const status = dialog.querySelector('p')!
  const picker = dialog.querySelector('select')!
  const [cancel, next] = dialog.querySelectorAll('button')
  dialog.onkeydown = event => {
    if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault()
  }
  cancel.onclick = () => dialog.close()
  dialog.onclose = () => dialog.remove()
  app.append(dialog)
  dialog.showModal()
  try {
    const versions = await invoke<UpdateInfo[]>('previous_releases')
    if (!dialog.open) return
    if (!versions.length) {
      status.textContent = t('No older versions available.')
      return
    }
    status.textContent = t('Choose a version')
    picker.add(new Option(t('Choose a version'), '', true, true))
    for (const { latestVersion, assetSize } of versions) {
      const size = assetSize ? ' · ' + formatBytes(assetSize) : ''
      const option = new Option('v' + latestVersion + size, latestVersion)
      option.dir = 'ltr'
      picker.add(option)
    }
    picker.parentElement!.hidden = next.hidden = false
    picker.onchange = () => { next.disabled = !picker.value }
    picker.focus()
    next.onclick = () => {
      const version = picker.value
      if (!versions.some(v => v.latestVersion === version)) return
      title.textContent = t('Install Krypt v{0}?', version)
      status.textContent = t('This replaces Krypt and its launcher. Your game and saves stay in place. Older versions may ignore newer settings.')
      picker.parentElement!.hidden = true
      next.textContent = t('Install and restart')
      cancel.focus()
      next.onclick = event => {
        // A double-click on Roll back must not approve the replacement.
        if (!dialog.open || event.detail > 1) return
        dialog.close()
        void installUpdate('v' + version)
      }
    }
  } catch {
    status.textContent = t('Could not load previous versions. Check your connection and try again.')
  }
}

async function installUpdate(version?: string): Promise<void> {
  if (updateInstalling || modsBusy || setupBusy) return
  if (isBusyProcess()) {
    setNotice(t('Stop Krypt before installing an update.'), true)
    return
  }
  if (runtimeBusy) {
    setNotice(t('Wait for runtime installation to finish before updating.'), true)
    return
  }
  setUpdateEditingLocked(true)
  updateDismissed = false
  updateProgress = { stage: 'checking', message: 'Starting update…', bytes: 0, total: null }
  updateChrome()
  try {
    await flushPendingWrites()
    await invoke<UpdateInfo>('install_update', { larpExe: config.paths.larpExe, version: version ?? null })
  } catch (error) {
    setUpdateEditingLocked(false)
    updateProgress = undefined
    setNotice(error, true)
    updateChrome()
  }
}

/* ============================================================================
 * Event Delegation & Keyboard Navigation
 * ============================================================================ */

function wireEvents(): void {
  app.addEventListener('click', async event => {
    const target = event.target as HTMLElement

    if (target.id === 'drawer-backdrop') {
      setPaletteOpen(false)
      return
    }

    const button = target.closest<HTMLButtonElement>('button')
    if (!button || (updateInstalling && !button.closest('.win-controls'))) return

    try {
      if (button.dataset.uiScale) {
        writeUiScale(button.dataset.uiScale)
        for (const b of document.querySelectorAll<HTMLButtonElement>('[data-ui-scale]')) {
          const selected = b.dataset.uiScale === button.dataset.uiScale
          b.setAttribute('aria-checked', String(selected))
          b.tabIndex = selected ? 0 : -1
        }
        await applyUiScale()
        return
      } else if (button.dataset.kbCancel) {
        capturingBind = null
        drawSettingsTabContent()
        return
      } else if (button.dataset.kbBindEsc) {
        commitCapturedKey('Esc')
        return
      } else if (button.dataset.kbCapture) {
        const action = button.dataset.kbCapture
        const index = button.dataset.kbIndex !== undefined ? Number.parseInt(button.dataset.kbIndex, 10) : null
        capturingBind = { action, index: Number.isNaN(index as number) ? null : index }
        drawSettingsTabContent()
        return
      } else if (button.dataset.kbRemove && button.dataset.kbIndex !== undefined && bindingsState) {
        const action = button.dataset.kbRemove
        const idx = Number.parseInt(button.dataset.kbIndex, 10)
        const list = [...(bindingsState.keys[action] ?? [])]
        if (idx >= 0 && idx < list.length) {
          list.splice(idx, 1)
          bindingsState.keys[action] = list
          drawSettingsTabContent()
          el(`bind-${action}-add`)?.focus({ preventScroll: true })
          void persistBindings(t('Keybind removed'))
        }
        return
      } else if (button.dataset.kbSprint && bindingsState) {
        bindingsState.sprintMode = button.dataset.kbSprint as SprintMode
        drawSettingsTabContent()
        void persistBindings(t('Sprint mode saved'))
        return
      } else if (button.dataset.kbPrompts && bindingsState) {
        bindingsState.prompts = button.dataset.kbPrompts as PromptStyle
        drawSettingsTabContent()
        void persistBindings(t('Button prompts saved'))
        return
      } else if (button.dataset.kbAutocenter && bindingsState) {
        bindingsState.vehicleAutoCenter = button.dataset.kbAutocenter as AutoCenterMode
        drawSettingsTabContent()
        void persistBindings(t('Vehicle auto-center saved'))
        return
      } else if (button.dataset.jumpSettings) {
        capturingBind = null
        settingsTab = button.dataset.jumpSettings as SettingsTab
        selectTab('Settings')
        if (button.dataset.focusPath) focusPath(button.dataset.focusPath)
        else el('category-' + settingsTab)?.focus()
      } else if (button.dataset.tab) {
        capturingBind = null
        selectTab(button.dataset.tab as Tab, button.getAttribute('role') !== 'tab', !!button.dataset.nav)
      } else if (button.dataset.settingsTab) {
        capturingBind = null
        settingsTab = button.dataset.settingsTab as SettingsTab
        settingsQuery = ''
        changedOnly = false
        syncSettingsFilterUi()
        drawSettingsTabContent()
        const canvas = el('canvas')
        if (canvas) canvas.scrollTop = 0
      } else if (button.dataset.action) {
        await runAction(button.dataset.action, button)
      } else if (button.dataset.onboard) {
        await runFirstRunAction(button as HTMLButtonElement)
      } else if (button.dataset.pick) {
        await pickPath(button.dataset.pick as keyof Paths | 'mfgUnlocker')
      } else if (button.dataset.clearPath) {
        await changePath(button.dataset.clearPath as keyof Paths | 'mfgUnlocker', '')
      } else if (button.dataset.process) {
        await launchProcess(button.dataset.process as ProcessKind)
      } else if (button.dataset.runtime) {
        await runRuntimeAction(button.dataset.runtime, button.dataset.package)
      } else if (button.dataset.openRuntimeFolder !== undefined) {
        await openRuntimeFolderDialog(button.dataset.openRuntimeFolder)
      } else if (button.dataset.segKind && button.dataset.segKey && button.dataset.segValue !== undefined) {
        const kind = button.dataset.segKind
        const key = button.dataset.segKey
        const val = button.dataset.segValue
        if (kind === 'setting') {
          saveTitleSetting(key, val)
          refreshSettingsViewPreservingFocus()
        } else {
          setLaunchOptionValue(key as keyof LaunchOptions, val)
        }
      } else if (button.dataset.revertKind && button.dataset.revertKey) {
        const kind = button.dataset.revertKind
        const key = button.dataset.revertKey
        if (kind === 'setting') {
          saveTitleSetting(key, 'default')
          refreshSettingsViewPreservingFocus()
        } else if (key === 'mfgUnlocker') {
          await changePath('mfgUnlocker', '')
        } else {
          const defVal = boot.defaultLaunch[key as keyof LaunchOptions]
          setLaunchOptionValue(key as keyof LaunchOptions, defVal)
        }
      } else if (button.dataset.logFilter) {
        logFilter = button.dataset.logFilter as LogFilter
        for (const b of document.querySelectorAll<HTMLButtonElement>('[data-log-filter]')) {
          const selected = b.dataset.logFilter === logFilter
          b.setAttribute('aria-checked', String(selected))
          b.tabIndex = selected ? 0 : -1
        }
        appendConsoleLines(logLines, true)
      } else if (button.dataset.preset) {
        const nextPreset = button.dataset.preset as PresetId
        config.theme = buildThemeForPreset(nextPreset)
        applyThemeToDocument(config.theme)
        drawPaletteDrawer()
        updatePaletteTrigger()
        await saveConfig()
      }
    } catch (error) {
      setNotice(error, true)
    }
  })

  // <details> toggle events do not bubble: listen in the capture phase.
  app.addEventListener('toggle', event => {
    const target = event.target as HTMLElement
    if (target instanceof HTMLDetailsElement && target.classList.contains('gfx-adv')) gfxAdvancedOpen = target.open
  }, true)
  app.addEventListener('change', event => {
    if (updateInstalling) return
    const target = event.target as HTMLInputElement | HTMLSelectElement
    if (target.dataset.mod && target instanceof HTMLInputElement) {
      const action: ModChange = JSON.parse(decodeURIComponent(target.dataset.mod))
      const checked = target.checked
      void changeMods(() => setMod(action, checked))
    } else if (target.dataset.gfxExperimental && target instanceof HTMLInputElement) {
      gfxExperimental = target.checked
      updateQuickGraphics()
    } else if (target.dataset.autoscroll && target instanceof HTMLInputElement) {
      setAutoScroll(target.checked)
    } else if (target.dataset.launcherLanguage) {
      void changeLanguage(target.value).catch(error => setNotice(error, true))
    } else if (target.dataset.path) {
      void changePath(target.dataset.path as keyof Paths | 'mfgUnlocker', target.value.trim())
    } else if (target.dataset.advanced === 'play-after' && target instanceof HTMLInputElement) {
      playAfterShaders = target.checked
    } else if (target.dataset.advanced === 'remember-window' && target instanceof HTMLInputElement) {
      config.rememberWindowState = target.checked
      void saveConfig(t('Saved'))
    } else if (target.dataset.advanced && target instanceof HTMLInputElement) {
      try {
        localStorage.setItem(ADVANCED_KEY, target.checked ? '1' : '0')
      } catch {
        // Private storage off: the tab simply stays as it is this session.
      }
      renderPane()
    } else if (target.dataset.titleSwitch && target instanceof HTMLInputElement) {
      const key = target.dataset.titleSwitch
      const off = titleSwitchOff[key]
      if (off) {
        saveTitleSetting(key, target.checked ? 'on' : off)
        refreshSettingsViewPreservingFocus()
      }
    } else if (target.dataset.setting) {
      saveTitleSetting(target.dataset.setting, target.value)
      refreshSettingsViewPreservingFocus()
    } else if (target.dataset.option) {
      handleLaunchInput(target, target.dataset.option as keyof LaunchOptions)
    } else if (target.dataset.kbBool && bindingsState) {
      const key = target.dataset.kbBool as
        | 'nativeAim'
        | 'invertY'
        | 'menuMouse'
        | 'keyboardDriving'
        | 'nativeActions'
        | 'autoPadLayout'
        | 'wheelWeaponSwitch'
      bindingsState[key] = (target as HTMLInputElement).checked
      void persistBindings(t('Saved'))
    } else if (target.dataset.kbNum && bindingsState) {
      const key = target.dataset.kbNum as 'aimSensitivity' | 'sensitivity'
      const parsed = Number.parseFloat(target.value)
      if (Number.isFinite(parsed) && parsed > 0) {
        bindingsState[key] =
          key === 'aimSensitivity'
            ? Math.min(0.05, Math.max(0.00005, parsed))
            : Math.min(5, Math.max(0.005, parsed))
        // Update in place: rebuilding the tab here drops the focus Tab is about to move.
        target.value = String(bindingsState[key])
        const range = document.querySelector<HTMLInputElement>(`input[data-kb-range="${key}"]`)
        if (range) {
          const min = Number.parseFloat(range.min)
          const max = Number.parseFloat(range.max)
          const shown = Math.min(max, Math.max(min, bindingsState[key]))
          range.value = String(shown)
          range.style.setProperty('--fill', `${((shown - min) / (max - min)) * 100}%`)
        }
        void persistBindings(t('Sensitivity saved'))
      } else {
        target.value = String(bindingsState[key])
      }
    } else if (target.dataset.swatchHex) {
      const token = target.dataset.swatchHex
      if (!isValidHex(target.value)) {
        const resolved = resolveEffectiveTokens(config.theme)
        target.value = resolved[token]
        target.removeAttribute('aria-invalid')
      }
    }
  })

  app.addEventListener('input', event => {
    if (updateInstalling) return
    const target = event.target as HTMLInputElement

    if (handleCheatsInput(target, () => tab === 'Cheats' && renderPane())) return
    if (handleTrophiesInput(target, () => tab === 'Trophies' && renderPane())) return
    if (handleReshadeInput(target, () => tab === 'Reshade' && renderPane())) return
    if (target.dataset.path === 'cacheDir') {
      // Invalidate older checks as soon as typing resumes, before the next blur.
      cacheEdit = { value: target.value }
    } else if (target.id === 'log-search') {
      logSearch = target.value
      appendConsoleLines(logLines, true)
    } else if (target.id === 'settings-query') {
      settingsQuery = target.value
      syncSettingsFilterUi()
      drawSettingsTabContent()
    } else if (target.id === 'setting-search') {
      if (!search.trim()) untestedOpen = !!el<HTMLDetailsElement>('advanced-disclosure')?.open
      search = target.value
      drawSettingsTabContent()
    } else if (target.dataset.slider) {
      const key = target.dataset.slider
      const idx = Number.parseInt(target.value, 10)
      if (key === 'upscaler_sharpening') {
        const steps = ['off', '0.1', '0.2', '0.3', '0.4', '0.5', '0.6', '0.7', '0.8', '0.9', '1']
        saveTitleSetting(key, steps[idx] ?? 'default', undefined, 180)
        syncSliderInPlace(key)
      } else if (key === 'first_person_fov' || hdrSliderFields.includes(key)) {
        saveTitleSetting(key, fovSetting(definitions.get(key)?.choices ?? [], idx), undefined, 180)
        syncSliderInPlace(key)
      } else if (key === 'gamma') {
        saveTitleSetting(key, String(idx), undefined, 180)
        syncSliderInPlace(key)
      }
    } else if (target.dataset.kbRange && bindingsState) {
      const key = target.dataset.kbRange as 'aimSensitivity' | 'sensitivity'
      const parsed = Number.parseFloat(target.value)
      if (Number.isFinite(parsed) && parsed > 0) {
        bindingsState[key] = parsed
        const min = Number.parseFloat(target.min)
        const max = Number.parseFloat(target.max)
        const pct = Math.max(0, Math.min(100, ((parsed - min) / (max - min)) * 100))
        target.style.setProperty('--fill', `${pct}%`)
        const numInput = document.querySelector<HTMLInputElement>(`input[data-kb-num="${key}"]`)
        if (numInput) numInput.value = String(parsed)
        scheduleBindingsSave(t('Sensitivity saved'))
      }
    } else if (target.dataset.swatchPicker) {
      const key = target.dataset.swatchPicker
      const isCore = CORE_TOKEN_KEYS.includes(key as (typeof CORE_TOKEN_KEYS)[number])
      applyTokenColorChange(key, target.value, isCore)
    } else if (target.dataset.swatchHex) {
      const key = target.dataset.swatchHex
      if (isValidHex(target.value)) {
        const isCore = CORE_TOKEN_KEYS.includes(key as (typeof CORE_TOKEN_KEYS)[number])
        applyTokenColorChange(key, target.value, isCore)
      } else {
        target.setAttribute('aria-invalid', 'true')
      }
    }
  })

  app.addEventListener(
    'toggle',
    event => {
      const target = event.target as HTMLElement
      if (target.id === 'palette-tokens-disclosure') {
        tokensOpen = (target as HTMLDetailsElement).open
      } else if (target.id === 'advanced-disclosure') {
        untestedOpen = (target as HTMLDetailsElement).open
      } else if (target.id === 'kb-look-disclosure') {
        lookKeysOpen = (target as HTMLDetailsElement).open
      }
    },
    true,
  )

  document.addEventListener(
    'keydown',
    event => {
      capturedButton = null
      if (updateInstalling || (event.target instanceof Element && event.target.closest('dialog.version-picker'))) return
      if (handleTrophyDebugKey(event, tab === 'Trophies', () => tab === 'Trophies' && renderPane())) return
      if (capturingBind) {
        if (event.key !== 'Escape' && event.target instanceof Element && event.target.closest('#notice button')) return
        event.preventDefault()
        event.stopPropagation()
        if (event.key === 'Escape') {
          capturingBind = null
          drawSettingsTabContent()
          return
        }
        const token = domKeyToToken(event)
        if (token) commitCapturedKey(token)
        return
      }
      if (paletteOpen) {
        if (event.key === 'Escape') {
          event.preventDefault()
          setPaletteOpen(false)
        }
        return
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        if (tab !== 'Settings') selectTab('Settings')
        el<HTMLInputElement>('settings-query')?.focus()
        el<HTMLInputElement>('settings-query')?.select()
        return
      }

      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      const current = event.target
      if (!(current instanceof HTMLButtonElement)) return
      const group = current.closest('[role="tablist"], [role="radiogroup"]')
      if (!group) return
      const items = [...group.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
      const next = navigationIndex(event.key, items.indexOf(current), items.length, document.documentElement.dir === 'rtl')
      if (next === null) return
      event.preventDefault()
      if (items[next] !== current) {
        items[next].focus()
        items[next].click()
      }
    },
    true,
  )

  document.addEventListener(
    'mousedown',
    event => {
      capturedButton = null
      if (!capturingBind) return
      const target = event.target as HTMLElement | null
      if (target?.closest('[data-kb-cancel], [data-kb-bind-esc], #notice button')) return
      event.preventDefault()
      event.stopPropagation()
      const token = mouseButtonToToken(event.button)
      if (token) {
        capturedButton = event.button
        commitCapturedKey(token)
      }
    },
    true,
  )

  // Capture completes on mousedown. Its follow-up events must not activate
  // whichever control appears under the pointer after the row is redrawn.
  for (const type of ['click', 'auxclick', 'contextmenu'] as const) {
    document.addEventListener(type, event => {
      if (capturedButton === event.button && (event.detail > 0 || type === 'contextmenu')) {
        event.preventDefault()
        event.stopPropagation()
      } else if (capturingBind && type === 'contextmenu') {
        event.preventDefault()
      }
    }, true)
  }

  document.addEventListener(
    'wheel',
    event => {
      if (!capturingBind || event.deltaY === 0) return
      if (event.target instanceof Element && event.target.closest('#notice button')) return
      event.preventDefault()
      event.stopPropagation()
      commitCapturedKey(event.deltaY < 0 ? 'WheelUp' : 'WheelDown')
    },
    { capture: true, passive: false },
  )

  window.addEventListener('focus', () => {
    if (tab === 'Mods') void refreshMods()
    void refreshSettings()
  })

  window.setInterval(() => {
    if (!document.hidden && (tab === 'Settings' || tab === 'Play')) {
      void refreshSettings()
    }
  }, 2500)

  window.setInterval(() => {
    if (!process?.active || !telemetry.startedAt) return
    updateTopbarLiveChip()
    updateHeroLiveReadout()
    updateShaderDrawer()
    const statusText = el('rail-status-text')
    if (statusText && process.kind === 'play') {
      statusText.textContent = t('Running · {0}', formatDuration(Date.now() - telemetry.startedAt))
    }
  }, 1000)
}

/* ============================================================================
 * Shell Bootstrap
 * ============================================================================ */

/* ============================================================================
 * UI Scale: the whole page zooms with the window (like a console launcher), so a
 * maximized window on a big screen gets bigger type and controls instead of empty
 * space. Design size 1040x700 = 100 %. A fixed scale can be picked in Appearance.
 * ============================================================================ */

const UI_SCALE_KEY = 'krypt.uiScale'
const UI_SCALE_CHOICES: [string, string][] = [
  ['auto', 'Auto'],
  ['0.9', '90%'],
  ['1', '100%'],
  ['1.15', '115%'],
  ['1.3', '130%'],
]
let appliedZoom = 0

function readUiScale(): string {
  try {
    const value = localStorage.getItem(UI_SCALE_KEY)
    return value && UI_SCALE_CHOICES.some(([v]) => v === value) ? value : 'auto'
  } catch {
    return 'auto'
  }
}

function writeUiScale(value: string): void {
  try {
    localStorage.setItem(UI_SCALE_KEY, value)
  } catch {
    // storage unavailable: the choice lasts for this session only
  }
}

async function autoUiZoom(): Promise<number> {
  try {
    const win = getCurrentWindow()
    const [size, factor] = await Promise.all([win.innerSize(), win.scaleFactor()])
    return autoZoomFor(size.width / factor, size.height / factor)
  } catch {
    return 1
  }
}

async function applyUiScale(): Promise<void> {
  const pref = readUiScale()
  const zoom = pref === 'auto' ? await autoUiZoom() : Number(pref)
  if (!Number.isFinite(zoom) || Math.abs(zoom - appliedZoom) < 0.001) return
  appliedZoom = zoom
  try {
    await getCurrentWebview().setZoom(zoom)
  } catch {
    // outside Tauri (vite dev in a browser): CSS zoom is close enough
    document.documentElement.style.zoom = String(zoom)
  }
}

function renderUiScaleControl(): string {
  const current = readUiScale()
  return renderChoices('ui-scale', 'size', 'Interface size', current, UI_SCALE_CHOICES.map(([value, label]) => ({ value, label })))
}

async function syncWindowMaxState(): Promise<void> {
  try {
    const maximized = await getCurrentWindow().isMaximized()
    const frame = el('app-frame')
    if (frame) frame.classList.toggle('is-maximized', maximized)
    const btn = el<HTMLButtonElement>('win-max-btn')
    if (btn) {
      btn.innerHTML = maximized ? icons.winRestore : icons.winMax
      btn.setAttribute('aria-label', maximized ? t('Restore window') : t('Maximize window'))
      btn.title = maximized ? t('Restore') : t('Maximize')
    }
  } catch {
    // Ignore when running outside Tauri window context
  }
}

function mountShell(): void {
  app.innerHTML = `
    <div class="app-frame" id="app-frame">
      <div class="app-backdrop" aria-hidden="true"><img class="app-backdrop-fill" src="${heroScene}" alt=""><img src="${heroScene}" srcset="${heroScene} 1560w, ${heroScene2x} 3120w" sizes="(min-aspect-ratio: 21/10) 210vh, 100vw" decoding="async" alt=""></div>
      <div class="titlebar" data-tauri-drag-region>
        <button type="button" class="title-search" data-action="global-search" title="${tx('Search a setting')} (Ctrl+K)">
          ${icons.search}<span>${tx('Search a setting')}</span><kbd>Ctrl+K</kbd>
        </button>
        <span class="title-center" id="title-center" data-tauri-drag-region>Krypt</span>
        <div class="win-controls" role="group" aria-label="${tx('Window controls')}">
          <button type="button" class="win-btn" data-action="win-min" title="${tx('Minimize')}" aria-label="${tx('Minimize window')}">${icons.winMin}</button>
          <button type="button" class="win-btn" id="win-max-btn" data-action="win-max" title="${tx('Maximize')}" aria-label="${tx('Maximize window')}">${icons.winMax}</button>
          <button type="button" class="win-btn close" data-action="win-close" title="${tx('Close')}" aria-label="${tx('Close window')}">${icons.winClose}</button>
        </div>
      </div>

      <div class="shell">
        <aside class="rail" aria-label="${tx('Launcher navigation')}">
          <div class="wordmark" data-tauri-drag-region aria-label="Krypt ${tx('by M&M Dev')}">
            <span class="wordmark-name" data-tauri-drag-region>${KRYPT_MARK}Krypt</span>
            <span class="wordmark-by" data-tauri-drag-region>${tx('by M&M Dev')}</span>
          </div>
          <div class="profile-chip-slot" id="profile-chip-slot"></div>
          <nav class="rail-nav" role="tablist" aria-orientation="vertical" aria-label="${tx('Primary views')}">
            ${NAV.map(
              (item, index) => `${index === 0 || NAV[index - 1].group !== item.group ? `<span class="nav-group" role="presentation">${tx(item.group)}</span>` : ''}
              <button type="button" class="nav-item" id="tab-${item.tabs[0]}" role="tab"
                data-tab="${item.tabs[0]}" data-nav="${item.tabs.join(' ')}" title="${tx(item.label)}" aria-controls="pane" aria-selected="${item.tabs.includes(tab)}">
                ${item.icon}
                <span class="nav-label">${tx(item.label)}</span>
                <span class="nav-meta">
                  ${item.tabs.includes('Runtimes') ? '<span class="nav-pill" id="nav-badge-runtimes" hidden>0</span>' : ''}
                  ${item.tabs.includes('Setup') ? '<span class="nav-pill" id="nav-badge-setup" hidden>0</span>' : ''}
                  ${item.tabs.includes('Console') ? '<span class="dot live" id="nav-dot-console" hidden></span>' : ''}
                </span>
              </button>`,
            ).join('')}
          </nav>
          <div class="rail-footer">
            <div class="lh-card" aria-hidden="true" style="background-image:url('${heroScene}')"><span>Leonida</span></div>
            <button type="button" class="rail-update-btn" id="rail-update-btn" data-action="check-update" title="${tx('Check for updates (GitHub, mirror git.gtahub.st)')}">
              <span class="rail-update-ver">v0.2.0</span>
              <span class="rail-update-label">${tx('Check updates')}</span>
            </button>
          </div>
        </aside>

        <div class="workspace">
          <main class="canvas" id="canvas">
            <div class="canvas-inner">
              <header class="page-head">
                <h1 class="page-title" id="topbar-title">${tx('Play')}</h1>
                <p class="page-meta" id="topbar-meta"></p>
              </header>
              <div class="update-banner" id="update-banner" role="region" aria-label="${tx('Krypt update')}" hidden></div>
              <div class="notice" id="notice" role="status" hidden></div>
              <div id="pane" role="tabpanel"></div>
            </div>
          </main>
        </div>
      </div>

      <footer class="actionbar">
        <button type="button" class="foot-status" data-action="rail-status" title="${tx('Show details')}">
          <span class="dot" id="rail-status-dot"></span>
          <span class="rail-status-text" id="rail-status-text" aria-live="polite">${tx('Initializing…')}</span>
          <span class="live-chip" id="topbar-live-chip" hidden>
            <span class="dot live"></span>
            <span class="live-chip-label" id="topbar-live-label"></span>
          </span>
        </button>
        <span class="lh-foot-spacer"></span>
        <button type="button" class="lh-foot-link" data-action="open-link" data-link="discord" title="${tx('Join the Krypt server on Discord')}" aria-label="${tx('Join Discord')}">${LH_ICONS.discord}</button>
        <button type="button" class="btn text" data-process="shaders" disabled>
          ${icons.shaders}<span>${tx('Prepare Shaders')}</span>
        </button>
        <button type="button" class="btn primary btn-launch" id="topbar-launch" data-action="topbar-launch">
          ${icons.play}<span>${tx('Play')}</span>
        </button>
        <span class="lh-sign" aria-hidden="true">Leonida</span>
      </footer>
    </div>

    <div class="drawer-backdrop" id="drawer-backdrop"></div>
    <aside class="palette-drawer" id="palette-drawer" role="dialog" aria-modal="true" aria-label="${tx('Palette Studio')}" aria-hidden="true">
      <div class="drawer-head">
        <span class="drawer-head-title">${icons.palette}<span>${tx('Palette Studio')}</span></span>
        <button type="button" class="btn sm icon-only ghost" data-action="close-palette" aria-label="${tx('Close Palette Studio')}">${icons.close}</button>
      </div>
      <div class="drawer-body" id="palette-drawer-body"></div>
      <div class="drawer-foot">
        <button type="button" class="btn sm" id="palette-reset-btn" data-action="palette-reset">${tx('Reset')}</button>
        <button type="button" class="btn sm primary" data-action="palette-copy">${icons.copy}<span>${tx('Copy CSS Tokens')}</span></button>
      </div>
    </aside>`
}

async function changeLanguage(value: string): Promise<void> {
  const revision = updateRevision
  const scroll = el('canvas')?.scrollTop ?? 0
  const preference = await setLanguage(value, boot.systemLanguage)
  if (!preference || revision !== updateRevision) return
  config.language = preference
  void resendPresence()
  saveFlashText = ''
  if (notice && !notice.error) notice = undefined
  paletteOpen = false
  mountShell()
  renderPane()
  renderNotice()
  updateSetupBadge()
  void syncWindowMaxState()
  const canvas = el('canvas')
  if (canvas) canvas.scrollTop = scroll
  el('launcher-language')?.focus({ preventScroll: true })
  void saveConfig().catch(() => { /* saveConfig already reports errors. */ })
}

async function main(): Promise<void> {
  boot = await invoke<Bootstrap>('bootstrap')
  document.documentElement.classList.toggle('glass', !!boot.glass)
  config = boot.config
  firstRunPending = !!boot.firstRun
  await setLanguage(config.language, boot.systemLanguage).catch(() => setLanguage('en', null))
  mountShell()
  definitions = new Map(boot.definitions.map(def => [def.key, def]))

  await Promise.all([
    listen<ProcessStatus>('process-status', ({ payload }) => {
      const wasActive = !!process?.active
      process = payload
      if (tab === 'Mods' && wasActive !== process.active) renderPane()
      if (tab === 'Saves' && wasActive && !process.active) void loadSaveLibrary(savesContext().dataDir, () => tab === 'Saves' && renderPane())
      if (process.active && !wasActive) resetLiveMetrics(process.kind)
      if (process.kind === 'play' && process.active !== wasActive) void syncPresence(process.active ? 'playing' : 'launcher')
      // Starting the game finishes the guided setup; the shader step redraws as it runs.
      if (firstRunPending && process.kind === 'play' && process.active) void finishFirstRun()
      else if (firstRunPending && tab === 'Play' && wasActive !== process.active) renderPane()
      if (quickPlay && process.kind === 'play' && wasActive && !process.active) {
        quickPlay = false
        // Quick play: close when the game ends well, show the launcher when it failed.
        void invoke(process.failed ? 'show_main_window' : 'quit_launcher')
      }
      if (!process.active) {
        stopping = false
        if (process.kind === 'shaders') {
          shaderResult = { interrupted: process.cancelled || process.failed }
          const play = playAfterShaders && !shaderResult.interrupted
          playAfterShaders = false
          if (play) window.setTimeout(() => void launchProcess('play'), 0)
        }
        telemetry.startedAt = null
        if (process.failed && process.message) {
          const refined = refineFailureNotice(process)
          if (process.kind === 'play') {
            lastFailure = refined.text
            refined.actions = [...refined.actions,
              { label: 'Copy report', action: 'copy-diagnostics' },
              { label: 'Report issue', action: 'report-issue' }]
          }
          setNotice(refined.text, true, refined.actions)
        } else {
          setNotice(process.message, process.failed)
        }
        if (process.kind === 'play') void refreshSettings()
        runQueuedInstall()
      }
      updateChrome()
    }),
    listen<LogLine[]>('process-log', ({ payload }) => {
      const ts = formatTimestamp()
      const currentKind = process?.kind
      const stamped: StoredLogLine[] = payload.map(line => {
        ingestLogMetrics(line)
        const looksShader =
          currentKind === 'shaders' ||
          /^(?:PROGRESS |programs\s+\d+|containers\s+\d+|DXIL\s+|replaced\s+\d+)/i.test(line.text.trim())
        return {
          ...line,
          category: looksShader ? 'shaders' : 'game',
          timestamp: ts,
        }
      })
      logLines.push(...stamped)
      if (logLines.length > MAX_LOG_LINES) {
        logLines.splice(0, logLines.length - MAX_LOG_LINES)
      }
      updateConsoleFilterCounts()
      if (tab === 'Console') appendConsoleLines(stamped)
    }),
    listen<RuntimeProgress>('runtime-progress', ({ payload }) => {
      runtimeProgress = payload
      updateTopbarLiveChip()
      drawRuntimeProgress()
    }),
    listen<UpdateProgress>('update-progress', ({ payload }) => {
      updateProgress = payload
      drawUpdateUi()
    }),
  ])

  // One look for everyone: the Krypt theme. The old theme picker is gone, so a
  // theme chosen in an older build goes back to Krypt's own.
  if (detectActivePreset(config.theme) !== 'ember' || hasCustomTokenOverrides(config.theme)) {
    config.theme = buildThemeForPreset('ember')
  }
  applyThemeToDocument(config.theme)
  wireEvents()
  renderPane()
  void syncWindowMaxState()
  void applyUiScale()
  window.addEventListener('resize', () => {
    void syncWindowMaxState()
    void applyUiScale()
  })

  if (boot.notice) {
    setNotice(boot.notice + '\n' + boot.configPath, true)
  }

  void refreshReady()
  void refreshSettings()
  void refreshBindings()
  if (config.paths.larpExe) {
    void refreshRuntimes(false)
  }
  drawUpdateUi()
  window.setTimeout(() => {
    void checkForUpdates(false)
  }, 1200)

  // Keep the Play checklist visible while recommendations load in the background.
  void refreshSetup()

  if (boot.quickPlay) void startQuickPlay()

  void initDiscord(() => updateDashboard())
  void initTrophyTracking(config, () => tab === 'Trophies' && renderPane())
  void loadProfiles().then(refreshProfileChip)
  void invoke<Hardware>('hardware_info')
    .then(result => {
      hardware = result
      if (tab === 'Play') {
        updateFactsBar()
        updateQuickGraphics()
      } else if (tab === 'Settings') {
        drawSettingsTabContent()
      } else if (tab === 'Runtimes') renderPane()
      updateChrome()
      const meta = el('topbar-meta')
      if (meta && tab === 'Play') meta.textContent = getTopbarSubtitle()
    })
    .catch(error => setNotice(error, true))
}

void main().catch(error => {
  if (!el('notice')) mountShell()
  setNotice(error, true)
})
