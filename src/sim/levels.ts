import { DIR_E, DIR_N, DIR_S, DIR_W } from './dirs.ts';
import type { Level, PropKind } from './types.ts';

const EMPTY: Record<PropKind, number> = {
  domino: 0,
  carbon: 0,
  ramp: 0,
  marble: 0,
  fan: 0,
  plane: 0,
  teeter: 0,
};

function stock(extra: Partial<Record<PropKind, number>>): Record<PropKind, number> {
  return { ...EMPTY, ...extra };
}

/**
 * Three compact filings on one municipal desk.
 * Pars are the spectacle of the intended full filing, so that chain earns three stars.
 */
export const levels: readonly Level[] = [
  {
    id: 'blotter',
    code: '12-B',
    title: 'The Blotter Incident',
    difficulty: 1,
    summary: 'Spill the inkwell. Topple the stamp if you can.',
    briefing:
      'A quiet morning, a full inkwell, and a stamp that has been proud of itself all week. Spill the ink onto the blotter. If the stamp topples too, the filing looks thorough. Dominoes fall the way they face, not the way they were pushed. A carbon copy sends that nudge two ways at once.',
    hint: 'Aim a straight run at the window, then turn it. The carbon copy on the last corner can kiss both the inkwell and the stamp.',
    cols: 8,
    rows: 5,
    crank: { x: 0, y: 3, dir: DIR_E },
    inventory: stock({ domino: 6, carbon: 1 }),
    parScore: 141,
    bonuses: [],
    tutorial: [
      {
        title: 'Take a domino',
        body: 'Choose the domino from the tray. You only have a few, so pick one up again if you change your mind.',
      },
      {
        title: 'Set it in front of the crank',
        body: 'Tap the marked square. The crank always nudges the square toward the lamp.',
        cell: { x: 1, y: 3 },
      },
      {
        title: 'Turn it',
        body: 'New pieces face the window. Rotate this one until it points toward the lamp, along the desk.',
      },
      {
        title: 'Read it, then file it',
        body: 'Lay the rest of the chain. Preview watches the future without filing. File it when the catastrophe looks contained.',
      },
    ],
    fixtures: [
      {
        id: 'inkwell',
        kind: 'inkwell',
        x: 4,
        y: 0,
        dir: DIR_N,
        accepts: ['nudge', 'heave'],
        points: 40,
        objective: 'primary',
        label: 'Inkwell',
        note: 'Spill it onto the blotter.',
      },
      {
        id: 'stamp',
        kind: 'stamp',
        x: 6,
        y: 1,
        dir: DIR_W,
        accepts: ['nudge', 'heave'],
        points: 30,
        objective: 'optional',
        label: 'Rubber stamp',
        note: 'Optional. Topple it for a thorough filing.',
      },
    ],
    blocks: [
      { x: 0, y: 0, kind: 'fern' },
      { x: 7, y: 0, kind: 'books' },
      { x: 0, y: 4, kind: 'inbox' },
      { x: 7, y: 4, kind: 'stapler' },
      { x: 2, y: 0, kind: 'weight' },
      { x: 7, y: 2, kind: 'ledgers' },
    ],
  },
  {
    id: 'bell',
    code: '27',
    title: 'Service Bell',
    difficulty: 2,
    summary: 'Ring the bell. A paper plane makes it air mail.',
    briefing:
      'The service bell ignores a polite nudge. Roll the marble into it, or let a plane land on it. Ramps turn travel clockwise: a marble running toward the lamp leaves a ramp toward you. Ringing it with the plane is air mail, and the clerk likes air mail.',
    hint: 'The crank can start the marble itself. One clockwise ramp brings it south into the bell. Or walk a domino line into the fan and point both the fan and the plane toward you.',
    cols: 8,
    rows: 5,
    crank: { x: 0, y: 1, dir: DIR_E },
    inventory: stock({ domino: 4, marble: 1, ramp: 2, fan: 1, plane: 1 }),
    parScore: 178,
    bonuses: [
      {
        id: 'airmail',
        label: 'Air mail',
        points: 40,
        fixture: 'bell',
        impulse: 'flight',
      },
    ],
    fixtures: [
      {
        id: 'bell',
        kind: 'bell',
        x: 5,
        y: 3,
        dir: DIR_S,
        accepts: ['roll', 'flight', 'heave'],
        points: 50,
        objective: 'primary',
        passthrough: true,
        label: 'Service bell',
        note: 'It wants a marble, a plane, or a real fling. A nudge is too polite.',
      },
      {
        id: 'cat',
        kind: 'cat',
        x: 5,
        y: 4,
        dir: DIR_W,
        accepts: ['roll', 'flight', 'nudge', 'heave'],
        points: 20,
        label: 'Office cat',
        note: 'Startled if the bell’s tap continues toward you. Not required. Easily offended.',
      },
    ],
    blocks: [
      { x: 0, y: 0, kind: 'fern' },
      { x: 7, y: 0, kind: 'books' },
      { x: 0, y: 4, kind: 'inbox' },
      { x: 7, y: 4, kind: 'stapler' },
      { x: 2, y: 0, kind: 'weight' },
      { x: 7, y: 2, kind: 'ledgers' },
    ],
  },
  {
    id: 'filing',
    code: '44',
    title: 'The Filing Cascade',
    difficulty: 3,
    summary: 'Open the drawer and scatter the tray. Do not touch the red folder.',
    briefing:
      'Open the desk drawer and scatter the out-tray. The red folder is not a stepping stone — disturb it and the case is rejected, even if everything else worked. The cat always swats toward the lamp. A plane that lands on the cat can still finish the tray, and that is the thorough filing.',
    hint: 'Split the crank. Send one nudge toward the window and into the drawer. Send the other around the red folder, never through it. The cat sits just west of the tray and swats toward the lamp.',
    cols: 7,
    rows: 5,
    crank: { x: 0, y: 2, dir: DIR_E },
    inventory: stock({ domino: 6, carbon: 1, ramp: 2, marble: 1, fan: 1, plane: 1, teeter: 1 }),
    parScore: 188,
    bonuses: [],
    fixtures: [
      {
        id: 'drawer',
        kind: 'drawer',
        x: 1,
        y: 0,
        dir: DIR_S,
        accepts: ['nudge', 'heave'],
        points: 50,
        objective: 'primary',
        label: 'Desk drawer',
        note: 'A proper nudge opens it. A rolling marble is too coy.',
      },
      {
        id: 'tray',
        kind: 'tray',
        x: 6,
        y: 2,
        dir: DIR_W,
        accepts: ['gust', 'flight', 'nudge', 'roll', 'heave'],
        points: 40,
        objective: 'primary',
        label: 'Out-tray',
        note: 'Scatter the copies. Wind, flight, a marble, or the cat will do.',
      },
      {
        id: 'cat',
        kind: 'cat',
        x: 5,
        y: 2,
        dir: DIR_E,
        accepts: ['flight', 'nudge', 'roll'],
        points: 20,
        objective: 'optional',
        relay: true,
        label: 'Office cat',
        note: 'Optional. Wakes and swats toward the lamp — into the out-tray, if you aimed well.',
      },
      {
        id: 'folder',
        kind: 'folder',
        x: 3,
        y: 2,
        dir: DIR_N,
        accepts: ['nudge', 'heave', 'roll', 'gust', 'flight'],
        points: 0,
        unsafe: true,
        label: 'Confidential folder',
        note: 'Unsafe. Touch it and the Bureau rejects the filing.',
      },
    ],
    blocks: [
      { x: 0, y: 0, kind: 'fern' },
      { x: 6, y: 0, kind: 'books' },
      { x: 0, y: 4, kind: 'inbox' },
      { x: 6, y: 4, kind: 'stapler' },
      { x: 3, y: 0, kind: 'weight' },
      { x: 4, y: 4, kind: 'ledgers' },
    ],
  },
];

export function levelById(id: string): Level | undefined {
  return levels.find((level) => level.id === id);
}
