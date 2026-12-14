// "Performance in game" card on the home page. Every number comes from the
// lines krypt.exe writes while the game runs (larp_gpu::host every 5 s):
//   "118.0 fps, 8.5 ms/frame ..."                      -> FPS and frame time
//   "times between presents ... 99th 10.9, ..."        -> 1 % low (1000 / 99th)
//   "card memory summary ... card_mb=8123 budget_mb=11175" -> video memory
// Nothing is estimated: a value the game has not reported yet shows "—".
import { t } from './i18n'
import { esc } from './ui'

const KEEP = 60 // samples kept for the curve: 5 minutes at one every 5 s

export interface PerfState {
  fps: number[]
  frameMs: number | null
  low1: number | null
  vramMb: number | null
  budgetMb: number | null
}

export const perf: PerfState = { fps: [], frameMs: null, low1: null, vramMb: null, budgetMb: null }

/** Starts a new session: the curve and numbers belong to one play session. */
export function resetPerf(): void {
  perf.fps = []
  perf.frameMs = null
  perf.low1 = null
  perf.vramMb = null
  perf.budgetMb = null
}

/** Reads one log line; true when something shown changed. */
export function ingestPerf(text: string): boolean {
  const rate = /(\d+(?:\.\d+)?) fps, (\d+(?:\.\d+)?) ms\/frame/.exec(text)
  if (rate) {
    perf.fps.push(Number(rate[1]))
    if (perf.fps.length > KEEP) perf.fps.shift()
    perf.frameMs = Number(rate[2])
    return true
  }
  const pacing = /times between presents.*?99th (\d+(?:\.\d+)?)/.exec(text)
  if (pacing) {
    const p99 = Number(pacing[1])
    perf.low1 = p99 > 0 ? 1000 / p99 : null
    return true
  }
  const memory = /card memory summary.*?card_mb=(\d+).*?budget_mb=(\d+)/.exec(text)
  if (memory) {
    perf.vramMb = Number(memory[1])
    perf.budgetMb = Number(memory[2])
    return true
  }
  return false
}

const tx = (source: string, ...args: (string | number)[]) => esc(t(source, ...args))

function curve(samples: number[]): string {
  if (samples.length < 2) return ''
  const max = Math.max(...samples, 30) * 1.1
  const step = 200 / (samples.length - 1)
  const points = samples.map((v, i) => `${(i * step).toFixed(1)} ${(60 - (v / max) * 56).toFixed(1)}`)
  const line = 'M' + points.join(' L')
  return `<svg class="perf-curve" viewBox="0 0 200 60" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id="perf-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#ff3fa4" stop-opacity=".45"/><stop offset="1" stop-color="#ff3fa4" stop-opacity="0"/></linearGradient></defs>
    <path d="${line} L200 60 L0 60Z" fill="url(#perf-fill)"/>
    <path d="${line}" fill="none" stroke="#ff6ec7" stroke-width="2" vector-effect="non-scaling-stroke"/>
  </svg>`
}

const TREND = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 17l6-6 4 4 8-8"/></svg>'

/** The card's inside. `playing` says whether the game runs now. */
export function renderPerfInner(playing: boolean, locale: string): string {
  const last = perf.fps.at(-1)
  const num = (v: number, digits = 0) => v.toLocaleString(locale, { maximumFractionDigits: digits, minimumFractionDigits: digits })
  const live = playing
    ? `<span class="neo-live">● ${tx('live')}</span>`
    : perf.fps.length
      ? `<span class="neo-muted">${tx('last session')}</span>`
      : ''
  if (last == null) {
    return `<div class="neo-card-head"><span class="lh-head">${TREND}${tx('Performance in game')}</span>${live}</div>
      <p class="neo-empty">${playing ? tx('Waiting for the first numbers from the game…') : tx('Start the game: your frame rate shows up here while you play.')}</p>`
  }
  const vram =
    perf.vramMb != null && perf.budgetMb
      ? `<span>${tx('Video memory')}</span><div class="neo-bar"><i style="width:${Math.min(100, Math.round((perf.vramMb / perf.budgetMb) * 100))}%"></i></div><span>${esc(num(perf.vramMb / 1024, 1))} ${tx('GB')}</span>`
      : ''
  return `<div class="neo-card-head"><span class="lh-head">${TREND}${tx('Performance in game')}</span>${live}</div>
    <div class="neo-perf">
      <div>
        <div class="neo-fps">${esc(num(last))}<small>FPS</small></div>
        <div class="neo-lows">${perf.low1 != null ? tx('1% low: {0} FPS', num(perf.low1)) + '<br>' : ''}${perf.frameMs != null ? tx('Frame time: {0} ms', num(perf.frameMs, 1)) : ''}</div>
      </div>
      ${curve(perf.fps)}
    </div>
    ${vram ? `<div class="neo-bars">${vram}</div>` : ''}`
}
