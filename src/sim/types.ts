import type { Dir } from './dirs.ts';

export type PropKind = 'domino' | 'carbon' | 'ramp' | 'marble' | 'fan' | 'plane' | 'teeter';

export type FixtureKind =
  | 'crank'
  | 'inkwell'
  | 'stamp'
  | 'bell'
  | 'drawer'
  | 'tray'
  | 'folder'
  | 'cat';

export type BlockKind = 'weight' | 'books' | 'inbox' | 'stapler' | 'fern' | 'ledgers';

export type Impulse = 'nudge' | 'roll' | 'gust' | 'flight' | 'heave';

export interface Placement {
  id: string;
  kind: PropKind;
  x: number;
  y: number;
  dir: Dir;
}

export interface Fixture {
  id: string;
  kind: FixtureKind;
  x: number;
  y: number;
  dir: Dir;
  accepts: readonly Impulse[];
  points: number;
  /** Primary objectives must all happen. Optional ones raise the filing. */
  objective?: 'primary' | 'optional';
  /** Re-emit the same impulse one cell onward. */
  passthrough?: boolean;
  /** Disturbing this rejects the case, even if the objectives also happened. */
  unsafe?: boolean;
  /** When activated, bat a nudge in `dir` (the office cat). */
  relay?: boolean;
  label: string;
  note: string;
}

export interface BlockCell {
  x: number;
  y: number;
  kind: BlockKind;
}

export interface BonusRule {
  id: string;
  label: string;
  points: number;
  fixture: string;
  impulse: Impulse;
}

export interface Level {
  id: string;
  code: string;
  title: string;
  difficulty: 1 | 2 | 3;
  summary: string;
  briefing: string;
  hint: string;
  cols: number;
  rows: number;
  crank: { x: number; y: number; dir: Dir };
  fixtures: readonly Fixture[];
  blocks: readonly BlockCell[];
  inventory: Record<PropKind, number>;
  bonuses: readonly BonusRule[];
  /** Full optional filings at or above this score earn a third star. */
  parScore: number;
  tutorial?: readonly { title: string; body: string; cell?: { x: number; y: number } }[];
}

export type Cue =
  | { t: number; kind: 'crank' }
  | { t: number; kind: 'fall'; id: string; dir: Dir }
  | { t: number; kind: 'split'; id: string }
  | { t: number; kind: 'roll'; id: string; x: number; y: number; dir: Dir }
  | { t: number; kind: 'fly'; id: string; x: number; y: number; dir: Dir }
  | { t: number; kind: 'blow'; id: string }
  | { t: number; kind: 'flip'; id: string; ok: boolean }
  | { t: number; kind: 'redirect'; id: string }
  | { t: number; kind: 'hit'; id: string; impulse: Impulse; fixtureKind: FixtureKind }
  | { t: number; kind: 'off'; id: string; x: number; y: number; dir: Dir }
  | { t: number; kind: 'fizzle'; x: number; y: number; impulse: Impulse };

export interface ScoreLine {
  label: string;
  points: number;
}

export interface SimResult {
  status: 'success' | 'fail';
  failReason: 'incomplete' | 'unsafe' | null;
  score: number;
  stars: 0 | 1 | 2 | 3;
  breakdown: ScoreLine[];
  activated: string[];
  activatedBy: Record<string, Impulse>;
  primaryMet: string[];
  optionalMet: string[];
  doomed: boolean;
  cues: Cue[];
  stats: {
    dominoes: number;
    marbleSteps: number;
    planeSteps: number;
    fans: number;
    teeters: number;
    carbons: number;
    ramps: number;
    beats: number;
  };
}

export const PROP_ORDER: readonly PropKind[] = [
  'domino',
  'carbon',
  'ramp',
  'marble',
  'fan',
  'plane',
  'teeter',
];

export const PROP_COPY: Record<PropKind, { name: string; blurb: string }> = {
  domino: { name: 'Domino', blurb: 'Falls the way it faces' },
  carbon: { name: 'Carbon', blurb: 'Sends the nudge two ways' },
  ramp: { name: 'Ramp', blurb: 'Turns a path clockwise' },
  marble: { name: 'Marble', blurb: 'Rolls until it strikes' },
  fan: { name: 'Fan', blurb: 'Blows light paper' },
  plane: { name: 'Plane', blurb: 'Flies where it points' },
  teeter: { name: 'Teeter', blurb: 'A firm hit flings the far end' },
};

export const BLOCK_COPY: Record<BlockKind, { label: string; note: string }> = {
  weight: { label: 'Paperweight', note: 'Heavy glass, purely decorative. It will not budge.' },
  books: { label: 'Closed ledgers', note: 'Already filed. Leave them shut.' },
  inbox: { label: 'Incoming post', note: 'Not this case.' },
  stapler: { label: 'Stapler', note: 'The stapler is not part of this filing.' },
  fern: { label: 'Desk fern', note: 'It prefers a quiet chain.' },
  ledgers: { label: 'Bound minutes', note: 'Too solemn to topple.' },
};
