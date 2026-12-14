// The trophy popup the launcher shows over the game, top right, while the
// launcher is not in front (src-tauri/src/trophies/popup.rs). The window is
// transparent, click-through and never takes focus; Rust closes it once
// every trophy has been shown. Everything it needs comes in the URL, so the
// page needs no IPC.
import './trophy-popup.css'
import tile from './assets/leonida.jpg?url'
import { setLanguage, t } from './i18n'

interface PopupTrophy {
  name: string
}

const LEAVE_MS = 350

const CUP = `<svg class="kt-cup" viewBox="0 0 64 76" aria-hidden="true"><defs>
  <linearGradient id="kt-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4e9ff"/><stop offset=".45" stop-color="#b48cff"/><stop offset=".75" stop-color="#7a4fd6"/><stop offset="1" stop-color="#e2c8ff"/></linearGradient>
  <linearGradient id="kt-h" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".9"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
  <path d="M14 6h36v14c0 13-8 23-18 25C22 43 14 33 14 20z" fill="url(#kt-g)"/>
  <path d="M14 10H5c0 12 6 19 13 21M50 10h9c0 12-6 19-13 21" fill="none" stroke="url(#kt-g)" stroke-width="4" stroke-linecap="round"/>
  <path d="M28 45h8v10h-8z" fill="url(#kt-g)"/><path d="M18 58h28l3 10H15z" fill="url(#kt-g)"/>
  <path d="M20 9c0 10 3 19 8 23" fill="none" stroke="url(#kt-h)" stroke-width="3" stroke-linecap="round"/>
</svg>`

// A palm frond, faint behind the text.
const PALM = `<svg class="kt-palm" viewBox="0 0 100 100" aria-hidden="true"><g fill="none" stroke="#ffb4ee" stroke-width="1.6">
  <path d="M95 5 C70 20 50 40 20 95"/>
  <path d="M80 14 l-16 -8 M72 22 l-18 -6 M64 31 l-19 -3 M56 41 l-19 0 M48 52 l-18 3 M40 63 l-16 6 M82 13 l4 -10 M74 21 l8 -12 M66 30 l11 -12 M58 40 l13 -11 M50 51 l14 -10 M42 62 l14 -8"/>
</g></svg>`

function banner(trophy: PopupTrophy): HTMLElement {
  const pop = document.createElement('div')
  pop.className = 'kt-pop'
  pop.innerHTML = `${PALM}<div class="kt-tile" aria-hidden="true"></div>${CUP}
    <div class="kt-text"><span class="kt-title"></span><span class="kt-name"></span></div>`
  pop.querySelector<HTMLElement>('.kt-tile')!.style.backgroundImage = `url("${tile}")`
  pop.querySelector('.kt-title')!.textContent = t('Trophy unlocked!')
  pop.querySelector('.kt-name')!.textContent = trophy.name
  return pop
}

function parse(params: URLSearchParams): PopupTrophy[] {
  try {
    const list: unknown = JSON.parse(params.get('trophies') ?? '[]')
    if (!Array.isArray(list)) return []
    return list
      .filter((item): item is PopupTrophy => typeof item?.name === 'string')
      .map(item => ({ name: item.name }))
  } catch {
    return []
  }
}

async function run(): Promise<void> {
  const params = new URLSearchParams(location.search)
  await setLanguage(params.get('lang') ?? 'auto', params.get('system'))
  const each = Math.max(1000, Number(params.get('ms')) || 6000)
  const root = document.getElementById('popup')!
  for (const trophy of parse(params)) {
    const pop = banner(trophy)
    root.replaceChildren(pop)
    await new Promise(done => setTimeout(done, each - LEAVE_MS))
    pop.classList.add('leaving')
    await new Promise(done => setTimeout(done, LEAVE_MS))
  }
  root.replaceChildren()
}

void run()
