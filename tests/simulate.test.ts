import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DIR_E, DIR_N, DIR_S } from '../src/sim/dirs.ts';
import { levelById, levels } from '../src/sim/levels.ts';
import { validatePlacements } from '../src/sim/placement.ts';
import { simulate } from '../src/sim/simulate.ts';
import type { Level, Placement, PropKind, SimResult } from '../src/sim/types.ts';

function place(kind: PropKind, x: number, y: number, dir: Placement['dir'], id = `${kind}-${x}-${y}`): Placement {
  return { id, kind, x, y, dir };
}

function explain(result: SimResult): string {
  const cues = result.cues.map((cue) => JSON.stringify(cue)).join('\n');
  return `${result.status} ${result.failReason ?? ''} score=${result.score} stars=${result.stars}\n${JSON.stringify(result.breakdown)}\n${cues}`;
}

const blotter = levelById('blotter');
const bell = levelById('bell');
const filing = levelById('filing');

if (!blotter || !bell || !filing) throw new Error('missing case file');

const blotterInk: Placement[] = [
  place('domino', 1, 3, DIR_E),
  place('domino', 2, 3, DIR_E),
  place('domino', 3, 3, DIR_N),
  place('domino', 3, 2, DIR_N),
  place('domino', 3, 1, DIR_E),
  place('domino', 4, 1, DIR_N),
];

const blotterFull: Placement[] = [
  place('domino', 1, 3, DIR_E),
  place('domino', 2, 3, DIR_E),
  place('domino', 3, 3, DIR_N),
  place('domino', 3, 2, DIR_N),
  place('domino', 3, 1, DIR_E),
  place('carbon', 4, 1, DIR_N),
  place('domino', 5, 1, DIR_E),
];

const bellMarble: Placement[] = [place('marble', 1, 1, DIR_E), place('ramp', 5, 1, DIR_S)];

const bellPlane: Placement[] = [
  place('domino', 1, 1, DIR_E),
  place('domino', 2, 1, DIR_E),
  place('domino', 3, 1, DIR_E),
  place('domino', 4, 1, DIR_E),
  place('fan', 5, 1, DIR_S),
  place('plane', 5, 2, DIR_S),
];

const filingMarble: Placement[] = [
  place('carbon', 1, 2, DIR_N),
  place('domino', 1, 1, DIR_N),
  place('domino', 2, 2, DIR_N),
  place('marble', 2, 1, DIR_E),
  place('ramp', 6, 1, DIR_S),
];

const filingFan: Placement[] = [
  place('carbon', 1, 2, DIR_N),
  place('domino', 1, 1, DIR_N),
  place('domino', 2, 2, DIR_N),
  place('domino', 2, 1, DIR_E),
  place('domino', 3, 1, DIR_E),
  place('domino', 4, 1, DIR_E),
  place('domino', 5, 1, DIR_E),
  place('fan', 6, 1, DIR_S),
];

const filingPlane: Placement[] = [
  place('carbon', 1, 2, DIR_N),
  place('domino', 1, 1, DIR_N),
  place('domino', 2, 2, DIR_N),
  place('domino', 2, 1, DIR_E),
  place('domino', 3, 1, DIR_E),
  place('fan', 4, 1, DIR_S),
  place('plane', 4, 2, DIR_E),
];

