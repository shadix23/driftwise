import type React from 'react';
// Подписи и цвета режима «Теплица». Цвета только из CSS-переменных index.css.
import type { GhClass, GhCrop, VentMode } from '../engine/greenhouse/types.ts';
import type { ActionKind } from '../engine/greenhouse/climate.ts';
import type { ProductCat } from '../engine/greenhouse/bees.ts';

// Теплица наследует токены приложения (палитра «Ночная смена», index.css): своей палитры нет.
// Зелёный = «в цель», коралл = «мимо, снос». Очаги ледяным контуром, ульи и поток холодно-серые.
export const GH_HIT = 'var(--color-leaf)';
export const GH_MISS = 'var(--color-plume)';
export const GH_THEME = { backgroundColor: 'var(--color-bg)' } as React.CSSProperties;

export const GH_CLASS: Record<GhClass, { label: string; color: string }> = {
  botrytis: { label: 'Серая гниль', color: 'var(--color-necrosis)' },
  mildew: { label: 'Мучнистая роса', color: 'var(--color-necrosis)' },
  whitefly: { label: 'Белокрылка', color: 'var(--color-necrosis)' },
  blight: { label: 'Фитофтороз', color: 'var(--color-necrosis)' },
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

export const PRODUCT_LABEL: Record<ProductCat, { short: string; long: string }> = {
  compatible: { short: 'Совместим', long: 'Совместим со шмелями' },
  close: { short: 'Закрыть', long: 'Закрыть летки' },
  remove: { short: 'Вынести', long: 'Вынести ульи' },
  incompatible: { short: 'Нельзя', long: 'Нельзя при шмелях' },
};
