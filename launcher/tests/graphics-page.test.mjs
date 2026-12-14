import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

// Graphics › Control center: every setting it writes must exist in the engine,
// and a technology the card cannot use must never be offered as clickable.
const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')
const settings = readFileSync(new URL('../../crates/larp-game/src/settings.rs', import.meta.url), 'utf8')
const keys = new Set([...settings.matchAll(/key: "([a-z_0-9]+)"/g)].map(m => m[1]))
const page = main.slice(main.indexOf('function renderGraphicsPage'), main.indexOf('function renderQuickGraphicsInner'))

test('advanced block only lists settings the engine exposes', () => {
  const list = page.match(/\[('[a-z_]+'(?:, '[a-z_]+')*)\]\.map\(renderFieldByKey\)/)
  assert.ok(list, 'advanced settings list not found')
  for (const key of list[1].split(', ').map(s => s.slice(1, -1))) assert.ok(keys.has(key), `unknown setting ${key}`)
})

test('technology grids and segments only write real settings', () => {
  for (const m of page.matchAll(/(?:renderGfxTechGrid|gfxSegment)\('([a-z_]+)'/g)) assert.ok(keys.has(m[1]), `unknown setting ${m[1]}`)
})

test('unusable technologies are disabled and say why', () => {
  const grid = main.slice(main.indexOf('function renderGfxTechGrid'), main.indexOf('function gfxSegment'))
  assert.match(grid, /item\.usable \? '' : ' disabled'/)
  assert.match(grid, /is-off">\$\{esc\(item\.why\)\}/)
})
