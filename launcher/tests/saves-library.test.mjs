import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const saves = readFileSync(new URL('../src/saves.ts', import.meta.url), 'utf8')
const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')
const rust = readFileSync(new URL('../src-tauri/src/main.rs', import.meta.url), 'utf8')

test('every save library command the page calls is registered', () => {
  const called = new Set([...saves.matchAll(/invoke(?:<[^>]+>)?\('([a-z_]+)'/g)].map(m => m[1]))
  assert.ok(called.size >= 7)
  for (const cmd of called) assert.match(rust, new RegExp(`\\r?\\n\\s+${cmd},\\r?\\n`), `${cmd} not registered`)
})

test('installing asks first and never runs while the game is open', () => {
  const install = saves.slice(saves.indexOf('async function install'), saves.indexOf('export async function runSavesAction'))
  assert.ok(install.indexOf('confirmDialog(') < install.indexOf("invoke<Installed>('save_library_install'"))
  assert.match(main, /locked: !!process\?\.active/)
  assert.match(rust, /Close the game before changing saves\./)
})

test('Saves is a Maintenance tab', () => {
  assert.match(main, /label: 'Maintenance'[^\n]*tabs: \['Setup', 'Saves', 'Console'\]/)
})
