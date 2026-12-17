import '@platform2e/ui/tokens.css';
import '@fortawesome/fontawesome-free/css/fontawesome.min.css';
import '@fortawesome/fontawesome-free/css/solid.min.css';
import './styles.css';
import { initAnalytics, track } from '@platform2e/analytics';
import { mountPlatformBar, registerHelp, setHelpTopic } from '@platform2e/ui';
import { registerRenderer, registerPublisher, getState, setState, startNewRound } from './state.ts';
import { renderSetup } from './ui/setup.ts';
import { renderInitiative } from './ui/initiative.ts';
import { renderTracker } from './ui/tracker.ts';
import { renderLoot } from './ui/loot.ts';
import { mount } from './ui/components.ts';
import { mountSessionBar, publishCurrent } from './ui/sessionBar.ts';
import { dmIsMidEdit } from './ui/editing.ts';
import { maxInitiativeSegment, nextActiveSegment } from './combat.ts';
import { HELP } from './help.ts';
import { mountSaveWarning, startWithRecovery } from './ui/saves.ts';
import { listenForRosters } from './ui/roster.ts';

initAnalytics();
registerHelp({
  topics: HELP,
  initial: 'setup',
  onOpen: (topic) => track('help_opened', { page: 'tracker', topic }),
});
mountPlatformBar('tracker');

const appEl = document.getElementById('app')!;

function renderApp(): void {
  const { phase } = getState();
  setHelpTopic(phase);
  let screen: HTMLElement;

  switch (phase) {
    case 'setup':
      screen = renderSetup();
      break;
    case 'initiative':
      screen = renderInitiative();
      break;
    case 'combat':
      screen = renderTracker();
      break;
    case 'loot':
      screen = renderLoot();
      break;
  }

  mount(appEl, screen);
}

const RENDER_RETRY_MS = 400;
let renderRetry: ReturnType<typeof setTimeout> | null = null;

/**
 * Changes made by the DM render immediately, as before. A change that arrived over the network
 * (a player's declaration) waits until the DM is not mid-edit, then renders once.
 */
function renderRequested(req: { remote?: boolean }): void {
  if (!req.remote) {
    if (renderRetry) clearTimeout(renderRetry);
    renderRetry = null;
    renderApp();
    return;
  }
  if (renderRetry) return;
  const attempt = (): void => {
    if (dmIsMidEdit()) {
      renderRetry = setTimeout(attempt, RENDER_RETRY_MS);
      return;
    }
    renderRetry = null;
    renderApp();
  };
  attempt();
}

startWithRecovery(appEl, () => {
  mountSaveWarning(appEl);
  registerRenderer(renderRequested);
  registerPublisher(publishCurrent);
  renderApp();
  mountSessionBar();
  publishCurrent();
  listenForRosters();
});

// -- Keyboard navigation (combat phase only) -----------------------------------
// Space or → advances to the next segment; when the round is over, starts the next round.
// Ignored when focus is inside any text input so typing is never intercepted.
// Space is also ignored on a focused button or link so keyboard users can still activate it; → always works.

document.addEventListener('keydown', (e: KeyboardEvent) => {
  if (document.querySelector('dialog[open]')) return;
  const { phase, combatants, currentSegment, inSurprisePhase } = getState();
  if (phase !== 'combat') return;

  const target = e.target as HTMLElement;
  if (
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT'
  ) return;

  if (e.key === ' ' && target.closest('button, a, [role="button"]')) return;

  if (e.key === ' ' || e.key === 'ArrowRight') {
    e.preventDefault();
    const maxSeg = maxInitiativeSegment(combatants);
    const nextSeg = nextActiveSegment(combatants, currentSegment, maxSeg, inSurprisePhase);
    if (nextSeg !== null) {
      setState({ currentSegment: nextSeg });
    } else {
      startNewRound();
    }
  }
});
