import { DIRS, rampEntry, turnCw, type Dir } from './dirs.ts';
import type {
  Cue,
  Fixture,
  Impulse,
  Level,
  Placement,
  PropKind,
  ScoreLine,
  SimResult,
} from './types.ts';

const MAX_TICK = 120;
const MAX_EVENTS = 500;
const MARBLE_RANGE = 12;
const PLANE_RANGE = 5;
const FAN_RANGE = 3;
const RAMP_REDIRECTS = 3;

type ArriveEvent = {
  kind: 'arrive';
  tick: number;
  seq: number;
  impulse: Impulse;
  x: number;
  y: number;
  dir: Dir;
  rangeLeft: number;
};

type PropEvent = {
  kind: 'fall' | 'step';
  tick: number;
  seq: number;
  id: string;
};

type SimEvent = ArriveEvent | PropEvent;

interface RuntimeProp {
  id: string;
  kind: PropKind;
  x: number;
  y: number;
  dir: Dir;
  state: 'ready' | 'armed' | 'moving' | 'spent' | 'fallen' | 'jammed' | 'off';
  steps: number;
  redirects: number;
  onGrid: boolean;
}

type Occ =
  | { type: 'prop'; prop: RuntimeProp }
  | { type: 'fixture'; fixture: Fixture }
  | { type: 'blocked' }
  | { type: 'crank' };

/**
 * Run a filing. Same level and same placements always return the same result.
 * The input objects are not mutated. There is no randomness and no clock.
 */
