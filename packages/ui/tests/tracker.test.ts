import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { sendToTracker, type TrackerTransfer } from '../src/index.js';

const data: TrackerTransfer = { version: 1, kind: 'room', roomId: 'r1', number: 1, monster: 'Orc', count: 3, treasure: '' };

function fakeWindow(href: string) {
  const store = new Map<string, string>();
  const url = new URL(href);
  return {
    name: 'platform2e-tracker',
    opener: {} as unknown,
    location: { href, pathname: url.pathname, replace: vi.fn() },
    sessionStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) },
    dispatchEvent: vi.fn(),
    focus: vi.fn(),
    store,
  };
}

describe('sendToTracker', () => {
  let alertFn: ReturnType<typeof vi.fn>;
  let open: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    alertFn = vi.fn();
    open = vi.fn();
    vi.stubGlobal('alert', alertFn);
    vi.stubGlobal('open', open);
    window.history.replaceState(null, '', '/dungeon/');
    window.name = '';
  });

  afterEach(() => vi.unstubAllGlobals());

  it('opens a new tracker window and navigates it', () => {
    const blank = fakeWindow('about:blank');
    open.mockReturnValueOnce(blank);
    sendToTracker(data);
    expect(alertFn).not.toHaveBeenCalled();
    expect(JSON.parse(blank.store.get('platform2e-tracker-preview')!)).toEqual(data);
    expect(blank.location.replace).toHaveBeenCalledWith(`${location.origin}/tracker/`);
  });

  it('reuses an open tracker tab, including one at index.html', () => {
    for (const path of ['/tracker/', '/tracker/index.html']) {
      const tracker = fakeWindow(`${location.origin}${path}`);
      open.mockReset().mockReturnValueOnce(tracker);
      sendToTracker(data);
      expect(tracker.dispatchEvent).toHaveBeenCalled();
      expect(tracker.location.replace).not.toHaveBeenCalled();
    }
    expect(alertFn).not.toHaveBeenCalled();
  });

  it('opens a fresh tracker when this tab still carries the tracker name from an earlier visit', () => {
    // tracker -> dungeon in one tab: window.open('', name) returns the current page.
    window.name = 'platform2e-tracker';
    const blank = fakeWindow('about:blank');
    open.mockImplementation(() => (window.name === 'platform2e-tracker' ? window : blank));
    sendToTracker(data);
    expect(alertFn).not.toHaveBeenCalled();
    expect(window.name).toBe('');
    expect(blank.location.replace).toHaveBeenCalled();
  });

  it('leaves another tool\'s tab alone but takes the tracker name from it', () => {
    const other = fakeWindow(`${location.origin}/character/`);
    const blank = fakeWindow('about:blank');
    open.mockReturnValueOnce(other).mockReturnValueOnce(blank);
    sendToTracker(data);
    expect(alertFn).not.toHaveBeenCalled();
    expect(other.name).toBe('');
    expect(other.location.replace).not.toHaveBeenCalled();
    expect(other.store.size).toBe(0);
    expect(blank.location.replace).toHaveBeenCalled();
  });

  it('still reports a blocked pop-up', () => {
    open.mockReturnValue(null);
    sendToTracker(data);
    expect(alertFn).toHaveBeenCalledWith(expect.stringContaining('Allow pop-ups'));
  });

  it('does not overwrite a preview the tracker has not finished', () => {
    const tracker = fakeWindow(`${location.origin}/tracker/`);
    tracker.store.set('platform2e-tracker-preview', 'pending');
    open.mockReturnValueOnce(tracker);
    sendToTracker(data);
    expect(alertFn).toHaveBeenCalledWith(expect.stringContaining('Finish the current preview'));
    expect(tracker.store.get('platform2e-tracker-preview')).toBe('pending');
  });
});
