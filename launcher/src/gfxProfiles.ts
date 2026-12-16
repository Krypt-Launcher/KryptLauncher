// Graphics profiles: Performance, Balanced, Quality and Ultra, worked out for
// the player's card and for what the game build exposes
// (crates/larp-game/src/settings.rs). A profile is a list of real settings:
// game settings written to settings.ini and launch options written to the
// launcher config. After applying, the backend reads both files back
// (`apply_graphics_profile`, src-tauri/src/gfx_profiles.rs) and the UI only
// shows as applied what it found there.
import type { Hardware } from './types'
import { vendor } from './runtimePlan'

export type GfxProfileId = 'performance' | 'balanced' | 'quality' | 'ultra'

export const GFX_PROFILE_IDS: GfxProfileId[] = ['performance', 'balanced', 'quality', 'ultra']

export const GFX_PROFILE_TEXT: Record<GfxProfileId, { label: string; hint: string }> = {
  performance: { label: 'Performance', hint: 'FPS and stability' },
  balanced: { label: 'Balanced', hint: 'Quality + FPS' },
  quality: { label: 'Quality', hint: 'Sharper image' },
  ultra: { label: 'Ultra', hint: 'The most detail' },
}

/**
 * Quality settings the game reads but whose effect on PC is not measured yet
 * (`Page::Untested`). Ultra sets them only when the player opts in; every
 * other profile gives them back to the game (default). Reflections are left
 * out: a crash was reported after changing them.
 */
export const EXPERIMENTAL_KEYS = [
  'directional_shadow_quality',
  'local_shadow_quality',
  'lighting_quality',
  'volumetrics_quality',
  'water_quality',
  'particle_quality',
  'tree_quality',
  'decal_quality',
  'rt_directional_shadows',
  'rt_local_shadows',
] as const

export interface GfxContext {
  hardware?: Hardware
  /** Settings the build exposes (definitions keys), to never write another one. */
  available: Set<string>
  /** Ultra also raises the experimental settings. */
  experimental: boolean
}

export interface GfxPlan {
  /** settings.ini values. `default` gives the setting back to the game. */
  settings: Record<string, string>
  /** Launch options (launcher config). */
  launch: { console?: string }
  /** Upscaler and frame generator the plan uses, for runtime checks. */
  upscaler: 'dlss' | 'fsr' | 'xess'
  generator: 'dlss' | 'fsr' | 'xess' | null
}

/** RTX generation from the GPU name: 20, 30, 40, 50… or null when not an RTX card. */
function rtxSeries(gpu: string | null | undefined): number | null {
  const match = /RTX\s*(?:PRO\s*)?(\d{2})\d{2}/i.exec(gpu ?? '')
  if (match) return Number(match[1])
  return /RTX/i.test(gpu ?? '') ? 0 : null
}

/** Video memory in GiB, 0 when unknown. */
function vramGb(hardware?: Hardware): number {
  return (hardware?.vramBytes ?? 0) / 2 ** 30
}

/** Same rule as `pcsetup::recommended_preset`: Series S under 11 GB of video memory. */
function maxConsole(hardware?: Hardware): 'series-s' | 'series-x' {
  const gb = vramGb(hardware)
  return gb > 0 && gb < 11 ? 'series-s' : 'series-x'
}

/** Profile suggested for this PC: Performance under 8 GB of video memory. */
export function recommendedGfxProfile(hardware?: Hardware): GfxProfileId {
  const gb = vramGb(hardware)
  return gb > 0 && gb < 7.5 ? 'performance' : 'balanced'
}

