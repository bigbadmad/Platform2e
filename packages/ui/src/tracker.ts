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

/** Reuse the tracker tab without navigating away from unsaved work or putting names in URLs. */
export function sendToTracker(data: TrackerTransfer): void {
  try {
    const target = window.open('', 'platform2e-tracker');
    if (!target) throw new Error();
    const url = new URL('../tracker/', location.href);
    const fresh = target.location.href === 'about:blank';
    if (!fresh && target.location.pathname !== url.pathname) throw new Error();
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
  window.name = 'platform2e-tracker';
  function receive() {
    let raw: string | null;
    try { raw = sessionStorage.getItem(inbox); } catch { return; }
    if (raw) preview(raw, () => sessionStorage.removeItem(inbox));
  }
  window.addEventListener(inbox, receive);
  receive();
}
