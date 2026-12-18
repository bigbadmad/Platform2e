/** Portable player data. Encounter IDs, targets and dice belong to the receiving tracker. */
export interface PartyMember {
  name: string;
  maxHp: number | null;
  currentHp: number | null;
  modifiers: { kind: 'weapon_speed' | 'spell_casting' | 'dex_reaction' | 'other'; label: string; value: number }[];
  hasted?: boolean;
  slowed?: boolean;
}

export type TrackerTransfer =
  | { version: 1; kind: 'party'; players: PartyMember[] }
  | { version: 1; kind: 'room'; roomId: string; number: number; monster: string; count: number; treasure: string };

const inbox = 'platform2e-tracker-preview';
const windowName = 'platform2e-tracker';

const directory = (path: string): string => path.replace(/index\.html$/, '');

/**
 * Window names outlive navigation, so a tab that went tracker -> dungeon still carries the tracker's name and
 * `window.open` hands back that very tab. Anything holding the name that is not showing the tracker (this
 * page, or another tool's tab) gives the name up, and a fresh window takes its place.
 */
function openTrackerWindow(trackerPath: string): Window | null {
  const target = window.open('', windowName);
  if (!target) return null;
  const isTracker = target.location.href === 'about:blank' || directory(target.location.pathname) === trackerPath;
  if (target !== window && isTracker) return target;
  target.name = '';
  return window.open('', windowName);
}

/** Reuse the tracker tab without navigating away from unsaved work or putting names in URLs. */
export function sendToTracker(data: TrackerTransfer): void {
  try {
    const url = new URL('../tracker/', location.href);
    const target = openTrackerWindow(directory(url.pathname));
    if (!target) throw new Error();
    const fresh = target.location.href === 'about:blank';
    if (target.sessionStorage.getItem(inbox)) {
      alert('Finish the current preview in the tracker first.');
      target.focus();
      return;
    }
    target.sessionStorage.setItem(inbox, JSON.stringify(data));
    if (fresh) {
      target.opener = null;
      target.location.replace(url.href);
    } else {
      target.dispatchEvent(new Event(inbox));
    }
    target.focus();
  } catch {
    alert('Could not open the tracker. Allow pop-ups and browser storage for this site.');
  }
}

export function receiveTrackerTransfers(preview: (raw: string, done: () => void) => void): void {
  window.name = windowName;
  function receive() {
    let raw: string | null;
    try { raw = sessionStorage.getItem(inbox); } catch { return; }
    if (raw) preview(raw, () => sessionStorage.removeItem(inbox));
  }
  window.addEventListener(inbox, receive);
  receive();
}
