import { Foley } from '../audio/foley.ts';
import { DIRS, isDir, turnCw, type Dir } from '../sim/dirs.ts';
import { levelById, levels } from '../sim/levels.ts';
import { canPlace, countKind } from '../sim/placement.ts';
import { simulate } from '../sim/simulate.ts';
import { BLOCK_COPY, PROP_COPY, PROP_ORDER, type Level, type Placement, type PropKind, type SimResult } from '../sim/types.ts';
import { Stage } from '../render/stage.ts';

type Phase = 'title' | 'brief' | 'place' | 'play' | 'result';

interface Save {
  best: Record<string, { score: number; stars: number }>;
  tutorialDone: boolean;
  muted: boolean;
  reduced: boolean | null;
}

interface Run {
  mode: 'preview' | 'file';
  result: SimResult;
  start: number;
  ms: number;
  heard: number;
  skipped: boolean;
}

const SAVE_KEY = 'tcb.v1';

function must<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing #${id}`);
  return el as T;
}

function loadSave(): Save {
  const empty: Save = { best: {}, tutorialDone: false, muted: false, reduced: null };
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<Save>;
    return {
      best: parsed.best ?? {},
      tutorialDone: Boolean(parsed.tutorialDone),
      muted: Boolean(parsed.muted),
      reduced: parsed.reduced === true || parsed.reduced === false ? parsed.reduced : null,
    };
  } catch {
    return empty;
  }
}

function starsText(n: number): string {
  return `${'★'.repeat(n)}${'☆'.repeat(3 - n)}`;
}

