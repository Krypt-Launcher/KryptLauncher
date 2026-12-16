// VRAM fit estimator, checked against VODKA 0.7.6's shared GPU cases.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import test from 'node:test'

registerHooks({
  resolve(specifier, context, next) {
    return next(specifier === './controls' || specifier === './i18n' || specifier === './ui' ? specifier + '.ts' : specifier, context)
  },
})
const { evaluateConfigFit, gpuArch, trimEdits } = await import('../src/budget.ts')
const cases = JSON.parse(readFileSync(new URL('budget-cases.json', import.meta.url)))
const config = (launch = {}) => ({
  launch: { console: 'series-s', resolution: 'default', dlssPreset: 'default', dlssInt8: 'off', ...launch },
  paths: { dataDir: 'data' },
})

for (const c of cases) {
  test('VRAM fit - ' + c.name, () => {
    const hw = { gpu: c.gpu, vendorId: c.arch === 'unknown' ? null : undefined, vramBytes: c.gb * 2 ** 30 }
    if (['turing', 'ampere', 'ada', 'blackwell'].includes(c.arch)) hw.vendorId = 0x10de
    const fit = evaluateConfigFit(hw, config(c.launch), c.settings)
    assert.equal(gpuArch(c.gpu), c.arch, c.gpu)
    assert.equal(fit.verdict, c.verdict)
    assert.equal(fit.estimated_gb, c.estimate)
    assert.equal(fit.budget_gb, c.budget)
    assert.deepEqual(fit.flagged_controls, c.flagged)
    assert.deepEqual(fit.trim_actions.map(a => a.key), c.trim)
  })
}

test('Trim to fit can be undone exactly', () => {
  const cfg = config({ dlssPreset: 'M' })
  const { apply, undo } = trimEdits(cfg, { ray_reconstruction: 'on' }, [
    { key: 'ray_reconstruction', value: 'off' }, { key: 'dlssPreset', value: 'default' },
  ])
  assert.deepEqual(apply, { launch: { dlssPreset: 'default' }, settings: { ray_reconstruction: 'off' } })
  assert.deepEqual(undo, { launch: { dlssPreset: 'M' }, settings: { ray_reconstruction: 'on' } })
})
