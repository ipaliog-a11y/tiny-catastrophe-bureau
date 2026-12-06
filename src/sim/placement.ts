import { isDir } from './dirs.ts';
import { PROP_ORDER, type Level, type Placement, type PropKind } from './types.ts';

export function cellKey(x: number, y: number): string {
  return `${x},${y}`;
}

export function occupiedCells(level: Level): Map<string, string> {
  const cells = new Map<string, string>();
  cells.set(cellKey(level.crank.x, level.crank.y), 'crank');
  for (const fixture of level.fixtures) cells.set(cellKey(fixture.x, fixture.y), fixture.id);
  for (const block of level.blocks) cells.set(cellKey(block.x, block.y), block.kind);
  return cells;
}

export function inGrid(level: Level, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < level.cols && y < level.rows;
}

export function canPlace(level: Level, x: number, y: number, placements: readonly Placement[], ignoreId?: string): boolean {
  if (!inGrid(level, x, y)) return false;
  if (occupiedCells(level).has(cellKey(x, y))) return false;
  return !placements.some((p) => p.x === x && p.y === y && p.id !== ignoreId);
}

export function countKind(placements: readonly Placement[], kind: PropKind): number {
  let n = 0;
  for (const p of placements) if (p.kind === kind) n += 1;
  return n;
}

export function validatePlacements(level: Level, placements: readonly Placement[]): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  const counts: Record<PropKind, number> = {
    domino: 0,
    carbon: 0,
    ramp: 0,
    marble: 0,
    fan: 0,
    plane: 0,
    teeter: 0,
  };
  const fixed = occupiedCells(level);
  for (const placement of placements) {
    if (!PROP_ORDER.includes(placement.kind)) errors.push(`unknown prop ${placement.kind}`);
    if (!isDir(placement.dir)) errors.push(`${placement.id} has a bad facing`);
    if (!inGrid(level, placement.x, placement.y)) {
      errors.push(`${placement.id} is off the blotter`);
      continue;
    }
    const key = cellKey(placement.x, placement.y);
    if (fixed.has(key)) errors.push(`${placement.id} sits on ${fixed.get(key)}`);
    if (seen.has(key)) errors.push(`two props on ${key}`);
    seen.add(key);
    counts[placement.kind] += 1;
  }
  for (const kind of PROP_ORDER) {
    if (counts[kind] > level.inventory[kind]) {
      errors.push(`too many ${kind} props (${counts[kind]} > ${level.inventory[kind]})`);
    }
  }
  return errors;
}
