import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'

registerHooks({
  resolve(specifier, context, next) {
    return next(specifier.startsWith('./') && !specifier.endsWith('.ts') ? specifier + '.ts' : specifier, context)
  },
})
const { gfxPlan, matchingGfxProfile, gfxChanges, recommendedGfxProfile, EXPERIMENTAL_KEYS, GFX_PROFILE_IDS } =
  await import('../src/gfxProfiles.ts')

const GiB = 2 ** 30
const settingsSource = (await import('node:fs')).readFileSync(new URL('../../crates/larp-game/src/settings.rs', import.meta.url), 'utf8')
// Every key the engine exposes, with its choices, read from the source.
const choices = new Map()
for (const m of settingsSource.matchAll(/key: "([a-z_0-9]+)",[\s\S]*?choices: (&\[[\s\S]*?\]|[A-Z_]+|degrees!\[[\s\S]*?\])/g)) choices.set(m[1], m[2])
const consts = new Map([...settingsSource.matchAll(/const ([A-Z_]+): &\[Choice\] = (&\[[\s\S]*?\]);/g)].map(m => [m[1], m[2]]))
for (const m of settingsSource.matchAll(/untested\("([a-z_0-9]+)",[^\n]*?, (QUALITY|SWITCH|&\[[^\]]*\]),/g)) choices.set(m[1], m[2])
const available = new Set(choices.keys())
const rtx4070 = { gpu: 'NVIDIA GeForce RTX 4070', vendorId: 0x10de, vramBytes: 12 * GiB, logicalCores: 16, os: '' }
const rtx3060 = { gpu: 'NVIDIA GeForce RTX 3060 Laptop GPU', vendorId: 0x10de, vramBytes: 6 * GiB, logicalCores: 16, os: '' }
const rx6700 = { gpu: 'AMD Radeon RX 6700 XT', vendorId: 0x1002, vramBytes: 12 * GiB, logicalCores: 12, os: '' }
const arc = { gpu: 'Intel(R) Arc(TM) A770', vendorId: 0x8086, vramBytes: 16 * GiB, logicalCores: 12, os: '' }

test('profiles only write settings and values the build exposes', () => {
  for (const hardware of [rtx4070, rtx3060, rx6700, arc, undefined]) {
    for (const id of GFX_PROFILE_IDS) {
      for (const experimental of [false, true]) {
        const plan = gfxPlan(id, { hardware, available, experimental })
        for (const [key, value] of Object.entries(plan.settings)) {
          assert.ok(available.has(key), key)
          if (value === 'default') continue
          const list = consts.get(choices.get(key)) ?? choices.get(key)
          const known = [...list.matchAll(/c\("([^"]+)"/g)].map(m => m[1])
          assert.ok(known.includes(value), `${id} ${key}=${value} not in ${known}`)
        }
      }
    }
  }
})

test('profiles follow the card: technologies it lacks are never written', () => {
  assert.equal(gfxPlan('balanced', { hardware: rtx4070, available, experimental: false }).settings.upscaler, 'dlss')
  assert.equal(gfxPlan('balanced', { hardware: rtx4070, available, experimental: false }).settings.frame_generator, 'dlss')
  // RTX 30: DLSS upscaling, FSR frame generation (DLSS FG needs RTX 40+).
  assert.equal(gfxPlan('balanced', { hardware: rtx3060, available, experimental: false }).settings.frame_generator, 'fsr')
  const amd = gfxPlan('ultra', { hardware: rx6700, available, experimental: false }).settings
  assert.equal(amd.upscaler, 'fsr')
  assert.equal(amd.reflex, undefined)
  assert.equal(amd.ray_reconstruction, undefined)
  assert.equal(gfxPlan('quality', { hardware: arc, available, experimental: false }).settings.upscaler, 'xess')
  // Under 11 GB of video memory the console profile stays Series S.
  assert.equal(gfxPlan('ultra', { hardware: rtx3060, available, experimental: false }).launch.console, 'series-s')
  assert.equal(gfxPlan('ultra', { hardware: rtx4070, available, experimental: false }).launch.console, 'series-x')
  assert.equal(gfxPlan('performance', { hardware: rtx3060, available, experimental: false }).settings.texture_detail, '2 levels down')
  assert.equal(recommendedGfxProfile(rtx3060), 'performance')
  assert.equal(recommendedGfxProfile(rtx4070), 'balanced')
})

test('profiles differ from each other and from a fresh install', () => {
  const plans = GFX_PROFILE_IDS.map(id => JSON.stringify(gfxPlan(id, { hardware: rtx4070, available, experimental: false })))
  assert.equal(new Set(plans).size, plans.length)
  const fresh = () => 'default'
  for (const id of GFX_PROFILE_IDS) {
    const plan = gfxPlan(id, { hardware: rtx4070, available, experimental: false })
    assert.ok(gfxChanges(plan, fresh, 'series-s').length >= 4, id)
  }
})

test('experimental settings move only with Ultra and the opt-in', () => {
  const on = gfxPlan('ultra', { hardware: rtx4070, available, experimental: true }).settings
  const off = gfxPlan('ultra', { hardware: rtx4070, available, experimental: false }).settings
  const perf = gfxPlan('performance', { hardware: rtx4070, available, experimental: true }).settings
  for (const key of EXPERIMENTAL_KEYS) {
    assert.equal(on[key], 'ultra')
    assert.equal(off[key], 'default')
    assert.equal(perf[key], 'default')
  }
  assert.ok(!EXPERIMENTAL_KEYS.includes('reflection_quality'))
})

test('the applied profile is recognised from the values read back', () => {
  for (const id of GFX_PROFILE_IDS) {
    for (const experimental of [false, true]) {
      const plan = gfxPlan(id, { hardware: rtx4070, available, experimental })
      const read = key => plan.settings[key] ?? 'default'
      assert.equal(matchingGfxProfile(read, plan.launch.console, { hardware: rtx4070, available }), id)
    }
  }
  assert.equal(matchingGfxProfile(() => 'default', 'series-s', { hardware: rtx4070, available }), null)
})
