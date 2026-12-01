// Подписи и цвета режима «Теплица». Цвета только из CSS-переменных index.css.
import type { GhClass, GhCrop, VentMode } from '../engine/greenhouse/types.ts';
import type { ActionKind } from '../engine/greenhouse/climate.ts';
import type { Product } from '../engine/greenhouse/bees.ts';

export const GH_CLASS: Record<GhClass, { label: string; color: string }> = {
  botrytis: { label: 'Серая гниль', color: 'var(--color-necrosis)' },
  mildew: { label: 'Мучнистая роса', color: 'var(--color-mildew)' },
  whitefly: { label: 'Белокрылка', color: 'var(--color-weed)' },
  blight: { label: 'Фитофтороз', color: 'var(--color-rust)' },
};

export const MODE_LABEL: Record<VentMode, string> = { off: 'Выкл', haf: 'Вентиляторы', vent: 'Форточки' };

export const CROP_LABEL: Record<GhCrop, string> = { tomato: 'Томат', cucumber: 'Огурец', pepper: 'Перец' };

export const PRODUCT_SHORT: Record<Product, string> = { bio: 'Био', selective: 'Селективный', contact: 'Контактный' };

export const ACTION_COLOR: Record<ActionKind, string> = {
  dehumid: 'var(--color-water)',
  cool: 'var(--color-plume)',
  heat: 'var(--color-rust)',
  light: 'var(--color-pollen)',
};

export const ru = (x: number, d = 1) => x.toFixed(d).replace('.', ',');
