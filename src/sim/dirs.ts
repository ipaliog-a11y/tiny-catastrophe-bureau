/** Grid directions. +y is south, toward the clerk and the camera. */

export type Dir = 0 | 1 | 2 | 3;

export const DIR_N: Dir = 0;
export const DIR_E: Dir = 1;
export const DIR_S: Dir = 2;
export const DIR_W: Dir = 3;

export interface DirInfo {
  x: number;
  y: number;
  name: string;
  /** Spoken against the fixed desk: window, lamp, clerk, cabinet. */
  phrase: string;
  arrow: string;
}

export const DIRS: readonly DirInfo[] = [
  { x: 0, y: -1, name: 'north', phrase: 'toward the window', arrow: '▲' },
  { x: 1, y: 0, name: 'east', phrase: 'toward the lamp', arrow: '▶' },
  { x: 0, y: 1, name: 'south', phrase: 'toward you', arrow: '▼' },
  { x: -1, y: 0, name: 'west', phrase: 'toward the cabinet', arrow: '◀' },
];

export function isDir(value: number): value is Dir {
  return value === 0 || value === 1 || value === 2 || value === 3;
}

export function turnCw(dir: Dir): Dir {
  return ((dir + 1) % 4) as Dir;
}

export function turnCcw(dir: Dir): Dir {
  return ((dir + 3) % 4) as Dir;
}

/** A clockwise ramp whose exit is `rot` accepts travel from the previous cardinal. */
export function rampEntry(exit: Dir): Dir {
  return turnCcw(exit);
}
