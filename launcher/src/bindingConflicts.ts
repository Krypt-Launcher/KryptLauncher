// Keys bound to two actions that can fire in the same situation.
// From VODKA 0.7.6 launcher/src/pages/settings/bindings.ts (skuza, GPL-3.0-or-later).
import type { Bindings } from './types'

// The launcher groups by control type. Runtime dispatch in gameinput/mnk.rs
// instead depends on the seat, aiming, swimming, menus and stick overrides.
const onFoot = ['foot', 'aim']
const movement = [...onFoot, 'swim', 'vehicle', 'boat', 'aircraft']
const driving = ['vehicle', 'boat']
const gameplay = [...onFoot, ...driving]
const navigation = [...gameplay, 'menu']
export const actionContexts: Record<string, string[]> = {
  MoveUp: movement, MoveDown: movement, MoveLeft: movement, MoveRight: movement,
  Sprint: onFoot, RT: movement, LT: onFoot, A: [...onFoot, 'menu'], B: navigation,
  X: ['foot', 'boat'], Y: movement, LB: gameplay, RB: gameplay, LS: onFoot, RS: gameplay,
  Menu: [...movement, 'menu'], View: movement, DpadUp: navigation, DpadDown: navigation,
  DpadLeft: navigation, DpadRight: navigation,
  Headlights: driving, QuickThrow: onFoot, SwitchShoulder: ['aim'], Dive: ['swim'], VehicleAim: driving,
  Horn: driving, Handbrake: ['vehicle'], AircraftYawLeft: ['aircraft'], AircraftYawRight: ['aircraft'],
  AircraftPitchForward: ['aircraft'], AircraftPitchBack: ['aircraft'], AircraftGear: ['aircraft'],
  Focus: gameplay, RightStickMouse: ['stick'], LookUp: ['stick'], LookDown: ['stick'], LookLeft: ['stick'], LookRight: ['stick'],
}

// The backend canonicalizes spelling but preserves hexadecimal virtual keys.
// A generic modifier overlaps either side. Left and right remain independent.
const virtualKeys: Record<string, number> = {
  Mouse1: 1, Mouse2: 2, Mouse3: 4, Mouse4: 5, Mouse5: 6, Backspace: 8, Tab: 9, Enter: 13,
  Shift: 16, Ctrl: 17, Alt: 18, CapsLock: 20, Esc: 27, Space: 32, PageUp: 33, PageDown: 34,
  End: 35, Home: 36, Left: 37, Up: 38, Right: 39, Down: 40, Insert: 45, Delete: 46,
  LShift: 160, RShift: 161, LCtrl: 162, RCtrl: 163, LAlt: 164, RAlt: 165,
}

function codes(token: string): (number | string)[] {
  if (/^F\d+$/.test(token)) return [111 + Number(token.slice(1))]
  if (/^Num\d$/.test(token)) return [96 + Number(token.slice(3))]
  if (token.length === 1) return [token.toUpperCase().charCodeAt(0)]
  const vk = /^0x/i.test(token) ? Number(token) : virtualKeys[token]
  if (vk >= 16 && vk <= 18) return [160 + (vk - 16) * 2, 161 + (vk - 16) * 2]
  return [vk ?? token]
}

export type BindingConflict = { index: number; others: string[] }

export function bindingConflicts(keys: Bindings['keys'], single: string[]): Map<string, BindingConflict[]> {
  const result = new Map<string, BindingConflict[]>()
  const slots = Object.entries(keys).flatMap(([action, list]) =>
    (single.includes(action) ? list.slice(0, 1) : list).map((token, index) => ({
      action, index, keys: codes(token), contexts: actionContexts[action] ?? [],
    })))
  for (const slot of slots) {
    const others = slots.filter(other => other.action !== slot.action &&
      slot.keys.some(code => other.keys.includes(code)) &&
      slot.contexts.some(ctx => other.contexts.includes(ctx)))
    if (!others.length) continue
    const conflicts = result.get(slot.action) ?? []
    conflicts.push({ index: slot.index, others: [...new Set(others.map(o => o.action))] })
    result.set(slot.action, conflicts)
  }
  return result
}
