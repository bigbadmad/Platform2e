import { track } from '@platform2e/analytics';
import { encodeEncounter } from '../encounter.ts';
import { getRecovery, getState, registerSaveStatus, resolveRecovery } from '../state.ts';
import { btn, el, mount } from './components.ts';

function download(json: string, filename: string): void {
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const link = el('a', { attrs: { href: url, download: filename } });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportEncounter(): void {
  download(encodeEncounter(getState()), 'encounter.json');
  track('tracker_exported');
}

/** Keep this outside the phase screen so silent edits never lose focus. */
export function mountSaveWarning(app: HTMLElement): void {
  const warning = el('aside', { cls: 'save-warning', attrs: { role: 'alert' } });
  warning.append(
    el('strong', { text: 'Encounter unsaved. Export before closing or reloading this tab.' }),
    btn('Export JSON', 'btn btn-secondary', exportEncounter),
  );
  app.before(warning);
  registerSaveStatus(failed => { warning.hidden = !failed; });
}

export function startWithRecovery(app: HTMLElement, start: () => void): void {
  const recovery = getRecovery();
  if (!recovery) return start();

  const panel = el('section', { cls: 'screen' });
  panel.append(
    el('h1', { text: 'Recover encounter' }),
    el('p', { text: 'The saved encounter could not be read. Download the original before replacing it.' }),
    btn('Download original', 'btn btn-secondary', () => download(recovery.raw, 'unreadable-encounter.json')),
  );
  if (recovery.backup) {
    const { phase, roundNumber } = recovery.backup;
    panel.append(btn(`Restore backup (${phase}, round ${roundNumber})`, 'btn btn-primary', () => {
      if (resolveRecovery('backup')) start();
    }));
  }
  panel.append(btn('Reset encounter', 'btn btn-secondary', () => {
    if (confirm('Replace the unreadable save with an empty encounter?') && resolveRecovery('reset')) start();
  }));
  mount(app, panel);
}
