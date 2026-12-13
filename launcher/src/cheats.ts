// Cheat codes page. Codes are entered in the game itself (phone + D-pad), so
// this page is a reference list. Only codes that two independent guides
// agree on are shown; the others are listed as not confirmed yet.
// Sources (checked 2026-12-13): purexbox.com GTA 6 cheat guide (updated
// 2026-11-23) and svg.com GTA 6 cheats list (2026-11-20).
import { t } from './i18n'
import { esc } from './ui'

type Dir = 'U' | 'D' | 'L' | 'R'

interface Cheat {
  name: string
  unlock: string
  code?: string
}

const ARROW: Record<Dir, string> = { U: '↑', D: '↓', L: '←', R: '→' }

const GROUPS: { title: string; cheats: Cheat[] }[] = [
  {
    title: 'Player',
    cheats: [
      { name: '$250,000', unlock: 'Make $250,000 from fenced goods', code: 'URDLULDR' },
      { name: 'Drunk', unlock: 'Spend $2,500 on alcohol', code: 'ULRUULRULR' },
      { name: 'Raise Heat Level', unlock: 'Lose a 3-star wanted level 25 times', code: 'LDRDUDU' },
      { name: 'Raise Wanted Level', unlock: 'Lose a 3-star wanted level 50 times', code: 'LDRDURU' },
      { name: 'Unlimited Focus', unlock: 'Finish the story', code: 'DUUDUDUDUR' },
      { name: 'Body Armor', unlock: 'Complete 100 workouts', code: 'DULUUUUUDD' },
      { name: 'No Fall Damage', unlock: 'Survive a 40 ft fall 20 times' },
      { name: 'Parachute', unlock: '50 skydives or base jumps from 300+ ft' },
      { name: 'Repair Vehicle', unlock: 'Win 10 races' },
      { name: 'Unlimited Nitrous', unlock: 'Complete 50 stunt jumps' },
    ],
  },
  {
    title: 'Weapons',
    cheats: [
      { name: 'Max Ammo', unlock: 'Win 25 bronze medals or better at shooting ranges', code: 'DURDLLUUDL' },
      { name: 'Infinite Ammo', unlock: 'Win 25 silver medals or better at shooting ranges', code: 'DURDLLUDDD' },
      { name: 'No Reload', unlock: 'Win 25 gold medals at shooting ranges', code: 'DURDLLUDDU' },
      { name: 'Attack Force', unlock: 'Defeat 100 enemies in melee', code: 'DULLRDDUD' },
      { name: 'Exploding Balls', unlock: 'Hit 20 enemies with explosive damage', code: 'DULLRDDUR' },
      { name: 'Vehicle Force', unlock: 'Take down 25 enemies with a vehicle', code: 'DULLRDLUD' },
      { name: 'All Explosive Weapons', unlock: 'Throw 100 grenades' },
      { name: 'Incendiary Ammo', unlock: 'Burn 100 enemies' },
    ],
  },
  {
    title: 'Vehicles',
    cheats: [
      { name: 'Maibatsu Boomazoom', unlock: 'Complete 5 shopping challenges', code: 'LURDLLUL' },
      { name: 'MTL Pumper', unlock: 'Discover it in the Progress menu', code: 'LURDLRRU' },
      { name: 'HVY Bulldozer', unlock: 'Discover it in the Progress menu', code: 'LURDLRRD' },
      { name: 'Hauners Rhino Tank', unlock: 'Complete all survival challenges' },
      { name: 'Hauners P-996 Lazer', unlock: 'Complete all challenges' },
    ],
  },
  {
    title: 'World and filters',
    cheats: [
      { name: 'Cycle Weather', unlock: 'Reveal the whole map', code: 'DRUDRUR' },
      { name: 'Cataclysm', unlock: 'Discover Martha’s Vamos in the Progress menu', code: 'DDURRULLRR' },
      { name: 'Dollhouse', unlock: 'Spend 8 hours with your partner', code: 'DDURRULLDR' },
      { name: 'Faded Glory', unlock: 'Rob 50 stores with your partner', code: 'DDURRULLLR' },
      { name: 'Move Time Forward', unlock: 'Find 10 collectible watches' },
    ],
  },
]

let filter = ''

const tx = (source: string, ...args: (string | number)[]) => esc(t(source, ...args))

function keys(code: string): string {
  return [...code].map(d => `<kbd class="cheat-key" aria-label="${esc(d)}">${ARROW[d as Dir]}</kbd>`).join('')
}

export function renderCheatsPane(): string {
  const query = filter.trim().toLowerCase()
  const groups = GROUPS.map(group => {
    const rows = group.cheats
      .filter(c => !query || c.name.toLowerCase().includes(query) || t(c.unlock).toLowerCase().includes(query))
      .map(
        c => `
        <div class="setting-row cheat-row">
          <div class="setting-info">
            <span class="setting-label">${esc(c.name)}</span>
            <p class="setting-desc">${tx('Unlock: {0}', t(c.unlock))}</p>
          </div>
          ${c.code ? `<span class="cheat-code" aria-label="${esc([...c.code].join(' '))}">${keys(c.code)}</span>` : `<span class="readiness-pill"><span class="dot hollow"></span><span>${tx('Not confirmed yet')}</span></span>`}
        </div>`,
      )
      .join('')
    return rows
      ? `<section class="card" aria-label="${tx(group.title)}"><div class="card-head"><span class="section-title">${tx(group.title)}</span></div>${rows}</section>`
      : ''
  }).join('')
  return `
    <div class="runtimes-stack cheats-pane">
      <section class="runtimes-header-bar">
        <div class="runtimes-summary">
          <div class="runtimes-summary-top"><span class="card-title">${tx('How to enter a cheat')}</span></div>
          <p class="runtime-detail">${tx('In game, press Up on the D-pad to open the phone, hold LB + RB, then enter the code on the D-pad. A sound and a message confirm it. Each cheat must first be unlocked by its challenge.')}</p>
          <p class="runtime-detail cheat-warning">${tx('Warning: after using a cheat you cannot save until you reload, and achievements are blocked.')}</p>
        </div>
        <input class="input cheat-search" id="cheat-search" data-cheat-search placeholder="${tx('Search a cheat')}" value="${esc(filter)}" spellcheck="false">
      </section>
      ${groups || `<div class="empty-state">${tx('No cheat matches your search.')}</div>`}
      <p class="setting-desc discord-note">${tx('Codes checked against two game guides (November 2026). Only codes both agree on are shown.')}</p>
    </div>`
}

export function handleCheatsInput(target: HTMLInputElement, rerender: () => unknown): boolean {
  if (!('cheatSearch' in target.dataset)) return false
  filter = target.value
  const start = target.selectionStart
  rerender()
  const input = document.getElementById('cheat-search') as HTMLInputElement | null
  input?.focus()
  if (input && start !== null) input.setSelectionRange(start, start)
  return true
}