export function simulate(level: Level, placements: readonly Placement[]): SimResult {
  const cues: Cue[] = [];
  const grid = new Map<string, Occ>();
  const props = new Map<string, RuntimeProp>();

  const key = (x: number, y: number) => `${x},${y}`;
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < level.cols && y < level.rows;

  grid.set(key(level.crank.x, level.crank.y), { type: 'crank' });
  for (const block of level.blocks) grid.set(key(block.x, block.y), { type: 'blocked' });
  for (const fixture of level.fixtures) grid.set(key(fixture.x, fixture.y), { type: 'fixture', fixture });

  const ordered = [...placements].sort((a, b) => a.y - b.y || a.x - b.x || a.id.localeCompare(b.id));
  for (const placement of ordered) {
    if (!inside(placement.x, placement.y)) continue;
    if (placement.dir !== 0 && placement.dir !== 1 && placement.dir !== 2 && placement.dir !== 3) continue;
    const slot = key(placement.x, placement.y);
    if (grid.has(slot)) continue;
    const prop: RuntimeProp = {
      id: placement.id,
      kind: placement.kind,
      x: placement.x,
      y: placement.y,
      dir: placement.dir,
      state: 'ready',
      steps: 0,
      redirects: 0,
      onGrid: true,
    };
    props.set(prop.id, prop);
    grid.set(slot, { type: 'prop', prop });
  }

  const queue: SimEvent[] = [];
  let seq = 0;
  const schedule = (event: Omit<ArriveEvent, 'seq'> | Omit<PropEvent, 'seq'>) => {
    if (queue.length >= MAX_EVENTS) return;
    const next = { ...event, seq: seq++ } as SimEvent;
    let i = queue.length;
    while (i > 0) {
      const prev = queue[i - 1];
      if (prev.tick < next.tick || (prev.tick === next.tick && prev.seq < next.seq)) break;
      i -= 1;
    }
    queue.splice(i, 0, next);
  };

  const clearProp = (prop: RuntimeProp) => {
    if (!prop.onGrid) return;
    const slot = key(prop.x, prop.y);
    const occ = grid.get(slot);
    if (occ?.type === 'prop' && occ.prop.id === prop.id) grid.delete(slot);
    prop.onGrid = false;
  };

  const occupy = (prop: RuntimeProp, x: number, y: number) => {
    prop.x = x;
    prop.y = y;
    prop.onGrid = true;
    grid.set(key(x, y), { type: 'prop', prop });
  };

  let doomed = false;
  const activatedBy: Record<string, Impulse> = {};
  const doneFixture = new Set<string>();
  const stats = {
    dominoes: 0,
    marbleSteps: 0,
    planeSteps: 0,
    fans: 0,
    teeters: 0,
    carbons: 0,
    ramps: 0,
    beats: 0,
  };

  const affect = (x: number, y: number, impulse: Impulse, dir: Dir, tick: number, rangeLeft: number) => {
    if (!inside(x, y)) return;
    const occ = grid.get(key(x, y));
    if (!occ) {
      if (impulse === 'gust' && rangeLeft > 0) {
        const d = DIRS[dir];
        schedule({
          kind: 'arrive',
          tick: tick + 1,
          impulse: 'gust',
          x: x + d.x,
          y: y + d.y,
          dir,
          rangeLeft: rangeLeft - 1,
        });
      }
      return;
    }

    if (occ.type === 'blocked' || occ.type === 'crank') {
      cues.push({ t: tick, kind: 'fizzle', x, y, impulse });
      return;
    }

    if (occ.type === 'fixture') {
      hitFixture(occ.fixture, impulse, dir, tick);
      return;
    }

    hitProp(occ.prop, impulse, dir, tick);
  };

  const hitFixture = (fixture: Fixture, impulse: Impulse, dir: Dir, tick: number) => {
    if (!fixture.accepts.includes(impulse)) {
      cues.push({ t: tick, kind: 'fizzle', x: fixture.x, y: fixture.y, impulse });
      return;
    }
    if (doneFixture.has(fixture.id)) return;
    doneFixture.add(fixture.id);
    activatedBy[fixture.id] = impulse;
    if (fixture.unsafe) doomed = true;
    cues.push({ t: tick, kind: 'hit', id: fixture.id, impulse, fixtureKind: fixture.kind });
    if (fixture.passthrough) {
      const d = DIRS[dir];
      schedule({
        kind: 'arrive',
        tick: tick + 2,
        impulse,
        x: fixture.x + d.x,
        y: fixture.y + d.y,
        dir,
        rangeLeft: 0,
      });
    }
    if (fixture.relay) {
      const d = DIRS[fixture.dir];
      schedule({
        kind: 'arrive',
        tick: tick + 3,
        impulse: 'nudge',
        x: fixture.x + d.x,
        y: fixture.y + d.y,
        dir: fixture.dir,
        rangeLeft: 0,
      });
    }
  };

  const hitProp = (prop: RuntimeProp, impulse: Impulse, dir: Dir, tick: number) => {
    if (prop.kind === 'ramp') {
      redirectRamp(prop, impulse, dir, tick);
      return;
    }
    if (prop.state !== 'ready') {
      cues.push({ t: tick, kind: 'fizzle', x: prop.x, y: prop.y, impulse });
      return;
    }

    if (prop.kind === 'domino' && (impulse === 'nudge' || impulse === 'heave')) {
      prop.state = 'armed';
      schedule({ kind: 'fall', tick: tick + 2, id: prop.id });
      return;
    }
    if (prop.kind === 'carbon' && (impulse === 'nudge' || impulse === 'heave')) {
      prop.state = 'spent';
      stats.carbons += 1;
      cues.push({ t: tick, kind: 'split', id: prop.id });
      const forward = DIRS[prop.dir];
      const side = DIRS[turnCw(prop.dir)];
      schedule({
        kind: 'arrive',
        tick: tick + 2,
        impulse: 'nudge',
        x: prop.x + forward.x,
        y: prop.y + forward.y,
        dir: prop.dir,
        rangeLeft: 0,
      });
      schedule({
        kind: 'arrive',
        tick: tick + 2,
        impulse: 'nudge',
        x: prop.x + side.x,
        y: prop.y + side.y,
        dir: turnCw(prop.dir),
        rangeLeft: 0,
      });
      return;
    }
    if (prop.kind === 'marble' && (impulse === 'nudge' || impulse === 'heave')) {
      prop.state = 'moving';
      cues.push({ t: tick, kind: 'roll', id: prop.id, x: prop.x, y: prop.y, dir: prop.dir });
      schedule({ kind: 'step', tick: tick + 2, id: prop.id });
      return;
    }
    if (prop.kind === 'fan' && (impulse === 'nudge' || impulse === 'heave')) {
      prop.state = 'spent';
      stats.fans += 1;
      cues.push({ t: tick, kind: 'blow', id: prop.id });
      const d = DIRS[prop.dir];
      schedule({
        kind: 'arrive',
        tick: tick + 1,
        impulse: 'gust',
        x: prop.x + d.x,
        y: prop.y + d.y,
        dir: prop.dir,
        rangeLeft: FAN_RANGE - 1,
      });
      return;
    }
    if (prop.kind === 'plane' && (impulse === 'nudge' || impulse === 'heave' || impulse === 'gust')) {
      prop.state = 'moving';
      cues.push({ t: tick, kind: 'fly', id: prop.id, x: prop.x, y: prop.y, dir: prop.dir });
      schedule({ kind: 'step', tick: tick + 2, id: prop.id });
      return;
    }
    if (prop.kind === 'teeter' && (impulse === 'nudge' || impulse === 'heave' || impulse === 'roll')) {
      if (dir === prop.dir) {
        prop.state = 'spent';
        stats.teeters += 1;
        cues.push({ t: tick, kind: 'flip', id: prop.id, ok: true });
        const d = DIRS[prop.dir];
        schedule({
          kind: 'arrive',
          tick: tick + 3,
          impulse: 'heave',
          x: prop.x + d.x,
          y: prop.y + d.y,
          dir: prop.dir,
          rangeLeft: 0,
        });
      } else {
        prop.state = 'jammed';
        cues.push({ t: tick, kind: 'flip', id: prop.id, ok: false });
      }
      return;
    }
    cues.push({ t: tick, kind: 'fizzle', x: prop.x, y: prop.y, impulse });
  };

  const redirectRamp = (prop: RuntimeProp, impulse: Impulse, dir: Dir, tick: number) => {
    const accepts = impulse === 'nudge' || impulse === 'heave' || impulse === 'roll';
    if (!accepts || dir !== rampEntry(prop.dir) || prop.redirects >= RAMP_REDIRECTS) {
      cues.push({ t: tick, kind: 'fizzle', x: prop.x, y: prop.y, impulse });
      return;
    }
    prop.redirects += 1;
    if (prop.redirects === 1) stats.ramps += 1;
    cues.push({ t: tick, kind: 'redirect', id: prop.id });
    const d = DIRS[prop.dir];
    schedule({
      kind: 'arrive',
      tick: tick + 2,
      impulse,
      x: prop.x + d.x,
      y: prop.y + d.y,
      dir: prop.dir,
      rangeLeft: 0,
    });
  };

  const stepMover = (prop: RuntimeProp, tick: number) => {
    if (prop.state !== 'moving') return;
    const limit = prop.kind === 'marble' ? MARBLE_RANGE : PLANE_RANGE;
    const cueKind = prop.kind === 'marble' ? 'roll' : 'fly';
    const impulse: Impulse = prop.kind === 'marble' ? 'roll' : 'flight';
    if (prop.steps >= limit) {
      prop.state = 'spent';
      return;
    }
    const d = DIRS[prop.dir];
    const nx = prop.x + d.x;
    const ny = prop.y + d.y;
    prop.steps += 1;
    if (prop.kind === 'marble') stats.marbleSteps += 1;
    else stats.planeSteps += 1;

    if (!inside(nx, ny)) {
      clearProp(prop);
      prop.x = nx;
      prop.y = ny;
      prop.state = 'off';
      cues.push({ t: tick, kind: 'off', id: prop.id, x: nx, y: ny, dir: prop.dir });
      return;
    }

    const occ = grid.get(key(nx, ny));
    if (prop.kind === 'marble' && occ?.type === 'prop' && occ.prop.kind === 'ramp' && prop.dir === rampEntry(occ.prop.dir)) {
      clearProp(prop);
      prop.x = nx;
      prop.y = ny;
      prop.dir = occ.prop.dir;
      if (occ.prop.redirects === 0) stats.ramps += 1;
      occ.prop.redirects += 1;
      cues.push({ t: tick, kind: 'roll', id: prop.id, x: nx, y: ny, dir: prop.dir });
      cues.push({ t: tick, kind: 'redirect', id: occ.prop.id });
      schedule({ kind: 'step', tick: tick + 2, id: prop.id });
      return;
    }

    if (!occ) {
      clearProp(prop);
      occupy(prop, nx, ny);
      cues.push({ t: tick, kind: cueKind, id: prop.id, x: nx, y: ny, dir: prop.dir });
      schedule({ kind: 'step', tick: tick + 2, id: prop.id });
      return;
    }

    prop.state = 'spent';
    schedule({
      kind: 'arrive',
      tick: tick + 1,
      impulse,
      x: nx,
      y: ny,
      dir: prop.dir,
      rangeLeft: 0,
    });
  };

  const fall = (prop: RuntimeProp, tick: number) => {
    if (prop.state !== 'armed') return;
    prop.state = 'fallen';
    stats.dominoes += 1;
    cues.push({ t: tick, kind: 'fall', id: prop.id, dir: prop.dir });
    const d = DIRS[prop.dir];
    schedule({
      kind: 'arrive',
      tick: tick + 1,
      impulse: 'nudge',
      x: prop.x + d.x,
      y: prop.y + d.y,
      dir: prop.dir,
      rangeLeft: 0,
    });
  };

  cues.push({ t: 0, kind: 'crank' });
  {
    const d = DIRS[level.crank.dir];
    schedule({
      kind: 'arrive',
      tick: 0,
      impulse: 'nudge',
      x: level.crank.x + d.x,
      y: level.crank.y + d.y,
      dir: level.crank.dir,
      rangeLeft: 0,
    });
  }

  let processed = 0;
  while (queue.length > 0 && processed < MAX_EVENTS) {
    const event = queue.shift();
    if (!event || event.tick > MAX_TICK) break;
    processed += 1;
    if (event.kind === 'arrive') {
      affect(event.x, event.y, event.impulse, event.dir, event.tick, event.rangeLeft);
    } else if (event.kind === 'fall') {
      const prop = props.get(event.id);
      if (prop) fall(prop, event.tick);
    } else {
      const prop = props.get(event.id);
      if (prop) stepMover(prop, event.tick);
    }
  }

  stats.beats = cues.length;

  const primary = level.fixtures.filter((f) => f.objective === 'primary');
  const optional = level.fixtures.filter((f) => f.objective === 'optional');
  const primaryMet = primary.filter((f) => doneFixture.has(f.id)).map((f) => f.id);
  const optionalMet = optional.filter((f) => doneFixture.has(f.id)).map((f) => f.id);
  for (const bonus of level.bonuses) {
    if (activatedBy[bonus.fixture] === bonus.impulse) optionalMet.push(bonus.id);
  }
  primaryMet.sort();
  optionalMet.sort();

  const primaryOk = primary.every((f) => doneFixture.has(f.id));
  const optionalOk =
    optional.every((fixture) => doneFixture.has(fixture.id)) &&
    level.bonuses.every((bonus) => activatedBy[bonus.fixture] === bonus.impulse);

  let status: SimResult['status'] = 'fail';
  let failReason: SimResult['failReason'] = 'incomplete';
  if (doomed) {
    status = 'fail';
    failReason = 'unsafe';
  } else if (primaryOk) {
    status = 'success';
    failReason = null;
  }

  const breakdown: ScoreLine[] = [];
  const add = (label: string, points: number) => {
    if (points !== 0) breakdown.push({ label, points });
  };
  for (const fixture of level.fixtures) {
    if (!doneFixture.has(fixture.id) || fixture.points === 0) continue;
    add(fixture.label, fixture.points);
  }
  for (const bonus of level.bonuses) {
    if (activatedBy[bonus.fixture] === bonus.impulse) add(bonus.label, bonus.points);
  }
  add('Fallen dominoes', stats.dominoes * 6);
  add('Marble travel', stats.marbleSteps * 4);
  add('Paper flight', stats.planeSteps * 5);
  add('Desk fan', stats.fans * 14);
  add('Teeter fling', stats.teeters * 12);
  add('Carbon split', stats.carbons * 10);
  add('Ramp turn', stats.ramps * 8);
  const optionalAll = optionalOk && (optional.length > 0 || level.bonuses.length > 0);
  if (status === 'success' && optionalAll) add('Optional filing', 25);

  const score = breakdown.reduce((sum, line) => sum + line.points, 0);
  let stars: 0 | 1 | 2 | 3 = 0;
  if (status === 'success') {
    if (!optionalAll) stars = 1;
    else if (score >= level.parScore) stars = 3;
    else stars = 2;
  }

  const activated = [...doneFixture].sort();
  return {
    status,
    failReason,
    score,
    stars,
    breakdown,
    activated,
    activatedBy,
    primaryMet,
    optionalMet,
    doomed,
    cues,
    stats,
  };
}
