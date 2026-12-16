import assert from 'node:assert/strict'
import test from 'node:test'
import { bindingConflicts } from '../src/bindingConflicts.ts'

// bindings.rs defaults (VODKA 0.7.6, kept by Krypt).
const defaults = {
  MoveUp: ['W'], MoveDown: ['S'], MoveLeft: ['A'], MoveRight: ['D'], Sprint: [],
  RT: ['Mouse1'], LT: ['Mouse2'], A: ['Shift', 'Enter'], B: ['R', 'Backspace'],
  X: ['Space', 'X'], Y: ['F'], LB: ['Tab'], RB: ['Q', 'Mouse5'], LS: ['Ctrl'], RS: ['C', 'Mouse3'],
  Menu: ['Esc'], View: ['V'], DpadUp: ['Up'], DpadDown: ['Down'], DpadLeft: ['Left'], DpadRight: ['E', 'Right'],
  Headlights: ['H'], QuickThrow: ['G'], SwitchShoulder: ['X'], Dive: ['Ctrl'], VehicleAim: ['Mouse2'],
  Horn: ['N'], Handbrake: ['Space'], AircraftYawLeft: ['Q'], AircraftYawRight: ['E'],
  AircraftPitchForward: ['Shift'], AircraftPitchBack: ['Ctrl'], AircraftGear: ['G'], Focus: ['CapsLock', 'Mouse4'],
  RightStickMouse: ['Alt'], LookUp: ['I'], LookDown: ['K'], LookLeft: ['J'], LookRight: ['L'],
}

test('the default layout has no shared keys in the same situation', () => {
  assert.equal(bindingConflicts(defaults, ['Sprint']).size, 0)
})

test('a key shared on foot is reported on both actions, with the slot to clear', () => {
  const keys = { ...defaults, Y: ['F'], QuickThrow: ['G', 'F'] }
  const conflicts = bindingConflicts(keys, [])
  assert.deepEqual(conflicts.get('QuickThrow'), [{ index: 1, others: ['Y'] }])
  assert.deepEqual(conflicts.get('Y'), [{ index: 0, others: ['QuickThrow'] }])
  // Generic Shift overlaps LShift; different situations never conflict.
  const shift = bindingConflicts({ A: ['Shift'], Sprint: ['LShift'] }, [])
  assert.ok(shift.has('A') && shift.has('Sprint'))
  assert.equal(bindingConflicts({ Handbrake: ['Space'], Dive: ['Space'] }, []).size, 0)
})
