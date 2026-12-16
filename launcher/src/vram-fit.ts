// VRAM fit guide (approximate VRAM use, badges, one-click Trim to fit),
// adapted from VODKA 0.7.6 vram-fit.ts (GPL-3.0-or-later) with Krypt's tokens.
import type { ConfigFit } from './budget'
import { icons } from './controls'
import { getLanguage, t } from './i18n'
import { esc } from './ui'
import './vram-fit.css'

const tx = (source: string, ...args: (string | number)[]) => esc(t(source, ...args))

function number(value: number) {
  return value.toLocaleString(getLanguage(), { maximumFractionDigits: 2 })
}

export function reasonText({ key, params }: ConfigFit['reasons'][number]): string {
  return tx(key, ...params.map(value => Number.isFinite(Number(value)) ? number(Number(value)) : value))
}

export function renderFitBar(fit: ConfigFit): string {
  if (!fit.budget_gb) return ''
  const scale = Math.max(fit.estimated_gb, fit.total_vram_gb)
  const percent = (gb: number) => 100 * gb / scale
  // Keep all contributors visible even if the estimate exceeds physical memory.
  const shade = (index: number) => '--shade:' + [78, 48, 100, 59, 90, 52, 100][index] + '%'
  const parts = fit.segments.map((part, index) =>
    `<i style="width:${percent(part.gb)}%;${shade(index)}"></i>`).join('')
  const legend = fit.segments.map((part, index) =>
    `<span style="${shade(index)}">${tx(part.labelKey)} <bdi>${number(part.gb)}</bdi></span>`).join('')
  return `<div class="fit-meter ${fit.verdict}">
    <div class="fit-summary"><strong>${tx('Approx. VRAM fit')}</strong>
      <span>${tx('{0} / {1} GB usable', number(fit.estimated_gb), number(fit.budget_gb))}</span>
    </div>
    <div class="fit-track" aria-hidden="true" style="--limit:${percent(fit.budget_gb)}%">${parts}</div>
    <div class="fit-legend">${legend}</div>
    ${fit.reasons.map(reason => `<div class="fit-reason">${reasonText(reason)}</div>`).join('')}
  </div>`
}

/** The Play page hint: over budget, offer Trim to fit; after a trim, offer Undo. */
export function renderFitHint(fit: ConfigFit, trimmed: boolean, dismissed: boolean): string {
  if (!fit.budget_gb || dismissed || (!trimmed && fit.verdict !== 'over')) return ''
  const over = fit.verdict === 'over'
  return `<div class="fit-hint${over ? ' over' : ''}">
    <span>${over ? reasonText(fit.reasons[0]) : tx('Graphics settings trimmed.')}</span>
    ${trimmed ? `<button type="button" class="link-btn" data-action="undo-fit">${tx('Undo')}</button>`
      : fit.trim_actions.length ? `<button type="button" class="link-btn" data-action="trim-fit">${tx('Trim to fit')}</button>` : ''}
    <button type="button" class="btn sm ghost icon-only" data-action="dismiss-fit" aria-label="${tx('Dismiss')}">${icons.close}</button>
  </div>`
}

export function renderFitBadges(badges: string[], flagged: boolean): string {
  return badges.map(badge => badge === 'Experimental'
    ? `<span class="badge-experimental">${tx(badge)}</span>`
    : `<span class="fit-badge${flagged ? ' flagged' : ''}">${tx(badge)}</span>`).join('')
}
