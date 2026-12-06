# The Tiny Catastrophe Bureau

A short papercraft puzzle. You are the clerk at Desk 3. A case file asks for a **safe tiny catastrophe**: place a few paper props on the blotter, point them, and turn the crank. The chain is deterministic. The same desk, filed again, does the same thing.

## Play

```bash
npm install
npm run dev
```

Three case files share one miniature office:

| Case | Ask | Optional |
| --- | --- | --- |
| 12-B The Blotter Incident | Spill the inkwell | Topple the rubber stamp |
| 27 Service Bell | Ring the bell | Ring it with the paper plane (air mail) |
| 44 The Filing Cascade | Open the drawer and scatter the out-tray | Wake the cat so it swats the tray. Do not touch the red folder |

The tray is limited. **Preview** watches the chain without filing. **File it** scores the run. **Try again** keeps the pieces and runs the same chain. **Clear desk** picks everything up.

Stars: one for the main objective, two if the optional line is done but the spectacle is under par, three when the optional filing also meets the case par. Disturbing the confidential folder rejects the case even if the other objectives happened.

### Desktop

Click a prop, click a square, **Rotate** (or `R`). Arrows or WASD move a cursor; Enter places. `P` previews, `F` files, Backspace lifts the selected piece.

### Phone

The same controls sit in a tray under the desk. Targets are at least 44px. Nothing depends on hover.

Sound and motion remember your choice. Reduced motion shortens the chain, drops the tilt-shift blur, and uses eased motion without overshoot. The outcome does not change.

## How a chain moves

Nothing here is a physics engine. Props occupy blotter squares and face north (the window), east (the lamp), south (toward you), or west (the cabinet). The crank nudges the next square. From there:

- A **domino** falls the way it faces, not the way it was pushed.
- A **carbon** sends that nudge forward and one turn clockwise.
- A **ramp** turns a marble, or a nudge, clockwise.
- A **marble** rolls until it hits something.
- A **fan** blows three squares of light paper. The bell ignores wind.
- A **plane** flies where it points.
- A **teeter** flings the far end only when it is struck along its own arrow.

Fixtures that pass a hit onward, and the cat that swats toward the lamp, are part of the case file. Replaying a placement replays the same beats, the same score, and the same verdict.

## Checks

```bash
npm test            # deterministic filings, including both orders of the same pieces
npm run typecheck
npm run test:browser  # production build, then the desk in a real browser
```

## Look

Geometry and prints are generated in the browser. There are no image files.

The material rules follow the MIT-licensed [papercraft](https://github.com/xikhar/papercraft) skill by xikhar: dead-matte card, a visible cut edge and thickness, a pale lip on the lit side of the cut, a macro miniature camera, soft shadows coloured by the warm paper world rather than neutral grey, a constrained palette, layered paper UI, and springy motion. This game does not copy that project's code or artwork. The office, props, palette, and chain rules are original.

## Known limits

- The tilt-shift blur is gentler than the filmed papercraft reference, so the blotter stays readable.
- Shadows are soft PCF shadows, contact discs, and a warm shadow grade, not contact-hardening PCSS.
- The chain is an authored desk machine. It will not bowl a prop off a square the rules do not name.
- Room dressing past the blotter (cabinet, lamp, fern, window) is scenery.
