// Trophy notification: a console-style card that slides in at the top right,
// with an optional short sound made in the browser (no audio file shipped).
import { t } from './i18n'
import { type Grade, trophyIcon } from './trophies'
import { esc } from './ui'

export interface ToastTrophy {
  id: string
  name: string
  grade: Grade
  gamerscore: number
  category: string
}

const queue: { trophy: ToastTrophy; sound: boolean; simulated: boolean }[] = []
let showing = false

const GRADE: Record<Grade, string> = { platinum: 'Platinum', gold: 'Gold', silver: 'Silver', bronze: 'Bronze' }

/** A short chime: two or three notes, brighter for rarer grades. */
export function chime(grade: Grade): void {
  try {
    const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = new AudioCtx()
    const notes =
      grade === 'platinum' ? [784, 988, 1175, 1568] : grade === 'gold' ? [659, 880, 1175] : grade === 'silver' ? [659, 988] : [587, 880]
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.value = freq
      const start = ctx.currentTime + i * 0.09
      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.exponentialRampToValueAtTime(0.18, start + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.45)
      osc.connect(gain).connect(ctx.destination)
      osc.start(start)
      osc.stop(start + 0.5)
    })
    setTimeout(() => void ctx.close(), 1200)
  } catch {
    // No audio device: the card still shows.
  }
}

export function showTrophyToast(trophy: ToastTrophy, sound: boolean, simulated = false): void {
  queue.push({ trophy, sound, simulated })
  if (!showing) next()
}

function next(): void {
  const item = queue.shift()
  if (!item) {
    showing = false
    return
  }
  showing = true
  const { trophy, sound, simulated } = item
  const card = document.createElement('div')
  card.className = `trophy-toast grade-${trophy.grade}`
  card.setAttribute('role', 'status')
  card.innerHTML = `
    ${trophyIcon(trophy.category, trophy.grade, 52)}
    <div class="trophy-toast-text">
      <span class="trophy-toast-kicker">${esc(simulated ? t('Simulation · trophy unlocked') : t('Trophy unlocked'))}</span>
      <span class="trophy-toast-name">${esc(trophy.name)}</span>
      <span class="trophy-toast-grade">${esc(t(GRADE[trophy.grade]))}${trophy.grade === 'platinum' ? '' : ` · ${trophy.gamerscore}G`}</span>
    </div>`
  document.body.append(card)
  if (sound) chime(trophy.grade)
  requestAnimationFrame(() => card.classList.add('is-in'))
  setTimeout(() => {
    card.classList.remove('is-in')
    setTimeout(() => {
      card.remove()
      next()
    }, 400)
  }, trophy.grade === 'platinum' ? 6500 : 4800)
}
