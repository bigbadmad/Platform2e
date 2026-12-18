// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';

const rpc = vi.fn();

vi.mock('../sync/supabase.ts', () => ({
  syncAvailable: true,
  getClient: () => ({ rpc }),
  ensureAnonymousUser: vi.fn(),
}));

const SAVED = JSON.stringify({ code: 'ABCDE', secret: 'secret-secret-secret' });

function button(label: string): HTMLButtonElement | undefined {
  return Array.from(document.querySelectorAll<HTMLButtonElement>('.session-bar button'))
    .find((b) => b.textContent?.includes(label));
}

function barText(): string {
  return document.querySelector('.session-bar')?.textContent ?? '';
}

/** A DM whose saved session was deleted by cleanup: the server rejects every call for it. */
async function mountWithExpiredSession() {
  vi.resetModules();
  document.body.innerHTML = '';
  localStorage.clear();
  localStorage.setItem('adnd-tracker-dm-session', SAVED);
  rpc.mockReset();
  rpc.mockImplementation(async (name: string) =>
    name === 'create_session'
      ? { data: 'NEWCD', error: null }
      : { data: null, error: { message: 'invalid session or secret' } });
  const bar = await import('./sessionBar.ts');
  const state = await import('../state.ts');
  bar.mountSessionBar();
  return { bar, state };
}

describe('Forget session', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('offers a way out when End fails because the session no longer exists', async () => {
    await mountWithExpiredSession();
    button('End')!.click();
    await vi.waitFor(() => expect(barText()).toContain('Could not end session: invalid session or secret'));
    expect(barText()).toContain('Use Forget session');
    expect(button('Start online session')).toBeUndefined();
    expect(localStorage.getItem('adnd-tracker-dm-session')).toBe(SAVED);
  });

  it('keeps the session when the DM declines the confirmation', async () => {
    await mountWithExpiredSession();
    vi.stubGlobal('confirm', vi.fn(() => false));
    button('Forget session')!.click();
    expect(localStorage.getItem('adnd-tracker-dm-session')).toBe(SAVED);
    expect(button('End')).toBeDefined();
  });

  it('explains it cannot close the session remotely, clears it, and keeps the encounter', async () => {
    const { state } = await mountWithExpiredSession();
    state.setState({ phase: 'combat', encounterId: 'enc-1', roundNumber: 3, currentSegment: 4 });
    const confirmFn = vi.fn(() => true);
    vi.stubGlobal('confirm', confirmFn);

    button('Forget session')!.click();

    expect(confirmFn.mock.calls[0][0]).toMatch(/cannot close the session on the server/);
    expect(localStorage.getItem('adnd-tracker-dm-session')).toBeNull();
    expect(rpc).not.toHaveBeenCalledWith('close_session', expect.anything());
    expect(button('Start online session')).toBeDefined();
    expect(barText()).toContain('Session forgotten');
    expect(state.getState()).toMatchObject({ phase: 'combat', encounterId: 'enc-1', roundNumber: 3, currentSegment: 4 });
  });

  it('lets the DM start a new session straight away, and after a reload', async () => {
    const { state } = await mountWithExpiredSession();
    vi.stubGlobal('confirm', vi.fn(() => true));
    button('Forget session')!.click();

    button('Start online session')!.click();
    await vi.waitFor(() => expect(barText()).toContain('NEWCD'));
    expect(JSON.parse(localStorage.getItem('adnd-tracker-dm-session')!).code).toBe('NEWCD');
    expect(state.getState()).toBeDefined();

    // Reload: the new session resumes, not the forgotten one.
    vi.resetModules();
    document.body.innerHTML = '';
    const reloaded = await import('./sessionBar.ts');
    reloaded.mountSessionBar();
    expect(barText()).toContain('NEWCD');
    expect(barText()).not.toContain('ABCDE');
  });

  it('stays forgotten after a reload', async () => {
    await mountWithExpiredSession();
    vi.stubGlobal('confirm', vi.fn(() => true));
    button('Forget session')!.click();

    vi.resetModules();
    document.body.innerHTML = '';
    const reloaded = await import('./sessionBar.ts');
    reloaded.mountSessionBar();
    expect(button('Start online session')).toBeDefined();
  });
});
