import type { CSSProperties } from 'react';

// Sticky-note colors. A sticker stores the light hex; `dark` is the color that tints it on a
// dark theme, where a pastel alone turns grey.
const STICKER_COLORS = [
  { hex: '#FFF9B1', dark: '#FACC15' }, // yellow (default)
  { hex: '#D5F692', dark: '#4ADE80' }, // green
  { hex: '#A6D3F5', dark: '#38BDF8' }, // blue
  { hex: '#F7C1D9', dark: '#F472B6' }, // pink
  { hex: '#FFD59E', dark: '#F97316' }, // orange
  { hex: '#D0BFFF', dark: '#A78BFA' }, // purple
  { hex: '#A8E6D8', dark: '#2DD4BF' }, // teal
  { hex: '#E4E4E7', dark: '#A1A1AA' }, // grey
];

export const STICKER_PALETTE = STICKER_COLORS.map((color) => color.hex);

export const DEFAULT_STICKER_COLOR = STICKER_PALETTE[0];

// The color a sticker renders with. Only a hex is honored; anything else (empty,
// or a legacy key) falls back to the default.
export function stickerColorValue(color: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(color) ? color.toUpperCase() : DEFAULT_STICKER_COLOR;
}

// The variables `.sticker-tint` in globals.css mixes with the theme's card color.
export function stickerTint(color: string): CSSProperties {
  const hex = stickerColorValue(color);
  const dark = STICKER_COLORS.find((known) => known.hex === hex)?.dark ?? hex;
  return { '--sticker': hex, '--sticker-dark': dark } as CSSProperties;
}
