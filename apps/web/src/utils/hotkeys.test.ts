import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyOverrides,
  bindable,
  comboFromEvent,
  DEFAULT_COMBOS,
  formatCombo,
  matchesCombo,
} from './hotkeys';

function press(key: string, code: string, modifiers: Partial<KeyboardEvent> = {}) {
  return {
    key,
    code,
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    ...modifiers,
  };
}

describe('matchesCombo', () => {
  it('reads the place of the key on a layout with no Latin letters', () => {
    assert.ok(matchesCombo(press('л', 'KeyK', { metaKey: true }), 'mod+k'));
    assert.ok(matchesCombo(press('т', 'KeyN'), 'n'));
    assert.ok(matchesCombo(press('ى', 'KeyN'), 'n'));
    assert.ok(matchesCombo(press('۲', 'Digit2'), '2'));
  });

  it('reads the top row of a French keyboard as digits', () => {
    assert.ok(matchesCombo(press('&', 'Digit1'), '1'));
    assert.ok(matchesCombo(press("'", 'Digit4'), '4'));
  });

  it('keeps the letters and signs a Latin layout types', () => {
    // AZERTY: A is on the Q key. Dvorak: the comma is on the W key.
    assert.ok(matchesCombo(press('a', 'KeyQ', { ctrlKey: true }), 'mod+a'));
    assert.ok(!matchesCombo(press('a', 'KeyQ', { ctrlKey: true }), 'mod+q'));
    assert.ok(!matchesCombo(press(',', 'KeyW'), 'w'));
  });

  it('still compares the modifiers', () => {
    assert.ok(!matchesCombo(press('л', 'KeyK'), 'mod+k'));
    assert.ok(!matchesCombo(press('!', 'Digit1', { shiftKey: true }), '1'));
  });

  it('matches a named key', () => {
    assert.ok(matchesCombo(press('Escape', 'Escape'), 'escape'));
  });
});

describe('comboFromEvent', () => {
  it('records a letter of any layout by its key', () => {
    assert.equal(comboFromEvent(press('П', 'KeyG', { shiftKey: true })), 'shift+g');
  });

  it('refuses a modifier alone and a key with no letter or digit', () => {
    assert.equal(comboFromEvent(press('Shift', 'ShiftLeft', { shiftKey: true })), null);
    assert.equal(comboFromEvent(press('ж', 'Semicolon')), null);
  });
});

describe('formatCombo', () => {
  it('isolates the combination from the text direction around it', () => {
    assert.equal(formatCombo('mod+k', true), '\u2066⌘K\u2069');
    assert.equal(formatCombo('mod+shift+k', false), '\u2066Ctrl+Shift+K\u2069');
  });
});

describe('bindable', () => {
  it('gives a global shortcut only a combination with ⌘/Ctrl', () => {
    assert.ok(!bindable({ scope: 'global' }, 'p'));
    assert.ok(!bindable({ scope: 'global' }, 'shift+p'));
    assert.ok(!bindable({ scope: 'global' }, 'alt+p'));
    assert.ok(!bindable({ scope: 'global' }, 'mod+alt+p'));
    assert.ok(bindable({ scope: 'global' }, 'mod+p'));
    assert.ok(bindable({ scope: 'global' }, 'mod+shift+p'));
  });

  it('gives an app shortcut a plain key', () => {
    assert.ok(bindable({ scope: 'app' }, 'p'));
  });
});

describe('applyOverrides', () => {
  it('keeps the palette shortcut when an override would make it a plain key', () => {
    const combos = applyOverrides(DEFAULT_COMBOS, { 'palette.toggle': 'p', 'issue.new': 'm' });
    assert.equal(combos['palette.toggle'], DEFAULT_COMBOS['palette.toggle']);
    assert.equal(combos['issue.new'], 'm');
  });

  it('takes a palette shortcut with a modifier', () => {
    const combos = applyOverrides(DEFAULT_COMBOS, { 'palette.toggle': 'mod+shift+p' });
    assert.equal(combos['palette.toggle'], 'mod+shift+p');
  });
});
