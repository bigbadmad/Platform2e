import { initAnalytics, track } from '@platform2e/analytics';
import { mountPlatformBar, registerHelp, sendToTracker } from '@platform2e/ui';
import { Generator } from './generator.js';
import { HELP } from './help.js';

declare global {
  interface Window {
    gen: Generator;
    setOne: (ddl: HTMLSelectElement, box: string) => void;
    setRace: (ddl: HTMLSelectElement) => void;
    setClass: (ddl: HTMLSelectElement) => void;
    setLevel: (ddl: HTMLSelectElement) => void;
    setGender: (ddl: HTMLSelectElement) => void;
    setAlignment: (ddl: HTMLSelectElement) => void;
    noRollType: () => void;
    rollerType: () => void;
    exportSheet: () => Promise<void>;
    updateThiefSkills: () => void;
    updateBardSkills: () => void;
  }
}

window.addEventListener('load', () => {
  initAnalytics();
  registerHelp({
    topics: HELP,
    initial: 'character',
    onOpen: (topic) => track('help_opened', { page: 'character', topic }),
  });
  mountPlatformBar('character');

  const roll = document.getElementById('roll') as HTMLInputElement | null;
  if (!roll) return;
  const gen = new Generator(roll);
  window.gen = gen;
  gen.setup();
  document.getElementById('send-tracker')?.addEventListener('click', () => {
    const name = document.querySelector<HTMLInputElement>('#tracker-name')!.value.trim();
    const data = gen.getCharacterData();
    const hp = Number(data.hp);
    if (!name || !Number.isSafeInteger(hp) || hp < 1 || !data.rctnAdj) {
      alert('Enter a character name and generate Dexterity and hit points first.');
      return;
    }
    // A positive reaction bonus reduces the tracker initiative total.
    const value = -Number(data.rctnAdj);
    sendToTracker({ version: 1, kind: 'party', players: [{
      name, maxHp: hp, currentHp: hp,
      modifiers: value ? [{ kind: 'dex_reaction', label: 'DEX reaction', value }] : [],
    }] });
  });

  // Global pass-throughs for inline handlers in index.html
  window.setOne = (ddl, box) => gen.setOne(ddl, box);
  window.setRace = (ddl) => gen.setRace(ddl);
  window.setClass = (ddl) => gen.setClass(ddl);
  window.setLevel = (ddl) => gen.setLevel(ddl);
  window.setGender = (ddl) => gen.setGender(ddl);
  window.setAlignment = (ddl) => gen.setAlignment(ddl);
  window.noRollType = () => gen.dmMode();
  window.rollerType = () => gen.genMode();
  window.exportSheet = () => gen.exportSheet();
  window.updateThiefSkills = () => gen.updateThiefSkills();
  window.updateBardSkills = () => gen.updateBardSkills();
});