export function gfxPlan(id: GfxProfileId, context: GfxContext): GfxPlan {
  const { hardware } = context
  const kind = vendor(hardware)
  const series = kind === 'nvidia' ? rtxSeries(hardware?.gpu) : null
  const rtx = series !== null
  const arc = kind === 'intel' && /\barc\b/i.test(hardware?.gpu ?? '')
  const upscaler = rtx ? 'dlss' : arc ? 'xess' : 'fsr'
  // DLSS frame generation runs natively on RTX 40 and 50; older RTX cards
  // need the MFG-Unlocker, so they use FSR's, which runs on every card.
  const generator = rtx && (series ?? 0) >= 40 ? 'dlss' : arc ? 'xess' : 'fsr'
  const gb = vramGb(hardware)
  const top = maxConsole(hardware)
  const texture = gb > 0 && gb < 7 ? '2 levels down' : gb > 0 && gb < 8 ? '1 level down' : 'full'
  const nvidia = kind === 'nvidia'

  const base = {
    upscaler,
    frame_generator: generator,
    reflex: nvidia ? 'on' : undefined,
    ray_reconstruction: rtx ? 'off' : undefined,
  }
  let settings: Record<string, string | undefined>
  let console: string
  switch (id) {
    case 'performance':
      console = 'series-s'
      settings = {
        ...base,
        upscaler_mode: 'performance',
        frame_generation: '2x',
        reflex: nvidia ? 'boost' : undefined,
        texture_detail: gb > 0 && gb < 8 ? (gb < 7 ? '2 levels down' : '1 level down') : 'full',
        draw_scale: '80%',
        // VODKA 0.7.6 Performance: lighter crowds and traffic, no depth of field.
        crowd_density: '65%',
        traffic_density: '65%',
        motion_blur: 'off',
        depth_of_field: 'off',
      }
      break
    case 'balanced':
      console = 'series-s'
      settings = {
        ...base,
        upscaler_mode: 'balanced',
        frame_generation: '2x',
        texture_detail: texture,
        draw_scale: '100%',
        crowd_density: '100%',
        traffic_density: '100%',
        motion_blur: 'default',
        depth_of_field: 'default',
      }
      break
    case 'quality':
      console = top
      settings = {
        ...base,
        upscaler_mode: 'quality',
        // Generated frames add latency: kept for cards that do it natively.
        frame_generation: generator === 'dlss' ? '2x' : 'off',
        texture_detail: texture,
        draw_scale: '100%',
        ray_reconstruction: rtx ? 'on' : undefined,
        crowd_density: '100%',
        traffic_density: '100%',
        motion_blur: 'default',
        depth_of_field: 'default',
      }
      break
    case 'ultra':
      console = top
      settings = {
        ...base,
        upscaler_mode: 'native',
        frame_generation: '2x',
        texture_detail: texture,
        draw_scale: gb > 0 && gb < 11 ? '100%' : '125%',
        ray_reconstruction: rtx ? 'on' : undefined,
        crowd_density: '100%',
        traffic_density: '100%',
        motion_blur: 'default',
        depth_of_field: 'default',
      }
      break
  }
  for (const key of EXPERIMENTAL_KEYS) {
    settings[key] = id === 'ultra' && context.experimental ? 'ultra' : 'default'
  }
  const out: Record<string, string> = {}
  for (const [key, value] of Object.entries(settings)) {
    if (value !== undefined && context.available.has(key)) out[key] = value
  }
  return {
    settings: out,
    launch: { console },
    upscaler,
    generator: out.frame_generation && out.frame_generation !== 'off' ? generator : null,
  }
}

/**
 * The profile the current values match, or null (custom). Only the settings
 * a profile writes are compared; the experimental ones match either way so
 * that Ultra stays recognised with or without them.
 */
export function matchingGfxProfile(
  values: (key: string) => string,
  launchConsole: string,
  context: Omit<GfxContext, 'experimental'>,
): GfxProfileId | null {
  for (const id of GFX_PROFILE_IDS) {
    const plan = gfxPlan(id, { ...context, experimental: false })
    if (plan.launch.console && plan.launch.console !== launchConsole) continue
    const same = Object.entries(plan.settings).every(([key, value]) =>
      (EXPERIMENTAL_KEYS as readonly string[]).includes(key) ? true : values(key) === value,
    )
    if (same) return id
  }
  return null
}

/** One line of the “what will change” list. */
export interface GfxChange {
  key: string
  from: string
  to: string
  launch: boolean
}

export function gfxChanges(
  plan: GfxPlan,
  values: (key: string) => string,
  launchConsole: string,
): GfxChange[] {
  const out: GfxChange[] = []
  for (const [key, to] of Object.entries(plan.settings)) {
    const from = values(key)
    if (from !== to) out.push({ key, from, to, launch: false })
  }
  if (plan.launch.console && plan.launch.console !== launchConsole) {
    out.push({ key: 'console', from: launchConsole, to: plan.launch.console, launch: true })
  }
  return out
}

/** What the backend found after applying, one entry per setting. */
export interface GfxCheck {
  key: string
  wanted: string
  found: string | null
  ok: boolean
  error: string | null
}
