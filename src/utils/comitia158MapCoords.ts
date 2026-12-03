import type { CircleRecord } from '../types';

export interface BlockCoord {
  x: number; // 0..100 (%)
  y: number; // 0..100 (%)
}

/**
 * Measured island-center coordinates (%) for COMITIA158 East 1-2-3 map (あ〜ろ).
 */
export const COMITIA158_EAST123_BLOCKS: Record<string, BlockCoord> = {
  // Lower band (y = 52)
  あ: { x: 7.8, y: 52 },
  い: { x: 11.0, y: 52 },
  う: { x: 14.5, y: 52 },
  え: { x: 18.4, y: 52 },
  お: { x: 22.3, y: 52 },
  か: { x: 25.6, y: 52 },
  き: { x: 29.0, y: 52 },
  く: { x: 32.0, y: 52 },
  け: { x: 36.8, y: 52 },
  こ: { x: 39.8, y: 52 },
  さ: { x: 43.4, y: 52 },
  し: { x: 47.3, y: 52 },
  す: { x: 52.0, y: 52 },
  せ: { x: 68.2, y: 52 },
  そ: { x: 71.3, y: 52 },
  た: { x: 74.8, y: 52 },
  ち: { x: 78.8, y: 52 },
  つ: { x: 82.6, y: 52 },
  て: { x: 86.0, y: 52 },
  と: { x: 89.3, y: 52 },
  な: { x: 92.4, y: 52 },

  // Upper band (y = 27)
  に: { x: 7.8, y: 27 },
  ぬ: { x: 11.0, y: 27 },
  ね: { x: 14.5, y: 27 },
  の: { x: 18.4, y: 27 },
  は: { x: 22.3, y: 27 },
  ひ: { x: 25.6, y: 27 },
  ふ: { x: 29.0, y: 27 },
  へ: { x: 32.0, y: 27 },
  ほ: { x: 36.8, y: 27 },
  ま: { x: 39.8, y: 27 },
  み: { x: 43.4, y: 27 },
  む: { x: 47.3, y: 27 },
  め: { x: 52.0, y: 27 },
  も: { x: 68.2, y: 27 },
  や: { x: 71.3, y: 27 },
  ゆ: { x: 74.8, y: 27 },
  よ: { x: 78.8, y: 27 },
  ら: { x: 82.6, y: 27 },
  り: { x: 86.0, y: 27 },
  る: { x: 89.3, y: 27 },
  れ: { x: 92.4, y: 27 },

  // Wall block
  ろ: { x: 3.5, y: 35 },
};

/**
 * Measured island-center coordinates (%) for COMITIA158 East 7-8 map (A〜Y).
 */
export const COMITIA158_EAST78_BLOCKS: Record<string, BlockCoord> = {
  // Bottom row (y = 75)
  A: { x: 6.2, y: 75 },
  B: { x: 11.7, y: 75 },
  C: { x: 14.8, y: 75 },

  // Row 2 (y = 56)
  D: { x: 6.2, y: 56 },
  E: { x: 11.7, y: 56 },
  F: { x: 14.8, y: 56 },
  G: { x: 19.3, y: 56 },
  H: { x: 22.5, y: 56 },
  I: { x: 27.0, y: 56 },

  // Row 3 (y = 35, P/Q = 31)
  J: { x: 6.2, y: 35 },
  K: { x: 11.7, y: 35 },
  L: { x: 14.8, y: 35 },
  M: { x: 19.3, y: 35 },
  N: { x: 22.5, y: 35 },
  O: { x: 27.0, y: 35 },
  P: { x: 32.2, y: 31 },
  Q: { x: 35.3, y: 31 },

  // Top row (y = 16)
  R: { x: 6.2, y: 16 },
  S: { x: 11.7, y: 16 },
  T: { x: 14.8, y: 16 },
  U: { x: 19.3, y: 16 },
  V: { x: 22.5, y: 16 },
  W: { x: 27.0, y: 16 },
  X: { x: 32.2, y: 16 },
  Y: { x: 35.3, y: 16 },
};

export type Comitia158HallPreset = 'east123' | 'east78';

function normalizeBlockKey(rawBlock: string): string {
  const s = rawBlock
    .trim()
    .replace(/[Ａ-Ｚａ-ｚ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
  if (/^[a-zA-Z]$/.test(s)) return s.toUpperCase();
  return s;
}

/**
 * Computes auto-placement pin updates for unpinned circles matching the selected COMITIA158 hall preset.
 * Applies a small vertical spread when multiple circles share the same block so pins remain distinguishable.
 */
export function computeComitia158AutoPins(
  circles: CircleRecord[],
  mapId: string,
  preset: Comitia158HallPreset,
  overwriteExisting = false
): { id: string; mapId: string; mapX: number; mapY: number }[] {
  const table = preset === 'east123' ? COMITIA158_EAST123_BLOCKS : COMITIA158_EAST78_BLOCKS;
  const perBlockCount = new Map<string, number>();
  const updates: { id: string; mapId: string; mapX: number; mapY: number }[] = [];

  for (const c of circles) {
    if (!overwriteExisting && c.mapId && c.mapX !== undefined && c.mapY !== undefined) {
      continue;
    }
    const key = normalizeBlockKey(c.block);
    const base = table[key];
    if (!base) continue;

    const idx = perBlockCount.get(key) ?? 0;
    perBlockCount.set(key, idx + 1);

    // Slight vertical/horizontal spread for multiple circles in the same block
    const offsetY = idx === 0 ? 0 : (idx % 2 === 1 ? -1 : 1) * Math.ceil(idx / 2) * 1.8;
    const offsetX = idx === 0 ? 0 : (idx % 3 === 1 ? -0.6 : idx % 3 === 2 ? 0.6 : 0);

    updates.push({
      id: c.id,
      mapId,
      mapX: Math.min(98, Math.max(2, Number((base.x + offsetX).toFixed(2)))),
      mapY: Math.min(96, Math.max(4, Number((base.y + offsetY).toFixed(2)))),
    });
  }

  return updates;
}
