import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')

test('the launcher never starts a runtime download on its own', () => {
  assert.doesNotMatch(main, /maybeAutoInstallRuntimes|autoRuntimeInstall/)
  // Every install goes through installRuntimeIds, which asks first; only the
  // queue (already confirmed while the game ran) skips the question.
  const direct = [...main.matchAll(/invoke<Package\[\]>\('install_runtimes'/g)]
  assert.equal(direct.length, 2, 'install_runtimes is called only from installRuntimeIds and the import path')
  const skips = [...main.matchAll(/installRuntimeIds\([^)]*,\s*true\)/g)].map(m => m[0])
  assert.deepEqual(skips, ['installRuntimeIds(ids, true)'])
  assert.match(main, /if \(!confirmed\) \{[\s\S]{0,300}confirmDownload\(/)
})
