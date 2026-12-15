import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const dlss = readFileSync(new URL('../src/dlss.ts', import.meta.url), 'utf8')
const rust = readFileSync(new URL('../src-tauri/src/runtimes.rs', import.meta.url), 'utf8')
const main = readFileSync(new URL('../src-tauri/src/main.rs', import.meta.url), 'utf8')

test('the download prompt asks the server for sizes it does not pin', () => {
  assert.match(dlss, /const list = await withDownloadSizes\(packages\)/)
  assert.match(dlss, /invoke<[^>]+>\('runtime_download_sizes', \{ ids \}\)/)
  assert.match(main, /\n\s+runtime_download_sizes,\r?\n/)
  assert.match(rust, /pub fn download_sizes\(ids: &\[String\]\) -> Vec<DownloadSize>/)
})

test('an unknown size leaves its cell empty instead of saying "size unknown"', () => {
  assert.match(dlss, /pkg\.size \? downloadSize\(pkg\.size\) : ''/)
  assert.match(dlss, /if \(list\.length > 1 && total\) rows\.push/)
})
