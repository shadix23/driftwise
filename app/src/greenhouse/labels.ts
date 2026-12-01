import type React from 'react';
// Подписи и цвета режима «Теплица». Цвета только из CSS-переменных index.css.
import type { GhClass, GhCrop, VentMode } from '../engine/greenhouse/types.ts';
import type { ActionKind } from '../engine/greenhouse/climate.ts';
import type { ProductCat } from '../engine/greenhouse/bees.ts';

// Палитра «Две краски» (решение после жюри 01.12): графит почти монохром, зелёный = «в цель», оранжевый = «мимо, снос».
// Очаги белым контуром, ульи и поток нейтральные. Переменные темы переопределяются только внутри режима.
export const GH_HIT = '#2FCB7E';
export const GH_MISS = '#FF6A2B';
export const GH_THEME = {
  '--color-bg': '#0A0C0B',
  '--color-surface': '#111413',
  '--color-surface-2': '#181C1A',
  '--color-night': '#0A0C0B',
  '--color-tip': '#181C1A',
  '--color-leaf': GH_HIT,
  '--color-leaf-hover': '#52D895',
  '--color-leaf-soft': 'rgba(47,203,126,0.14)',
  '--color-plume': GH_MISS,
  '--color-plume-soft': 'rgba(255,106,43,0.14)',
  '--color-rust': GH_MISS,
  '--color-rust-soft': 'rgba(255,106,43,0.16)',
  '--color-wind': '#A3AAA6',
  '--color-water': '#A3AAA6',
  '--color-pollen': '#D9DCDA',
  '--color-pollen-soft': 'rgba(255,255,255,0.05)',
  backgroundColor: 'var(--color-bg)',
} as React.CSSProperties;

export const GH_CLASS: Record<GhClass, { label: string; color: string }> = {
  botrytis: { label: 'Серая гниль', color: '#FFFFFF' },
  mildew: { label: 'Мучнистая роса', color: '#FFFFFF' },
  whitefly: { label: 'Белокрылка', color: '#FFFFFF' },
  blight: { label: 'Фитофтороз', color: '#FFFFFF' },
};

export const MODE_LABEL: Record<VentMode, string> = { off: 'Выкл', haf: 'Вентиляторы', vent: 'Форточки' };

export const CROP_LABEL: Record<GhCrop, string> = { tomato: 'Томат', cucumber: 'Огурец', pepper: 'Перец' };

export const PRODUCT_SHORT: Record<ProductCat, string> = { compatible: 'Совместим', close: 'Закрыть', remove: 'Вынести', incompatible: 'Нельзя' };

export const ACTION_COLOR: Record<ActionKind, string> = {
  dehumid: 'var(--color-ink-2)',
  cool: 'var(--color-ink-2)',
  heat: 'var(--color-ink-2)',
  light: 'var(--color-ink-2)',
};

export const ru = (x: number, d = 1) => x.toFixed(d).replace('.', ',');
