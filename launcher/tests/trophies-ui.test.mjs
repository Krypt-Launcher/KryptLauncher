import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')
const trophies = readFileSync(new URL('../src/trophies.ts', import.meta.url), 'utf8')
const css = readFileSync(new URL('../src/trophies.css', import.meta.url), 'utf8')

test('trophies live in Mods & Extensions, not in Monitoring', () => {
  assert.match(main, /label: 'Mods & Extensions'[^\n]*tabs: \['Mods', 'Cheats', 'Trophies'\]/)
  assert.doesNotMatch(main, /label: 'Monitoring'[^\n]*'Trophies'/)
})

test('each grade has its own medal look', () => {
  for (const grade of ['silver', 'gold', 'platinum']) assert.match(css, new RegExp(`\\.trophy-medal\\.grade-${grade} \\{`))
  assert.match(css, /\.trophy-medal \{[\s\S]*?--rim:/) // bronze is the default
})

test('rows show condition, grade, rarity and state', () => {
  const row = trophies.slice(trophies.indexOf('function row('), trophies.indexOf('/** Filled in by the Trophy Hunter'))
  for (const part of ['trophy-cond', 'trophy-grade', 'trophy-rarity', 'trophy-state', 'trophyMedal(']) assert.ok(row.includes(part), part)
})

test('the unlock shine respects reduced motion and only plays for new unlocks', () => {
  assert.match(css, /prefers-reduced-motion: reduce[\s\S]*is-new[\s\S]*animation: none/)
  assert.match(trophies, /isFresh = \(id: string\) => !!before && unlockedNow\.has\(id\) && !before\.has\(id\)/)
})