describe('campaign filings', () => {
  it('keeps every solution inside the inventory and on open squares', () => {
    const recipes: [Level, Placement[]][] = [
      [blotter, blotterInk],
      [blotter, blotterFull],
      [bell, bellMarble],
      [bell, bellPlane],
      [filing, filingMarble],
      [filing, filingFan],
      [filing, filingPlane],
    ];
    for (const [level, placements] of recipes) {
      assert.deepEqual(validatePlacements(level, placements), [], level.id);
    }
  });

  it('spills the inkwell without the stamp', () => {
    const result = simulate(blotter, blotterInk);
    assert.equal(result.status, 'success', explain(result));
    assert.equal(result.failReason, null);
    assert.deepEqual(result.activated, ['inkwell']);
    assert.deepEqual(result.optionalMet, []);
    assert.equal(result.stars, 1);
    assert.equal(result.score, 76);
  });

  it('files the blotter with the stamp for three stars', () => {
    const result = simulate(blotter, blotterFull);
    assert.equal(result.status, 'success', explain(result));
    assert.deepEqual(result.activated, ['inkwell', 'stamp']);
    assert.deepEqual(result.optionalMet, ['stamp']);
    assert.equal(result.stars, 3, explain(result));
    assert.equal(result.score, blotter.parScore);
  });

  it('fails a domino that faces the window', () => {
    const result = simulate(blotter, [place('domino', 1, 3, DIR_N)]);
    assert.equal(result.status, 'fail');
    assert.equal(result.failReason, 'incomplete');
    assert.equal(result.stars, 0);
    assert.deepEqual(result.activated, []);
  });

  it('rolls the marble into the bell and startles the cat', () => {
    const result = simulate(bell, bellMarble);
    assert.equal(result.status, 'success', explain(result));
    assert.deepEqual(result.activated, ['bell', 'cat']);
    assert.equal(result.activatedBy.bell, 'roll');
    assert.deepEqual(result.optionalMet, []);
    assert.equal(result.stars, 1);
  });

  it('rings the bell by air mail', () => {
    const result = simulate(bell, bellPlane);
    assert.equal(result.status, 'success', explain(result));
    assert.equal(result.activatedBy.bell, 'flight');
    assert.deepEqual(result.optionalMet, ['airmail']);
    assert.equal(result.stars, 3, explain(result));
    assert.equal(result.score, bell.parScore);
  });

  it('does not let the fan alone ring the bell', () => {
    const result = simulate(bell, bellPlane.filter((p) => p.kind !== 'plane'));
    assert.equal(result.status, 'fail', explain(result));
    assert.equal(result.activated.includes('bell'), false);
  });

  it('opens the drawer and scatters the tray with the marble', () => {
    const result = simulate(filing, filingMarble);
    assert.equal(result.status, 'success', explain(result));
    assert.equal(result.doomed, false);
    assert.deepEqual(result.activated, ['drawer', 'tray']);
    assert.equal(result.stars, 1);
  });

  it('opens the drawer and scatters the tray with the fan', () => {
    const result = simulate(filing, filingFan);
    assert.equal(result.status, 'success', explain(result));
    assert.deepEqual(result.activated, ['drawer', 'tray']);
    assert.deepEqual(result.optionalMet, []);
    assert.equal(result.stars, 1);
  });

  it('lets the cat swat the tray for a three-star filing', () => {
    const result = simulate(filing, filingPlane);
    assert.equal(result.status, 'success', explain(result));
    assert.deepEqual(result.activated, ['cat', 'drawer', 'tray']);
    assert.deepEqual(result.optionalMet, ['cat']);
    assert.equal(result.activatedBy.tray, 'nudge');
    assert.equal(result.stars, 3, explain(result));
    assert.equal(result.score, filing.parScore);
  });

  it('rejects the case when the confidential folder is hit', () => {
    const quiet = simulate(filing, [place('domino', 1, 2, DIR_E), place('domino', 2, 2, DIR_E)]);
    assert.equal(quiet.status, 'fail', explain(quiet));
    assert.equal(quiet.failReason, 'unsafe');
    assert.equal(quiet.stars, 0);
    assert.equal(quiet.activated.includes('folder'), true);

    const both = simulate(filing, [
      place('carbon', 1, 2, DIR_N),
      place('domino', 1, 1, DIR_N),
      place('domino', 2, 2, DIR_E),
    ]);
    assert.equal(both.status, 'fail', explain(both));
    assert.equal(both.failReason, 'unsafe');
    assert.equal(both.activated.includes('drawer'), true);
    assert.equal(both.activated.includes('folder'), true);
    assert.equal(both.stars, 0);
  });
});

