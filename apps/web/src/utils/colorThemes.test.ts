import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
  PALETTES,
  colorThemeCookieValue,
  customThemeFrom,
  formatCustomTheme,
  parseColorThemeCookie,
  parseCustomTheme,
} from './colorThemes';
import { apcaContrast, customThemeVars, fromOklch, isDarkColor, lightnessOf } from './customTheme';

// The color tokens globals.css sets for a built-in palette, as hex.
function tokensOf(palette: string, dark: boolean): Record<string, string> {
  const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
  const root = palette === 'default' ? '' : `:root[data-palette='${palette}']`;
  const selector = dark ? `${root}.dark` : root || ':root';
  const start = css.indexOf(`\n${selector} {`);
  assert.ok(start >= 0, `no ${selector} in globals.css`);
  const block = css.slice(start, css.indexOf('\n}', start));
  const toHex = (color: string) => {
    const oklch = /^oklch\(([\d.]+) ([\d.]+) ([\d.]+)\)$/.exec(color);
    if (!oklch) return color;
    const [l, c, h] = oklch.slice(1).map(Number);
    return fromOklch(l, c, (h * Math.PI) / 180);
  };
  return Object.fromEntries(
    [...block.matchAll(/(--[\w-]+): ([^;]+);/g)].map((m) => [m[1], toHex(m[2])]),
  );
}

const BUILT_IN = PALETTES.filter((palette) => palette !== 'custom');

describe('custom theme colors', () => {
  // Backgrounds and accents from both ends of the scale, including an accent that
  // matches the background and mid-grey that sits on the light/dark boundary.
  const backgrounds = ['#ffffff', '#000000', '#777777', '#101012', '#f6f2ee', '#3a0d4d'];
  const accents = ['#5e6ad2', '#ffff00', '#000000', '#ffffff', '#777777', '#e5484d'];

  // The APCA targets of DESIGN.md.
  it('keeps text, buttons and the focus ring readable on any colors', () => {
    for (const background of backgrounds)
      for (const accent of accents)
        for (const contrast of [0, 30, 100]) {
          const v = customThemeVars({ accent, background, contrast });
          const lc = (text: string, bg: string) => apcaContrast(v[text] ?? text, v[bg]);
          const at = `${accent} on ${background} at ${contrast}`;
          for (const surface of ['--background', '--sidebar', '--popover', '--kanban-column'])
            assert.ok(lc('--foreground', surface) >= 75, `${at}: text on ${surface}`);
          const dark = isDarkColor(background);
          for (const surface of ['--card', '--muted', '--accent', '--kanban-column']) {
            assert.ok(
              lc('--muted-foreground', surface) >= (dark ? 60 : 70),
              `${at}: muted on ${surface}`,
            );
            assert.ok(
              lc('--subtle-foreground', surface) >= (dark ? 46 : 64),
              `${at}: subtle on ${surface}`,
            );
          }
          assert.ok(lc('--primary-foreground', '--primary') >= 75, `${at}: button label`);
          assert.ok(lc('--ring', '--background') >= 30, `${at}: focus ring`);
          for (const surface of ['--background', '--card', '--popover'])
            assert.ok(lc('--destructive', surface) >= 45, `${at}: red text on ${surface}`);
          assert.ok(lc('#ffffff', '--destructive') >= 45, `${at}: red button label`);
          for (const surface of ['--kanban-card', '--kanban-column-wip-destructive'])
            assert.ok(
              lc('--destructive-text', surface) >= 60,
              `${at}: small red text on ${surface}`,
            );
          assert.ok(lc('--warning', '--kanban-column-wip-warning') >= 60, `${at}: WIP warning`);
          assert.notEqual(v['--card'], v['--background'], `${at}: card on the page`);
          assert.notEqual(v['--kanban-card-hover'], v['--kanban-card'], `${at}: card hover`);
        }
  });

  it('takes light or dark from the background', () => {
    assert.equal(isDarkColor('#101012'), true);
    assert.equal(isDarkColor('#f6f2ee'), false);
  });
});

