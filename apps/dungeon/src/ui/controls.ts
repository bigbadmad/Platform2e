import type { DungeonState, RollRecord, Direction, DungeonSize } from '../types.js';
import { getState, setState, resetState } from '../state.js';
import { playerView, revealEntrance, revealAll, hideAll } from '../reveal.js';
import {
  createInitialState,
  generateStart,
  generateNext,
  generateAll,
  roomTarget,
} from '../generator.js';
import { track } from '@platform2e/analytics';
import { hashSeed, randomSeed } from '@platform2e/dice';
import { fitView, isRevealMode, setRevealMode } from './map.js';

function readSettings() {
  const level = Math.min(10, Math.max(1, parseInt((document.getElementById('setting-level') as HTMLInputElement).value, 10) || 1));
  const size = (document.getElementById('setting-size') as HTMLSelectElement).value as DungeonSize;
  const startDirection = (document.getElementById('setting-direction') as HTMLSelectElement).value as Direction;
  const seedText = (document.getElementById('setting-seed') as HTMLInputElement).value.trim();
  // A plain number is used as-is so a displayed seed can be typed back in.
  const seed = seedText === '' ? randomSeed() : /^\d+$/.test(seedText) ? Number(seedText) >>> 0 : hashSeed(seedText);
  return { settings: { level, size, startDirection }, seed };
}

export function initControls(): void {
  const btnGenerateAll = document.getElementById('btn-generate-all') as HTMLButtonElement;
  const btnStart = document.getElementById('btn-start') as HTMLButtonElement;
  const btnNext = document.getElementById('btn-next') as HTMLButtonElement;
  const btnFinish = document.getElementById('btn-finish') as HTMLButtonElement;
  const btnFit = document.getElementById('btn-fit') as HTMLButtonElement;
  const btnReset = document.getElementById('btn-reset') as HTMLButtonElement;

  btnGenerateAll.addEventListener('click', () => {
    const { settings, seed } = readSettings();
    setState(() => generateAll(generateStart(createInitialState(settings, seed))));
    track('dungeon_generated', { mode: 'full', size: settings.size, level: settings.level });
  });

  btnStart.addEventListener('click', () => {
    const { settings, seed } = readSettings();
    setState(() => generateStart(createInitialState(settings, seed)));
    track('dungeon_generated', { mode: 'step', size: settings.size, level: settings.level });
  });

  btnNext.addEventListener('click', () => setState(s => generateNext(s)));
  btnFinish.addEventListener('click', () => setState(s => generateAll(s)));
  btnFit.addEventListener('click', () => fitView());

  document.getElementById('btn-reveal')!.addEventListener('click', () => {
    setRevealMode(!isRevealMode());
    renderControls(getState());
  });
  document.getElementById('btn-reveal-entrance')!.addEventListener('click', () => setState(revealEntrance));
  document.getElementById('btn-reveal-all')!.addEventListener('click', () => setState(revealAll));
  document.getElementById('btn-hide-all')!.addEventListener('click', () => {
    if (confirm('Hide everything from the players again? Secret doors you marked found go back to hidden.')) {
      setState(hideAll);
    }
  });

  btnReset.addEventListener('click', () => {
    if (confirm('Start a new dungeon? The current one will be lost unless you saved it.')) {
      resetState();
    }
  });
}

export function renderControls(state: DungeonState): void {
  const settingsPanel = document.getElementById('settings-panel') as HTMLDivElement;
  const generationControls = document.getElementById('generation-controls') as HTMLDivElement;
  const btnNext = document.getElementById('btn-next') as HTMLButtonElement;
  const btnFinish = document.getElementById('btn-finish') as HTMLButtonElement;
  const status = document.getElementById('status-line') as HTMLDivElement;

  settingsPanel.style.display = state.started ? 'none' : '';
  generationControls.style.display = state.started ? 'flex' : 'none';

  const done = state.cursors.length === 0;
  btnNext.disabled = done;
  btnFinish.disabled = done;
  btnNext.textContent = done && state.started ? 'Complete' : 'Generate Next';

  renderRevealControls(state);

  if (state.started) {
    const target = roomTarget(state.settings.size, state.seed);
    status.textContent =
      `Seed ${state.seed} · level ${state.settings.level} · ${state.rooms.length} rooms` +
      (done ? ' · complete' : ` (aiming for ~${target}) · ${state.cursors.length} open`);
  } else {
    status.textContent = '';
  }
}

function renderRevealControls(state: DungeonState): void {
  const view = state.started ? playerView(state) : null;
  const on = isRevealMode() && state.started;

  const btnReveal = document.getElementById('btn-reveal') as HTMLButtonElement;
  btnReveal.textContent = on ? 'Done revealing' : 'Reveal';
  btnReveal.setAttribute('aria-pressed', String(on));
  btnReveal.disabled = !state.started;
  (document.getElementById('reveal-controls') as HTMLDivElement).style.display = on ? '' : 'none';
  (document.getElementById('btn-export-player') as HTMLButtonElement).disabled = !view || view.visible.size === 0;

  const status = document.getElementById('reveal-status') as HTMLDivElement;
  if (!view) {
    status.textContent = '';
    return;
  }
  const seen = view.rooms.length;
  status.textContent =
    `Players can see ${seen} of ${state.rooms.length} rooms.` +
    (view.blocked > 0 ? ` ${view.blocked} shown here but hidden from them behind a secret door nobody has found.` : '');
}

// ── Roll log ────────────────────────────────────────────────────────────────

export function renderRollResults(state: DungeonState): void {
  const container = document.getElementById('roll-results') as HTMLDivElement;
  const scroll = container.scrollTop;
  container.innerHTML = '';

  // Newest first, grouped by step.
  const frag = document.createDocumentFragment();
  let currentStep = -1;
  for (const roll of [...state.rollHistory].reverse()) {
    if (roll.step !== currentStep) {
      currentStep = roll.step;
      const head = document.createElement('div');
      head.className = 'roll-step';
      head.textContent = currentStep === 0 ? 'Entrance' : `Step ${currentStep}`;
      frag.appendChild(head);
    }
    frag.appendChild(buildRollCard(roll, state));
  }
  container.appendChild(frag);
  container.scrollTop = scroll;
}

function buildRollCard(roll: RollRecord, state: DungeonState): HTMLDivElement {
  const card = document.createElement('div');
  card.className = 'roll-card';

  const header = document.createElement('div');
  header.className = 'roll-card-header';

  const tableName = document.createElement('span');
  tableName.className = 'roll-card-table';
  tableName.textContent = roll.note ? `${roll.table} · ${roll.note}` : roll.table;

  const dice = document.createElement('span');
  dice.className = 'roll-card-dice';
  dice.textContent = roll.sides > 0 ? `d${roll.sides}: ${roll.diceResult}` : '';

  header.appendChild(tableName);
  header.appendChild(dice);
  card.appendChild(header);

  const result = document.createElement('div');
  result.className = 'roll-card-result';
  result.textContent = roll.outcome;
  card.appendChild(result);

  if (roll.step < state.stepCount - 1) card.style.opacity = '0.8';
  return card;
}
