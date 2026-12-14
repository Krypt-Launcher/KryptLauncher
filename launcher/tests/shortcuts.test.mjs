import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')
const rust = readFileSync(new URL('../src-tauri/src/main.rs', import.meta.url), 'utf8')

test('every shortcut has a handler', () => {
  const section = main.slice(main.indexOf('function renderShortcutsSection'), main.indexOf('function renderAppearanceSection'))
  for (const m of section.matchAll(/data-action="([a-z-]+)"/g)) assert.ok(main.includes(`case '${m[1]}':`), m[1])
})

test('folder shortcuts call registered backend commands', () => {
  for (const cmd of ['open_game_dir', 'open_config_dir']) {
    assert.ok(main.includes(`invoke<void>('${cmd}'`), cmd)
    assert.match(rust, new RegExp(`\\r?\\n\\s+${cmd},\\r?\\n`), `${cmd} not registered`)
  }
})

test('graphics reset asks before changing anything', () => {
  const fn = main.slice(main.indexOf('async function resetGraphicsSettings'), main.indexOf('async function resetActiveSettingsTab'))
  assert.ok(fn.indexOf('confirmDialog(') < fn.indexOf('resetSettingKeys('))
  assert.match(fn, /if \(!ok\) return/)
})