describe('built-in palettes', () => {
  // The least Lc of each text level in DESIGN.md, on light and on dark.
  const levels: [string, number, number][] = [
    ['--foreground', 75, 75],
    ['--muted-foreground', 65, 55],
    ['--subtle-foreground', 60, 42],
  ];

  it('keep the three text levels readable on every surface', () => {
    for (const palette of BUILT_IN)
      for (const dark of [false, true]) {
        const tokens = tokensOf(palette, dark);
        for (const [text, light, onDark] of levels)
          for (const surface of ['--background', '--kanban-card', '--kanban-column', '--sidebar']) {
            const lc = apcaContrast(tokens[text], tokens[surface]);
            assert.ok(
              lc >= (dark ? onDark : light),
              `${palette} ${dark ? 'dark' : 'light'}: ${text} on ${surface} is ${lc.toFixed(1)}`,
            );
          }
      }
  });

  it('lift a board card off its column', () => {
    for (const palette of BUILT_IN)
      for (const dark of [false, true]) {
        const tokens = tokensOf(palette, dark);
        const step = lightnessOf(tokens['--kanban-card']) - lightnessOf(tokens['--kanban-column']);
        assert.ok(step >= 0.045, `${palette} ${dark ? 'dark' : 'light'}: ${step.toFixed(3)}`);
      }
  });
});

describe('highlights', () => {
  // A highlight and a surface it is drawn on, with the least OKLCH lightness between them.
  const highlights: [string, string, number][] = [
    ['--accent', '--popover', 0.04],
    ['--accent', '--card', 0.04],
    ['--accent', '--background', 0.03],
    ['--muted', '--popover', 0.025],
    ['--muted', '--card', 0.025],
    ['--sidebar-accent', '--sidebar', 0.03],
    ['--kanban-card-hover', '--kanban-card', 0.02],
  ];
  const assertVisible = (tokens: Record<string, string>, at: string) => {
    for (const [highlight, surface, min] of highlights) {
      const gap = Math.abs(lightnessOf(tokens[highlight]) - lightnessOf(tokens[surface])).toFixed(
        3,
      );
      assert.ok(Number(gap) >= min, `${at}: ${highlight} on ${surface} is ${gap}`);
    }
  };

  it('show in every built-in palette', () => {
    for (const palette of BUILT_IN) {
      assertVisible(tokensOf(palette, false), `${palette} light`);
      assertVisible(tokensOf(palette, true), `${palette} dark`);
    }
  });

  it('show in a custom theme on any background', () => {
    for (const background of ['#ffffff', '#f6f2ee', '#777777', '#3a0d4d', '#2e3440', '#000000'])
      for (const contrast of [0, 100])
        assertVisible(
          customThemeVars({ accent: '#5e6ad2', background, contrast }),
          `${background} at ${contrast}`,
        );
  });
});

describe('custom theme text', () => {
  it('reads back what copy writes', () => {
    const theme = customThemeFrom('nord', true);
    assert.deepEqual(parseCustomTheme(formatCustomTheme(theme)), theme);
  });

  it('refuses anything that is not three valid values', () => {
    assert.equal(parseCustomTheme('not json'), null);
    assert.equal(parseCustomTheme('null'), null);
    assert.equal(parseCustomTheme('{"accent":"red;}","background":"#101012","contrast":30}'), null);
    assert.equal(
      parseCustomTheme('{"accent":"#5e6ad2","background":"#101012","contrast":101}'),
      null,
    );
  });
});

describe('color theme cookie', () => {
  it('round-trips a palette and a custom theme', () => {
    const custom = { accent: '#5e6ad2', background: '#101012', contrast: 30 };
    assert.deepEqual(parseColorThemeCookie(colorThemeCookieValue('nord', custom)), {
      palette: 'nord',
      custom: null,
    });
    assert.deepEqual(parseColorThemeCookie(colorThemeCookieValue('custom', custom)), {
      palette: 'custom',
      custom,
    });
  });

  it('falls back to the default palette for an unknown value', () => {
    for (const value of [undefined, '', 'custom', 'sepia', 'custom-zzzzzz-101012-30'])
      assert.deepEqual(parseColorThemeCookie(value), { palette: 'default', custom: null });
  });
});