describe('retries', () => {
  it('repeats a filing exactly, including after the pieces are listed backwards', () => {
    const once = simulate(filing, filingPlane);
    const twice = simulate(filing, filingPlane);
    const reversed = simulate(filing, [...filingPlane].reverse());
    assert.deepEqual(twice, once);
    assert.deepEqual(reversed, once);
    assert.deepEqual(simulate(blotter, blotterFull), simulate(blotter, [...blotterFull].reverse()));
    assert.deepEqual(simulate(bell, bellMarble), simulate(bell, [...bellMarble].reverse()));
  });

  it('does not mutate the pieces it was given', () => {
    const frozen = filingPlane.map((p) => Object.freeze({ ...p }));
    const before = JSON.stringify(frozen);
    simulate(filing, frozen);
    assert.equal(JSON.stringify(frozen), before);
  });

  it('breaks the score into the same total', () => {
    for (const [level, placements] of [
      [blotter, blotterFull],
      [bell, bellPlane],
      [filing, filingPlane],
      [filing, filingMarble],
    ] as const) {
      const result = simulate(level, placements);
      const sum = result.breakdown.reduce((total, line) => total + line.points, 0);
      assert.equal(sum, result.score);
    }
  });

  it('ignores a second prop on the same square no matter which is listed first', () => {
    const a = place('domino', 1, 3, DIR_E, 'a');
    const b = place('domino', 1, 3, DIR_N, 'b');
    assert.deepEqual(simulate(blotter, [a, b]), simulate(blotter, [b, a]));
  });
});

describe('desk mechanisms', () => {
  const base = {
    code: 'T',
    title: 'Test',
    difficulty: 1 as const,
    summary: '',
    briefing: '',
    hint: '',
    bonuses: [],
    parScore: 1,
    blocks: [],
    inventory: {
      domino: 4,
      carbon: 1,
      ramp: 1,
      marble: 1,
      fan: 1,
      plane: 1,
      teeter: 1,
    },
  };

  it('flings a heave only when the teeter is struck along its facing', () => {
    const level: Level = {
      ...base,
      id: 'teeter',
      cols: 3,
      rows: 1,
      crank: { x: 0, y: 0, dir: DIR_E },
      fixtures: [
        {
          id: 'drawer',
          kind: 'drawer',
          x: 2,
          y: 0,
          dir: DIR_E,
          accepts: ['heave'],
          points: 10,
          objective: 'primary',
          label: 'Drawer',
          note: '',
        },
      ],
    };
    const good = simulate(level, [place('teeter', 1, 0, DIR_E)]);
    assert.equal(good.status, 'success', explain(good));
    assert.equal(good.activatedBy.drawer, 'heave');
    const jammed = simulate(level, [place('teeter', 1, 0, DIR_N)]);
    assert.equal(jammed.status, 'fail', explain(jammed));
    assert.deepEqual(jammed.activated, []);
  });

  it('turns a nudge clockwise on a ramp', () => {
    const level: Level = {
      ...base,
      id: 'ramp',
      cols: 3,
      rows: 2,
      crank: { x: 0, y: 0, dir: DIR_E },
      fixtures: [
        {
          id: 'bell',
          kind: 'bell',
          x: 1,
          y: 1,
          dir: DIR_S,
          accepts: ['nudge'],
          points: 10,
          objective: 'primary',
          label: 'Bell',
          note: '',
        },
      ],
    };
    const result = simulate(level, [place('ramp', 1, 0, DIR_S)]);
    assert.equal(result.status, 'success', explain(result));
    assert.equal(result.stats.ramps, 1);
  });
});

describe('case files', () => {
  it('offers three distinct filings with limited trays', () => {
    assert.equal(levels.length, 3);
    const ids = levels.map((level) => level.id);
    assert.equal(new Set(ids).size, 3);
    for (const level of levels) {
      const total = Object.values(level.inventory).reduce((sum, n) => sum + n, 0);
      assert.ok(total >= 2 && total <= 14, level.id);
      assert.ok(level.fixtures.some((fixture) => fixture.objective === 'primary'));
      assert.ok(level.tutorial === undefined || level.tutorial.length >= 3);
    }
    assert.ok(blotter.tutorial && blotter.tutorial.length >= 4);
    assert.equal(filing.fixtures.some((fixture) => fixture.unsafe), true);
  });
});