export function startGame(): void {
  const canvas = must<HTMLCanvasElement>('view');
  const stage = new Stage(canvas);
  const foley = new Foley();
  const save = loadSave();
  const reduced = save.reduced === null ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : save.reduced;

  let phase: Phase = 'title';
  let level: Level = levels[0];
  let placements: Placement[] = [];
  let selectedKind: PropKind | null = null;
  let selectedId: string | null = null;
  let dir: Dir = 0;
  let focus = { x: 1, y: 3 };
  let hover: { x: number; y: number } | null = null;
  let tutorialStep = 0;
  let seq = 1;
  let run: Run | null = null;
  let reducedOn = reduced;

  const app = must<HTMLElement>('app');
  const caseLine = must<HTMLElement>('case-line');
  const summary = must<HTMLElement>('summary');
  const objectives = must<HTMLElement>('objectives');
  const hintBody = must<HTMLElement>('hint-body');
  const inventory = must<HTMLElement>('inventory');
  const facing = must<HTMLElement>('facing');
  const status = must<HTMLElement>('status');
  const live = must<HTMLElement>('live');
  const banner = must<HTMLElement>('banner');
  const title = must<HTMLElement>('title');
  const caseList = must<HTMLElement>('case-list');
  const brief = must<HTMLElement>('brief');
  const tutorial = must<HTMLElement>('tutorial');
  const result = must<HTMLElement>('result');

  const persist = () => {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(save));
    } catch {
      /* private mode */
    }
  };

  const motionOn = () => {
    reducedOn = save.reduced === null ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : save.reduced;
    document.documentElement.classList.toggle('reduce', reducedOn);
    document.documentElement.classList.toggle('motion-on', !reducedOn);
    stage.setReduced(reducedOn);
    const motion = must<HTMLButtonElement>('motion');
    motion.setAttribute('aria-pressed', reducedOn ? 'true' : 'false');
    motion.textContent = reducedOn ? 'Reduced motion' : 'Full motion';
  };

  const soundOn = () => {
    foley.setMuted(save.muted);
    const mute = must<HTMLButtonElement>('mute');
    mute.setAttribute('aria-pressed', save.muted ? 'true' : 'false');
    mute.textContent = save.muted ? 'Sound off' : 'Sound on';
  };

  const say = (text: string) => {
    live.textContent = text;
  };

  const remaining = (kind: PropKind) => level.inventory[kind] - countKind(placements, kind);

  const describe = (cell: { x: number; y: number }): string => {
    const prop = placements.find((p) => p.x === cell.x && p.y === cell.y);
    if (prop) return `${PROP_COPY[prop.kind].name}, pointing ${DIRS[prop.dir].phrase}.`;
    if (cell.x === level.crank.x && cell.y === level.crank.y) {
      return `Filing crank. It always nudges ${DIRS[level.crank.dir].phrase}.`;
    }
    const fixture = level.fixtures.find((item) => item.x === cell.x && item.y === cell.y);
    if (fixture) return `${fixture.label}. ${fixture.note}`;
    const block = level.blocks.find((item) => item.x === cell.x && item.y === cell.y);
    if (block) return `${BLOCK_COPY[block.kind].label}. ${BLOCK_COPY[block.kind].note}`;
    return 'Open blotter square.';
  };

  const renderInventory = () => {
    inventory.replaceChildren();
    for (const kind of PROP_ORDER) {
      if (level.inventory[kind] <= 0) continue;
      const left = remaining(kind);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'chip';
      button.dataset.kind = kind;
      button.setAttribute('aria-pressed', selectedKind === kind && !selectedId ? 'true' : 'false');
      button.disabled = phase !== 'place' || left <= 0;
      const copy = PROP_COPY[kind];
      button.innerHTML = `<span><strong>${copy.name}</strong><small>${copy.blurb}</small></span><span class="count">${left}</span>`;
      button.addEventListener('click', () => {
        if (phase !== 'place' || remaining(kind) <= 0) return;
        selectedKind = kind;
        selectedId = null;
        foley.tap(520);
        refresh();
      });
      inventory.append(button);
    }
  };

  const renderObjectives = (met: Set<string>, airmail: boolean) => {
    objectives.replaceChildren();
    for (const fixture of level.fixtures) {
      if (fixture.unsafe) {
        const warn = document.createElement('li');
        warn.className = 'warn';
        warn.textContent = fixture.note;
        objectives.append(warn);
        continue;
      }
      if (!fixture.objective) continue;
      const item = document.createElement('li');
      item.className = met.has(fixture.id) ? 'done' : '';
      item.innerHTML = `<span class="box" aria-hidden="true"></span><span>${fixture.note}</span>`;
      objectives.append(item);
    }
    for (const bonus of level.bonuses) {
      const item = document.createElement('li');
      item.className = airmail ? 'done' : '';
      item.innerHTML = `<span class="box" aria-hidden="true"></span><span>Optional. ${bonus.label} — ring the bell with the paper plane.</span>`;
      objectives.append(item);
    }
  };

  const renderCases = () => {
    caseList.replaceChildren();
    for (const entry of levels) {
      const best = save.best[entry.id];
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'case';
      button.dataset.case = entry.id;
      button.innerHTML = `<strong>Case ${entry.code} — ${entry.title}</strong><span class="blurb">${entry.summary}</span><span class="stars">${best ? `${starsText(best.stars)} · best ${best.score}` : 'Not filed'}</span>`;
      button.addEventListener('click', () => openCase(entry.id));
      caseList.append(button);
    }
  };

  const syncCursor = () => {
    const cell = hover ?? (phase === 'place' ? focus : null);
    if (!cell) {
      stage.setCursor(null, 'none');
      return;
    }
    const prop = placements.find((p) => p.x === cell.x && p.y === cell.y);
    const open = canPlace(level, cell.x, cell.y, placements);
    const tone = prop ? 'own' : open ? 'open' : 'stop';
    stage.setCursor(cell, tone);
    const ghostKind = phase === 'place' && !selectedId ? selectedKind : null;
    stage.setGhost(ghostKind && open ? ghostKind : null, ghostKind && open ? cell : null, dir);
  };

  const tutorialCell = () => {
    if (phase !== 'place' || save.tutorialDone || !level.tutorial) return null;
    return level.tutorial[tutorialStep]?.cell ?? null;
  };

  const showTutorial = () => {
    const steps = level.tutorial;
    const show = phase === 'place' && !save.tutorialDone && Boolean(steps?.length);
    tutorial.hidden = !show;
    if (!show || !steps) return;
    const step = steps[Math.min(tutorialStep, steps.length - 1)];
    must<HTMLElement>('tut-title').textContent = step.title;
    must<HTMLElement>('tut-body').textContent = step.body;
    must<HTMLButtonElement>('tut-next').textContent = tutorialStep >= steps.length - 1 ? 'To work' : 'Next';
    stage.setTutorialCell(tutorialCell());
  };

  const refresh = () => {
    app.dataset.phase = phase;
    title.hidden = phase !== 'title';
    brief.hidden = phase !== 'brief';
    result.hidden = phase !== 'result';
    must<HTMLButtonElement>('cases').hidden = phase === 'title';
    banner.hidden = !(run?.mode === 'preview' && (phase === 'play' || phase === 'result'));
    must<HTMLButtonElement>('skip').hidden = phase !== 'play';
    const placing = phase === 'place';
    for (const id of ['rotate', 'preview', 'file', 'clear'] as const) {
      must<HTMLButtonElement>(id).disabled = !placing && phase !== 'play';
    }
    must<HTMLButtonElement>('rotate').disabled = !placing;
    must<HTMLButtonElement>('lift').disabled = !placing || !selectedId;
    must<HTMLButtonElement>('preview').disabled = !placing;
    must<HTMLButtonElement>('file').disabled = !placing;
    must<HTMLButtonElement>('clear').disabled = !placing;
    facing.textContent = `Points ${DIRS[dir].phrase} ${DIRS[dir].arrow}`;
    summary.textContent = level.summary;
    hintBody.textContent = level.hint;
    caseLine.textContent = phase === 'title' ? 'Choose a case file' : `Case ${level.code} — ${level.title}`;
    renderInventory();
    renderCases();
    stage.setProps(placements, selectedId);
    stage.setTutorialCell(tutorialCell());
    if (phase !== 'play') stage.apply(-1);
    syncCursor();
    showTutorial();
    if (phase === 'place') {
      renderObjectives(new Set(), false);
      status.textContent = selectedKind
        ? `${PROP_COPY[selectedKind].name} in hand. ${DIRS[dir].phrase}.`
        : selectedId
          ? 'Rotate it, lift it, or tap another square to move it.'
          : 'Choose a prop, then a square on the blotter.';
    }
  };

  const openCase = (id: string) => {
    const next = levelById(id);
    if (!next) return;
    level = next;
    placements = [];
    selectedKind = null;
    selectedId = null;
    dir = 0;
    tutorialStep = 0;
    run = null;
    const step = DIRS[level.crank.dir];
    focus = { x: level.crank.x + step.x, y: level.crank.y + step.y };
    stage.setLevel(level);
    stage.setCues([]);
    phase = 'brief';
    must<HTMLElement>('brief-code').textContent = `Case ${level.code}`;
    must<HTMLElement>('brief-title').textContent = level.title;
    must<HTMLElement>('brief-body').textContent = level.briefing;
    foley.tap(360);
    refresh();
    say(`${level.title}. ${level.summary}`);
  };

  const beginPlace = () => {
    phase = 'place';
    refresh();
    say(`Desk ready. ${level.summary}`);
  };

  const advanceTutorial = () => {
    if (save.tutorialDone || !level.tutorial || phase !== 'place') return;
    const steps = level.tutorial;
    if (tutorialStep === 0 && selectedKind === 'domino') tutorialStep = 1;
    if (tutorialStep === 1 && steps[1]?.cell) {
      const cell = steps[1].cell;
      if (placements.some((p) => p.kind === 'domino' && p.x === cell.x && p.y === cell.y)) tutorialStep = 2;
    }
    if (tutorialStep === 2 && steps[1]?.cell) {
      const cell = steps[1].cell;
      const placed = placements.find((p) => p.x === cell.x && p.y === cell.y);
      if (placed?.dir === 1) tutorialStep = 3;
    }
    showTutorial();
    stage.setTutorialCell(tutorialCell());
  };

  const activateCell = (cell: { x: number; y: number }) => {
    if (phase !== 'place') return;
    focus = cell;
    const existing = placements.find((p) => p.x === cell.x && p.y === cell.y);
    if (existing) {
      selectedId = existing.id;
      selectedKind = existing.kind;
      dir = existing.dir;
      foley.tap(480);
      refresh();
      status.textContent = describe(cell);
      return;
    }
    if (!canPlace(level, cell.x, cell.y, placements)) {
      status.textContent = describe(cell);
      foley.tap(180);
      refresh();
      return;
    }
    if (selectedId) {
      const moving = placements.find((p) => p.id === selectedId);
      if (!moving) return;
      moving.x = cell.x;
      moving.y = cell.y;
      foley.tap(400);
      refresh();
      advanceTutorial();
      return;
    }
    if (!selectedKind || remaining(selectedKind) <= 0) {
      status.textContent = 'Choose a prop from the tray first.';
      refresh();
      return;
    }
    placements = [
      ...placements,
      { id: `p${seq++}`, kind: selectedKind, x: cell.x, y: cell.y, dir },
    ];
    foley.tap(440);
    say(`Placed a ${PROP_COPY[selectedKind].name} pointing ${DIRS[dir].phrase}.`);
    refresh();
    advanceTutorial();
  };

  const rotate = () => {
    if (phase !== 'place') return;
    dir = turnCw(dir);
    if (selectedId) {
      const piece = placements.find((p) => p.id === selectedId);
      if (piece) piece.dir = dir;
    }
    foley.tap(640);
    say(`Now pointing ${DIRS[dir].phrase}.`);
    refresh();
    advanceTutorial();
  };

  const lift = () => {
    if (phase !== 'place' || !selectedId) return;
    placements = placements.filter((p) => p.id !== selectedId);
    selectedId = null;
    foley.tap(300);
    refresh();
  };

  const clearDesk = () => {
    if (phase === 'play') return;
    placements = [];
    selectedId = null;
    run = null;
    phase = 'place';
    stage.setCues([]);
    foley.tap(260);
    refresh();
    say('Desk cleared.');
  };

  const playbackMs = () => (reducedOn ? 48 : 170);

  const startRun = (mode: 'preview' | 'file') => {
    if (phase === 'play') return;
    const resultSim = simulate(level, placements);
    run = {
      mode,
      result: resultSim,
      start: performance.now(),
      ms: playbackMs(),
      heard: 0,
      skipped: false,
    };
    stage.setCues(resultSim.cues);
    phase = 'play';
    result.hidden = true;
    refresh();
    status.textContent = mode === 'preview' ? 'Preview running. Nothing is filed yet.' : 'The crank is turning.';
    say(mode === 'preview' ? 'Previewing the chain.' : 'Filing the chain.');
  };

  const ticksNow = (now: number) => {
    if (!run) return 0;
    return (now - run.start) / run.ms;
  };

  const runLength = (resultSim: SimResult) => {
    const last = resultSim.cues.reduce((max, cue) => Math.max(max, cue.t), 0);
    return (last + 1.6) * playbackMs() + (reducedOn ? 220 : 640);
  };

  const metNow = (resultSim: SimResult, ticks: number) => {
    const ids = new Set<string>();
    let airmail = false;
    for (const cue of resultSim.cues) {
      if (cue.kind === 'hit' && cue.t <= ticks) {
        ids.add(cue.id);
        if (cue.id === 'bell' && cue.impulse === 'flight') airmail = true;
      }
    }
    return { ids, airmail };
  };

  const verdict = (resultSim: SimResult): { title: string; body: string } => {
    if (resultSim.failReason === 'unsafe') {
      return {
        title: 'Case rejected',
        body: 'The confidential folder was disturbed. The Bureau does not file an unsafe catastrophe.',
      };
    }
    if (resultSim.status === 'fail') {
      return {
        title: 'Too quiet to file',
        body: 'The chain went still before the objective. The pieces are where you left them.',
      };
    }
    if (resultSim.stars >= 3) {
      return {
        title: 'Filed in triplicate',
        body: 'The catastrophe was tiny, complete, and entirely forgivable.',
      };
    }
    if (resultSim.stars === 2) {
      return {
        title: 'Filed, with room on the form',
        body: 'The optional line is done. A little more spectacle would earn the third star.',
      };
    }
    return {
      title: 'Filed',
      body: 'The main objective is contained. The optional line is still blank.',
    };
  };

  const showResult = () => {
    if (!run) return;
    phase = 'result';
    const resultSim = run.result;
    const copy = verdict(resultSim);
    const preview = run.mode === 'preview';
    must<HTMLElement>('result-kicker').textContent = preview ? 'Preview only — nothing filed' : `Case ${level.code}`;
    must<HTMLElement>('result-stars').textContent = preview ? 'Not filed' : starsText(resultSim.stars);
    must<HTMLElement>('result-title').textContent = copy.title;
    must<HTMLElement>('result-body').textContent = copy.body;
    must<HTMLElement>('result-score').textContent = `${resultSim.score} points · ${resultSim.stats.beats} beats`;
    const lines = must<HTMLElement>('result-lines');
    lines.replaceChildren();
    for (const line of resultSim.breakdown) {
      const item = document.createElement('li');
      item.textContent = `${line.label} — ${line.points}`;
      lines.append(item);
    }
    if (resultSim.breakdown.length === 0) {
      const item = document.createElement('li');
      item.textContent = 'Nothing worth scoring moved.';
      lines.append(item);
    }
    const actions = must<HTMLElement>('result-actions');
    actions.replaceChildren();
    const add = (label: string, className: string, fn: () => void) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      if (className) button.className = className;
      button.addEventListener('click', fn);
      actions.append(button);
    };
    if (preview) {
      add('File this', 'primary', () => startRun('file'));
      add('Keep editing', '', () => {
        phase = 'place';
        stage.setCues([]);
        refresh();
      });
    } else {
      if (resultSim.status === 'success') {
        const prev = save.best[level.id] ?? { score: 0, stars: 0 };
        save.best[level.id] = {
          score: Math.max(prev.score, resultSim.score),
          stars: Math.max(prev.stars, resultSim.stars),
        };
        persist();
        foley.success();
      } else foley.failure();
      add('Try again', 'primary', () => {
        phase = 'place';
        stage.setCues([]);
        refresh();
        say('Same pieces, ready to file again.');
      });
      add('Clear desk', '', clearDesk);
      add('Next case', '', () => {
        const index = levels.findIndex((entry) => entry.id === level.id);
        openCase(levels[(index + 1) % levels.length].id);
      });
      add('Cases', '', showTitle);
    }
    app.dataset.phase = phase;
    result.hidden = false;
    banner.hidden = !preview;
    must<HTMLButtonElement>('skip').hidden = true;
    say(`${copy.title}. ${resultSim.score} points.`);
    renderCases();
  };

  const showTitle = () => {
    phase = 'title';
    run = null;
    refresh();
  };

  must<HTMLButtonElement>('to-desk').addEventListener('click', beginPlace);
  must<HTMLButtonElement>('cases').addEventListener('click', showTitle);
  must<HTMLButtonElement>('rotate').addEventListener('click', rotate);
  must<HTMLButtonElement>('lift').addEventListener('click', lift);
  must<HTMLButtonElement>('preview').addEventListener('click', () => startRun('preview'));
  must<HTMLButtonElement>('file').addEventListener('click', () => startRun('file'));
  must<HTMLButtonElement>('clear').addEventListener('click', clearDesk);
  must<HTMLButtonElement>('skip').addEventListener('click', () => {
    if (!run) return;
    run.skipped = true;
    run.heard = run.result.cues.length;
    stage.apply(999);
    showResult();
  });
  must<HTMLButtonElement>('mute').addEventListener('click', () => {
    save.muted = !save.muted;
    persist();
    soundOn();
    if (!save.muted) {
      foley.unlock();
      foley.tap();
    }
  });
  must<HTMLButtonElement>('motion').addEventListener('click', () => {
    save.reduced = !reducedOn;
    persist();
    motionOn();
    if (run && phase === 'play') run.ms = playbackMs();
  });
  must<HTMLButtonElement>('tut-skip').addEventListener('click', () => {
    save.tutorialDone = true;
    persist();
    showTutorial();
    stage.setTutorialCell(null);
  });
  must<HTMLButtonElement>('tut-next').addEventListener('click', () => {
    if (!level.tutorial) return;
    if (tutorialStep >= level.tutorial.length - 1) {
      save.tutorialDone = true;
      persist();
    } else tutorialStep += 1;
    showTutorial();
    stage.setTutorialCell(tutorialCell());
  });

  canvas.addEventListener('pointerdown', (event) => {
    foley.unlock();
    if (phase !== 'place') return;
    const cell = stage.pick(event.clientX, event.clientY);
    if (!cell) return;
    event.preventDefault();
    activateCell(cell);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch' || phase !== 'place') return;
    hover = stage.pick(event.clientX, event.clientY);
    if (hover) status.textContent = describe(hover);
    syncCursor();
  });
  canvas.addEventListener('pointerleave', () => {
    hover = null;
    syncCursor();
  });

  window.addEventListener('keydown', (event) => {
    if (event.target instanceof HTMLElement && event.target.tagName === 'INPUT') return;
    if (event.key === 'Escape') {
      if (phase === 'result' || phase === 'brief') showTitle();
      return;
    }
    if (phase !== 'place') return;
    const key = event.key.toLowerCase();
    if (key === 'r') {
      event.preventDefault();
      rotate();
    } else if (key === 'backspace' || key === 'delete') {
      event.preventDefault();
      lift();
    } else if (key === 'p') {
      event.preventDefault();
      startRun('preview');
    } else if (key === 'f') {
      event.preventDefault();
      startRun('file');
    } else if (key === 'enter') {
      event.preventDefault();
      activateCell(focus);
    } else if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(key)) {
      event.preventDefault();
      const next = { ...focus };
      if (key === 'arrowup' || key === 'w') next.y -= 1;
      if (key === 'arrowdown' || key === 's') next.y += 1;
      if (key === 'arrowleft' || key === 'a') next.x -= 1;
      if (key === 'arrowright' || key === 'd') next.x += 1;
      if (next.x >= 0 && next.y >= 0 && next.x < level.cols && next.y < level.rows) focus = next;
      hover = null;
      status.textContent = describe(focus);
      syncCursor();
    } else if (key >= '1' && key <= '7') {
      const kind = PROP_ORDER[Number(key) - 1];
      if (kind && level.inventory[kind] > 0 && remaining(kind) > 0) {
        selectedKind = kind;
        selectedId = null;
        refresh();
      }
    }
  });

  window.addEventListener('pointerdown', () => foley.unlock(), { once: false });

  const frame = (now: number) => {
    if (run && phase === 'play') {
      const ticks = ticksNow(now);
      stage.apply(run.skipped ? 999 : ticks);
      if (!run.skipped) {
        while (run.heard < run.result.cues.length && run.result.cues[run.heard].t <= ticks) {
          foley.fromCue(run.result.cues[run.heard]);
          run.heard += 1;
        }
      }
      const met = metNow(run.result, ticks);
      renderObjectives(met.ids, met.airmail);
      if (now - run.start >= runLength(run.result)) showResult();
    }
    stage.render();
    requestAnimationFrame(frame);
  };

  const resize = () => {
    const rect = canvas.parentElement?.getBoundingClientRect();
    if (!rect) return;
    stage.resize(rect.width, rect.height);
  };
  resize();
  new ResizeObserver(resize).observe(must<HTMLElement>('stage'));

  motionOn();
  soundOn();
  stage.setLevel(level);
  refresh();
  requestAnimationFrame(frame);

  const api = {
    place(kind: string, x: number, y: number, facingDir: number) {
      if (!isDir(facingDir)) return { ok: false, error: 'bad facing' };
      if (!PROP_ORDER.includes(kind as PropKind)) return { ok: false, error: 'bad prop' };
      const prop = kind as PropKind;
      if (phase !== 'place') beginPlace();
      if (remaining(prop) <= 0) return { ok: false, error: 'empty tray' };
      if (!canPlace(level, x, y, placements)) return { ok: false, error: 'blocked' };
      selectedKind = prop;
      selectedId = null;
      dir = facingDir;
      placements = [...placements, { id: `p${seq++}`, kind: prop, x, y, dir: facingDir }];
      refresh();
      return { ok: true };
    },
    project: (x: number, y: number) => stage.project(x, y),
    preview: () => startRun('preview'),
    file: () => startRun('file'),
    reset: () => clearDesk(),
    tryAgain: () => {
      phase = 'place';
      stage.setCues([]);
      refresh();
    },
    load: (id: string) => openCase(id),
    dismissTutorial: () => {
      save.tutorialDone = true;
      persist();
      showTutorial();
    },
    dismissBrief: () => beginPlace(),
    setMuted: (value: boolean) => {
      save.muted = value;
      persist();
      soundOn();
    },
    setReduced: (value: boolean) => {
      save.reduced = value;
      persist();
      motionOn();
    },
    state: () => ({
      phase,
      levelId: level.id,
      score: run?.result.score ?? null,
      stars: run?.result.stars ?? null,
      status: run?.result.status ?? null,
      failReason: run?.result.failReason ?? null,
      placements: placements.map((p) => ({ kind: p.kind, x: p.x, y: p.y, dir: p.dir })),
      muted: save.muted,
      reduced: reducedOn,
      tutorial: !save.tutorialDone,
    }),
  };
  window.__tcb = api;
}

declare global {
  interface Window {
    __tcb?: {
      place: (kind: string, x: number, y: number, dir: number) => { ok: boolean; error?: string };
      project: (x: number, y: number) => { x: number; y: number } | null;
      preview: () => void;
      file: () => void;
      reset: () => void;
      tryAgain: () => void;
      load: (id: string) => void;
      dismissTutorial: () => void;
      dismissBrief: () => void;
      setMuted: (value: boolean) => void;
      setReduced: (value: boolean) => void;
      state: () => {
        phase: string;
        levelId: string;
        score: number | null;
        stars: number | null;
        status: string | null;
        failReason: string | null;
        placements: { kind: PropKind; x: number; y: number; dir: number }[];
        muted: boolean;
        reduced: boolean;
        tutorial: boolean;
      };
    };
  }
}
