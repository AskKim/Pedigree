// @vitest-environment jsdom
/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * Pedigree explorer behaviour coverage: the depth selector and its lighter-view escape hatch, the
 * pinch/keyboard zoom contract, the subject dropdown, drilling into an ancestor with the trail
 * breadcrumb and Back control, the lazy Gen 4+ branch loading, and the parent-assignment dialog
 * (candidate link, cancel, and the create-and-link hand-off).
 *
 * The herd is a small explicit five-animal chain instead of the sample workspace so that every slot the
 * assertions touch is known: Kit ← Atlas/Clover, Cedar behind Atlas, Bramble behind Cedar, one
 * unrelated male candidate, and three empty Gen-2 slots that carry Link buttons.
 */

import fs from 'node:fs';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PedigreeScreen } from '../PedigreeScreen';
import type { ActiveSpeciesData } from '../../hooks/workspaceStore/storeFacades';
import { isAnimalArchived } from '../../domain/models';
import type { Animal, PedigreeGenerationDepth } from '../../domain/models';
import type { CoiAnalysis } from '../../domain/pedigreeCalculator';
import { makeCompactSampleSnapshot, makeEmptySnapshot } from '../../domain/__tests__/testFixtures';
import { activeDataFrom } from './activeSpeciesDataFixture';

vi.mock('../FounderAndHeritabilityPanel', () => ({
  FounderAndHeritabilityPanel: ({ subject }: { subject?: Animal }) => (
    <div data-testid="founder-panel-stub">{subject ? `Founder panel · ${subject.name}` : ''}</div>
  ),
}));

/** Module ids this file switches off; the real predicate decides every other id. */
const { HIDDEN_MODULES, FORCED_MODULES } = vi.hoisted(() => ({
  HIDDEN_MODULES: new Set<string>(),
  // `pedigree-cards` is off in the shipped build, so this suite forces it back on to drive the share
  // card it owns; the dedicated hiding case below still wins.
  FORCED_MODULES: new Set<string>(['pedigree-cards']),
}));

vi.mock('@engine/primitives/appConfig', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@engine/primitives/appConfig')>();
  return {
    ...actual,
    isModuleEnabled: (config: Parameters<typeof actual.isModuleEnabled>[0], id: string) =>
      HIDDEN_MODULES.has(id) ? false : FORCED_MODULES.has(id) || actual.isModuleEnabled(config, id),
  };
});

const snapshot = makeCompactSampleSnapshot();
const speciesProfile = snapshot.speciesProfiles[0];
const templates = snapshot.animals.filter((animal) => animal.species === speciesProfile.name);
if (templates.length < 6) throw new Error('sample workspace needs six animals for this suite');

function animalFrom(
  template: Animal,
  overrides: Pick<Animal, 'id' | 'name' | 'sex'> & Partial<Pick<Animal, 'sireId' | 'damId'>>
): Animal {
  return { ...template, sireId: '', damId: '', ...overrides };
}

const kit = animalFrom(templates[0], {
  id: 'ped-kit',
  name: 'Kit',
  sex: 'Female',
  sireId: 'ped-sire',
  damId: 'ped-dam',
});
const sire = animalFrom(templates[1], {
  id: 'ped-sire',
  name: 'Atlas',
  sex: 'Male',
  sireId: 'ped-grandsire',
});
const dam = animalFrom(templates[2], { id: 'ped-dam', name: 'Clover', sex: 'Female' });
const grandSire = animalFrom(templates[3], {
  id: 'ped-grandsire',
  name: 'Cedar',
  sex: 'Male',
  sireId: 'ped-great',
});
const greatSire = animalFrom(templates[4], { id: 'ped-great', name: 'Bramble', sex: 'Male' });
const unrelated = animalFrom(templates[5], { id: 'ped-other', name: 'Willow', sex: 'Male' });

const herd = [kit, sire, dam, grandSire, greatSire, unrelated];
const herdById = new Map(herd.map((animal) => [animal.id, animal]));

const speciesAnimals: ActiveSpeciesData = activeDataFrom(
  makeEmptySnapshot({ speciesProfiles: [speciesProfile], animals: herd }),
  speciesProfile.name
);

function renderPedigree(options?: {
  activeData?: ActiveSpeciesData;
  allAnimals?: Animal[];
  generations?: PedigreeGenerationDepth;
  selectedSubjectId?: string | null;
  liveGenerations?: boolean;
}) {
  const handlers = {
    onSelectSubject: vi.fn(),
    onChangeGenerations: vi.fn(),
    onOpenAnimalInHerd: vi.fn(),
    onToggleIncludePhotoOnPedigree: vi.fn(),
    onSaveAnimal: vi.fn(),
    onLoadPedigreeNeighborhood: vi.fn(async () => [] as Animal[]),
    onCheckPedigreeBranchesHaveAncestors: vi.fn(async () => ({})),
    onUpdateBreederLogo: vi.fn(),
    onIgnoreConflicts: vi.fn(),
    onRestoreConflictAlert: vi.fn(),
  };
  const initialGenerations = options?.generations ?? 3;
  const screenFor = (
    generations: PedigreeGenerationDepth,
    onChangeGenerations: (gens: PedigreeGenerationDepth) => void
  ) => (
    <PedigreeScreen
      activeData={options?.activeData ?? speciesAnimals}
      allAnimals={options?.allAnimals ?? herd}
      speciesProfiles={snapshot.speciesProfiles}
      settings={snapshot.settings}
      selectedSubjectId={options?.selectedSubjectId ?? kit.id}
      generations={generations}
      onSelectSubject={handlers.onSelectSubject}
      onChangeGenerations={onChangeGenerations}
      onOpenAnimalInHerd={handlers.onOpenAnimalInHerd}
      onToggleIncludePhotoOnPedigree={handlers.onToggleIncludePhotoOnPedigree}
      onSaveAnimal={handlers.onSaveAnimal}
      onIgnoreConflicts={handlers.onIgnoreConflicts}
      onRestoreConflictAlert={handlers.onRestoreConflictAlert}
      onLoadPedigreeNeighborhood={handlers.onLoadPedigreeNeighborhood}
      onCheckPedigreeBranchesHaveAncestors={handlers.onCheckPedigreeBranchesHaveAncestors}
      onUpdateBreederLogo={handlers.onUpdateBreederLogo}
    />
  );
  if (options?.liveGenerations) {
    function LiveGenerationsPedigree() {
      const [generations, setGenerations] = useState<PedigreeGenerationDepth>(initialGenerations);
      return screenFor(generations, (next) => {
        handlers.onChangeGenerations(next);
        setGenerations(next);
      });
    }
    render(<LiveGenerationsPedigree />);
  } else {
    render(screenFor(initialGenerations, handlers.onChangeGenerations));
  }
  return handlers;
}

const originalMatchMedia = window.matchMedia;

/** Answers a `max-width` media query the way a viewport of `width` px would. */
function stubViewportWidth(width: number) {
  window.matchMedia = vi.fn((query: string) => {
    const match = /max-width:\s*([\d.]+)px/.exec(query);
    const matches = match ? width <= Number(match[1]) : false;
    return {
      matches,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    } as unknown as MediaQueryList;
  }) as unknown as typeof window.matchMedia;
}

function comesBefore(first: HTMLElement, second: HTMLElement): boolean {
  return Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);
}

afterEach(() => {
  cleanup();
  window.matchMedia = originalMatchMedia;
  HIDDEN_MODULES.clear();
  vi.clearAllMocks();
});

describe('PedigreeScreen phone layout order', () => {
  it('PEDIGREE-ORDER-1 puts the controls before the chart at phone width', () => {
    stubViewportWidth(390);
    renderPedigree();

    const chart = screen.getByRole('region', { name: /pedigree chart/ });
    const picker = screen.getByLabelText(`Choose a ${speciesProfile.name.toLowerCase()}`);
    const depthChips = screen.getByRole('button', { name: '5 Gen' });
    const exportButton = screen.getByRole('button', { name: 'Export .HTM / Print PDF' });

    expect(comesBefore(picker, chart)).toBe(true);
    expect(comesBefore(depthChips, chart)).toBe(true);
    expect(comesBefore(exportButton, chart)).toBe(true);
  });

  it('keeps the controls above the tree at desktop width', () => {
    stubViewportWidth(1280);
    renderPedigree();

    const chart = screen.getByRole('region', { name: /pedigree chart/ });
    const picker = screen.getByLabelText(`Choose a ${speciesProfile.name.toLowerCase()}`);
    expect(comesBefore(picker, chart)).toBe(true);
  });
});

describe('PedigreeScreen depth and zoom controls', () => {
  it('PEDIGREE-GEN-BACK-1 offers 3 through 8 generations and choosing 6 then 3 returns the screen to 3 generations', () => {
    const handlers = renderPedigree({ generations: 3, liveGenerations: true });

    for (const depth of [3, 4, 5, 6, 7, 8]) {
      expect(screen.getByRole('button', { name: `${depth} Gen` })).toBeTruthy();
    }
    expect(screen.queryByRole('button', { name: '9 Gen' })).toBeNull();
    expect(screen.getByRole('button', { name: '3 Gen' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('region', { name: /3-generation pedigree chart/ })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '6 Gen' }));
    expect(screen.getByRole('button', { name: '6 Gen' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('On-Demand 6-Gen Mode:')).toBeTruthy();
    expect(screen.getByRole('button', { name: '3 Gen' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '4 Gen' })).toBeTruthy();
    expect(screen.getByRole('region', { name: /6-generation pedigree chart/ })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '3 Gen' }));
    expect(screen.getByRole('button', { name: '3 Gen' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('region', { name: /3-generation pedigree chart/ })).toBeTruthy();
    expect(handlers.onChangeGenerations.mock.calls).toEqual([[6], [3]]);
  });

  it('explains the on-demand branch loading at seven generations', () => {
    renderPedigree({ generations: 7 });
    expect(screen.getByText('On-Demand 7-Gen Mode:')).toBeTruthy();
    expect(document.body.textContent).toContain('2 sheets: Sire & Dam lines');
  });

  it('draws the eight-generation target and shows no cut note', () => {
    renderPedigree({ generations: 8 });
    expect(screen.getByRole('button', { name: '8 Gen' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByText(/Deeper generations are not drawn/)).toBeNull();
    expect(screen.getByRole('region', { name: /8-generation pedigree chart/ })).toBeTruthy();
  });

  it('draws three and four generations when chosen without a floor note', () => {
    renderPedigree({ generations: 3 });
    expect(screen.getByRole('region', { name: /3-generation pedigree chart/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: '3 Gen' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByText(/five generations is the floor/i)).toBeNull();

    cleanup();
    renderPedigree({ generations: 4 });
    expect(screen.getByRole('region', { name: /4-generation pedigree chart/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: '4 Gen' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('steps the zoom by 15%, resets on the label, fits the view and follows the keyboard', () => {
    renderPedigree();
    const subjectRegion = screen.getByRole('region', {
      name: new RegExp(`${kit.name} 3-generation pedigree chart`),
    });
    expect(subjectRegion).toBeTruthy();
    expect(screen.getByRole('button', { name: '100%' })).toBeTruthy();

    fireEvent.click(screen.getByLabelText('Zoom in pedigree'));
    expect(screen.getByRole('button', { name: '115%' })).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Zoom in pedigree'));
    expect(screen.getByRole('button', { name: '130%' })).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Zoom out pedigree'));
    expect(screen.getByRole('button', { name: '115%' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '115%' }));
    expect(screen.getByRole('button', { name: '100%' })).toBeTruthy();

    // jsdom reports a zero-width viewport, so Fit clamps to the 240px minimum against the 1084px
    // three-generation canvas.
    fireEvent.click(screen.getByRole('button', { name: 'Fit' }));
    expect(screen.getByRole('button', { name: '22%' })).toBeTruthy();

    fireEvent.keyDown(subjectRegion, { key: '0' });
    expect(screen.getByRole('button', { name: '100%' })).toBeTruthy();
    fireEvent.keyDown(subjectRegion, { key: '+' });
    expect(screen.getByRole('button', { name: '115%' })).toBeTruthy();
    fireEvent.keyDown(subjectRegion, { key: 'ArrowRight' });
  });
});

describe('PedigreeScreen subject navigation', () => {
  it('switches the subject from the dropdown', () => {
    const handlers = renderPedigree();
    fireEvent.change(screen.getByLabelText(`Choose a ${speciesProfile.name.toLowerCase()}`), {
      target: { value: unrelated.id },
    });
    expect(handlers.onSelectSubject).toHaveBeenCalledWith(unrelated.id);
  });

  it('groups the picker into live and archived animals and opens on a live one', () => {
    const archived = {
      ...animalFrom(templates[0], { id: 'ped-archived', name: 'Old Maple', sex: 'Female' }),
      status: 'Archived' as const,
    };
    const herdWithArchived = [archived, ...herd];
    const data = activeDataFrom(
      makeEmptySnapshot({ speciesProfiles: [speciesProfile], animals: herdWithArchived }),
      speciesProfile.name
    );

    renderPedigree({ activeData: data, selectedSubjectId: null });

    const select = screen.getByLabelText(
      `Choose a ${speciesProfile.name.toLowerCase()}`
    ) as HTMLSelectElement;
    const groups = [...select.querySelectorAll('optgroup')];
    expect(groups.map((group) => group.getAttribute('label'))).toEqual([
      'Active Herd',
      'Archived / Pedigree Ancestors',
    ]);
    const archivedOptions = [...groups[1].querySelectorAll('option')];
    expect(archivedOptions.length).toBeGreaterThan(0);
    for (const option of archivedOptions) {
      expect(option.textContent).not.toContain('[Archived]');
    }
    // The archived animal is listed first in the herd, but the live group comes first in the picker.
    const firstLive = data.animals.find((animal) => !isAnimalArchived(animal));
    expect(groups[0].querySelector('option')?.value).toBe(firstLive?.id);
  });

  it('shows one zoom hint beside the chart with the real range', () => {
    renderPedigree();

    const hint = screen.getByText(/Pinch to zoom or use \+\/- buttons/);
    expect(hint.textContent).toContain('20%–200%');
    // A mouse press-and-drag does nothing, so the hint names the gestures that pan.
    expect(hint.textContent).toContain('Pan: drag with one finger on a touch screen');
    expect(hint.textContent).toContain(
      'scroll with a mouse wheel or scroll bar, or use the arrow keys'
    );
    expect(hint.textContent).not.toContain('Drag inside chart to pan');
    expect(screen.queryByText(/swipe edges to scroll page/)).toBeNull();
  });

  it('drills into an ancestor and steps back with the shared back control', () => {
    const handlers = renderPedigree();

    fireEvent.click(screen.getByRole('button', { name: sire.name }));
    expect(handlers.onSelectSubject).toHaveBeenCalledWith(sire.id);

    // No trail bar below the chart: the shared control on the top bar names where it goes.
    expect(screen.queryByRole('navigation', { name: 'Pedigree trail' })).toBeNull();
    const back = screen.getByRole('button', { name: `Back to ${sire.name}` });
    expect(back.getAttribute('data-back-control')).toBe('');
    expect(back.className).toContain('min-h-[44px]');

    fireEvent.click(back);
    expect(handlers.onSelectSubject).toHaveBeenCalledWith(sire.id);
  });

  it('opens the subject profile from the root card', () => {
    const handlers = renderPedigree();
    fireEvent.click(screen.getByRole('button', { name: kit.name }));
    expect(handlers.onOpenAnimalInHerd).toHaveBeenCalledWith(kit.id);
  });
});

describe('PedigreeScreen lazy Gen 4+ branches', () => {
  it('PEDIGREE-PREVIEW-1 warns before folded generations load and says how many are folded away', () => {
    renderPedigree({ generations: 6 });

    const cue = screen.getByText(/More generations load on demand/);
    expect(cue.textContent).toContain('112 cards are folded away in 8 branches');
    expect(cue.textContent).toContain('Tap a + button to load them');
  });

  it('PEDIGREE-PREVIEW-1 labels the grey cards so they read as design', () => {
    renderPedigree({ generations: 6 });

    const legend = screen.getByRole('note', { name: 'Pedigree card legend' });
    expect(legend.textContent).toContain('Unknown ancestor');
    expect(legend.textContent).toContain('no parent recorded yet');
    expect(legend.textContent).toContain('Dimmed unique ancestor');
    expect(legend.textContent).toContain('spotlight repeated linebred ancestors');
  });

  it('probes the Gen-3 ancestors and expands their branch on demand', async () => {
    const handlers = renderPedigree({ generations: 4 });

    await waitFor(() =>
      expect(handlers.onCheckPedigreeBranchesHaveAncestors).toHaveBeenCalledWith([greatSire.id])
    );
    expect(handlers.onLoadPedigreeNeighborhood).toHaveBeenCalledWith([kit.id], 3);

    const branchToggle = screen.getByRole('button', {
      name: `Expand generation 4 plus ancestors for ${greatSire.name}`,
    });
    fireEvent.click(branchToggle);

    await waitFor(() =>
      expect(handlers.onLoadPedigreeNeighborhood).toHaveBeenCalledWith([greatSire.id], 1)
    );
    expect(
      screen.getByRole('button', {
        name: `Collapse generation 4 plus ancestors for ${greatSire.name}`,
      })
    ).toBeTruthy();
    expect(screen.getByText(/cards rendered/)).toBeTruthy();
  });
});

describe('PedigreeScreen high-zoom ancestor cards', () => {
  it('keeps the canvas generation headings at level 2 under the page h1', () => {
    const originalInnerWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
    stubViewportWidth(390);
    try {
      renderPedigree({ generations: 4 });

      const headings = screen.getAllByRole('heading', { level: 2 });
      expect(headings.map((heading) => heading.textContent?.trim())).toEqual(
        expect.arrayContaining(['Subject (Gen 0)', 'Parents (Gen 1)'])
      );
      expect(document.querySelectorAll('h3')).toHaveLength(0);
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalInnerWidth });
      window.matchMedia = originalMatchMedia;
    }
  });

  it.each([390, 195, 98])(
    'keeps the connected canvas chart with pan and zoom controls in a %i px container',
    (width) => {
      const originalInnerWidth = window.innerWidth;
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
      stubViewportWidth(width);
      try {
        renderPedigree({ generations: 4 });

        const viewport = document.querySelector('.pedigree-pinch-viewport');
        expect(viewport).not.toBeNull();
        expect(document.querySelector('.pedigree-stacked-viewport')).toBeNull();
        expect(document.querySelector('.ped-t')).toBeNull();
        expect(viewport!.getAttribute('aria-label')).toContain('use arrow keys to pan');
        expect(viewport!.querySelectorAll('svg path').length).toBeGreaterThan(0);

        expect(screen.getByRole('button', { name: 'Fit' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Zoom out pedigree' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Zoom in pedigree' })).toBeTruthy();
        expect(screen.getByText(/Pinch to zoom or use \+\/- buttons/)).toBeTruthy();

        const ancestorCards = Array.from(
          viewport!.querySelectorAll<HTMLElement>(
            '[data-pedigree-generation]:not([data-pedigree-generation="0"])'
          )
        );
        expect(ancestorCards.length).toBe(14);
        for (const card of ancestorCards) {
          expect(card.className).toContain('ped-card');
          expect(card.className).toContain('absolute');
        }
        const knownAncestorCards = ancestorCards.filter((card) => card.querySelector('button.ped-name'));
        expect(knownAncestorCards.length).toBeGreaterThan(0);
        for (const card of knownAncestorCards) {
          const top = card.querySelector('.ped-top');
          expect(top).not.toBeNull();
          expect(top?.querySelector('.ped-rel')).not.toBeNull();
          expect(top?.querySelector('button.ped-name')).not.toBeNull();
          expect(card.querySelector('.ped-id')).not.toBeNull();
        }

        // The stacked phone grid and its wrapping rules are gone; the pinch viewport keeps
        // touch-action: none and the canvas cards stay absolutely positioned on the stage.
        const css = fs.readFileSync('src/index.css', 'utf8');
        expect(css).not.toContain('.ped-t ');
        expect(css).toContain('.pedigree-pinch-viewport');
        expect(css).toContain('touch-action: none');
      } finally {
        Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalInnerWidth });
        window.matchMedia = originalMatchMedia;
      }
    }
  );
});

describe('PedigreeScreen high zoom page-card controls', () => {
  it.each([195, 98])(
    'lets page-card buttons and the offspring chip wrap at %i px without clipping',
    (width) => {
      const originalInnerWidth = window.innerWidth;
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
      try {
        const kid: Animal = {
          ...kit,
          id: 'ped-kid',
          name: 'Sprout',
          sex: 'Male',
          sireId: '',
          damId: kit.id,
          tattoo: 'KID-1',
        };
        const family = [...herd, kid];
        const familyData = activeDataFrom(
          makeEmptySnapshot({ speciesProfiles: [speciesProfile], animals: family }),
          speciesProfile.name
        );
        renderPedigree({
          activeData: familyData,
          allAnimals: family,
          generations: 4,
          selectedSubjectId: kit.id,
        });

        for (const name of [
          'Export .HTM / Print PDF',
          'Blank Template',
          /Expand All Gen 4\+|Collapse Gen 4\+/,
          /^Dim Unique/,
        ]) {
          const button = screen.getByRole('button', { name });
          expect(button.className).toContain('pbtn');
        }
        const chip = screen.getByRole('button', { name: /Sprout \(KID-1\)/ });
        expect(chip.className).toContain('ped-k');

        const css = fs.readFileSync('src/index.css', 'utf8');
        expect(css).toMatch(/\.pbtn,\s*\.ped-k,\s*\.shw-e\s*\{[^}]*overflow-wrap:\s*anywhere/);
        expect(css).toMatch(/\.pbtn,\s*\.ped-k,\s*\.shw-e\s*\{[^}]*padding:\s*0/);
        expect(css).toMatch(/\.pbtn\s*\{[^}]*flex-wrap:\s*wrap/);
      } finally {
        Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalInnerWidth });
      }
    }
  );
});

describe('PedigreeScreen parent assignment dialog', () => {
  it('links a chosen candidate into the empty slot', async () => {
    const handlers = renderPedigree();

    const linkButtons = screen.getAllByRole('button', { name: /^Link missing / });
    expect(linkButtons.length).toBeGreaterThan(0);
    const sireOfDam = linkButtons.find((button) =>
      (button.getAttribute('aria-label') ?? '').includes('for slot 2-3')
    );
    if (!sireOfDam) throw new Error('expected the missing sire slot behind the dam');
    fireEvent.click(sireOfDam);

    const dialog = await screen.findByRole('dialog', { name: 'Assign Parent' });
    expect(
      within(dialog).getByText(new RegExp(`^Assign Sire \\(${speciesProfile.maleLabel}\\)`))
    ).toBeTruthy();
    expect(within(dialog).getByText(/Showing Rabbit candidates/)).toBeTruthy();

    const candidate = within(dialog).getByRole('button', { name: new RegExp(`^${unrelated.name}`) });
    fireEvent.click(candidate);

    expect(handlers.onSaveAnimal).toHaveBeenCalledWith(
      expect.objectContaining({ id: dam.id, sireId: unrelated.id, damId: '' })
    );
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Assign Parent' })).toBeNull());
  });

  it('closes the dialog on cancel and hands off to the new-parent editor', async () => {
    const handlers = renderPedigree();

    fireEvent.click(screen.getAllByRole('button', { name: /^Link missing / })[0]);
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Assign Parent' })).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog', { name: 'Assign Parent' })).toBeNull();
    expect(handlers.onSaveAnimal).not.toHaveBeenCalled();

    fireEvent.click(screen.getAllByRole('button', { name: /^Link missing / })[0]);
    const dialog = await screen.findByRole('dialog', { name: 'Assign Parent' });
    fireEvent.click(within(dialog).getByRole('button', { name: /^\+ Create & Link New / }));
    expect(screen.queryByRole('dialog', { name: 'Assign Parent' })).toBeNull();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });
});

describe('PedigreeScreen exports and empty state', () => {
  it('opens the formal pedigree preview and the shareable card preview', async () => {
    renderPedigree();

    fireEvent.click(screen.getByRole('button', { name: 'Export .HTM / Print PDF' }));
    const formal = await screen.findByRole('dialog', {
      name: `3-Generation Pedigree — ${kit.name}`,
    });
    expect(document.querySelector('iframe')?.getAttribute('srcdoc') ?? '').toContain(kit.name);
    fireEvent.click(within(formal).getAllByLabelText('Close preview')[0]);
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: `3-Generation Pedigree — ${kit.name}` })).toBeNull()
    );

    fireEvent.click(screen.getByRole('button', { name: 'Share Card' }));
    expect(
      await screen.findByRole('dialog', { name: `Shareable Pedigree Card — ${kit.name}` })
    ).toBeTruthy();
  });

  it('takes the share card away with the pedigree-cards module', () => {
    HIDDEN_MODULES.add('pedigree-cards');
    renderPedigree();

    expect(screen.queryByRole('button', { name: 'Share Card' })).toBeNull();
    // The formal certificate is a different module and stays.
    expect(screen.getByRole('button', { name: 'Export .HTM / Print PDF' })).toBeTruthy();
  });

  it('opens the blank template preview and re-picks its generation count', async () => {
    renderPedigree();

    fireEvent.click(screen.getByRole('button', { name: 'Blank Template' }));
    const preview = await screen.findByRole('dialog', {
      name: new RegExp(`^Blank 3-Generation Pedigree Template — ${speciesProfile.name}$`),
    });
    fireEvent.click(within(preview).getByRole('button', { name: '5G' }));
    expect(
      await screen.findByRole('dialog', {
        name: new RegExp(`^Blank 5-Generation Pedigree Template — ${speciesProfile.name}$`),
      })
    ).toBeTruthy();
  });

  it('offers a blank template when the species has no animals yet', () => {
    renderPedigree({
      activeData: {
        ...speciesAnimals,
        animals: [],
        activeAnimals: [],
        herdById: new Map(),
        totalRecordCount: 0,
        nonTestingRecordCount: 0,
      },
      selectedSubjectId: null,
    });

    expect(
      screen.getByText(
        new RegExp(`Add a ${speciesProfile.name.toLowerCase()} in the Herd tab`)
      )
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Print / Export Blank Pedigree Template' }));
    expect(
      screen.getByRole('dialog', {
        name: new RegExp(`^Blank 3-Generation Pedigree Template — ${speciesProfile.name}$`),
      })
    ).toBeTruthy();
  });
});

describe('PedigreeScreen parent path and ARBA eligibility words', () => {
  it('names the parent path above the ARBA heading for two animals with no parents', () => {
    const doe = animalFrom(templates[0], { id: 'ped-doe', name: 'Hazel', sex: 'Female' });
    const buck = animalFrom(templates[1], { id: 'ped-buck', name: 'Atlas', sex: 'Male' });
    const sparseCoi: CoiAnalysis = {
      coiFraction: 0,
      coiPercent: 0,
      risk: { code: 'OUTCROSS', label: 'Outcross', guidance: '' },
      sharedAncestors: [],
      knownAncestorsIn3Gen: 0,
      knownAncestorsIn4Gen: 0,
      hasPedigreeCycle: false,
    };
    const pairData = activeDataFrom(
      makeEmptySnapshot({ speciesProfiles: [speciesProfile], animals: [doe, buck] }),
      speciesProfile.name,
      { coiByAnimalId: new Map([[doe.id, sparseCoi]]) }
    );

    renderPedigree({ activeData: pairData, selectedSubjectId: doe.id });

    expect(document.body.textContent).toContain('Unknown');
    const pathSentence = screen.getByText(/Set an animal's own parents in Herd/);
    expect(pathSentence.textContent).toContain(
      'Herd → the animal → Edit → Parents → Sire (Buck) / Dam (Doe) → Save Rabbit'
    );
    expect(pathSentence.textContent).toContain(
      '"More details (optional) — genetics, registry numbers and notes"'
    );
    expect(pathSentence.textContent).toContain(
      "a logged breeding fills the parents of the kits it creates at kindling, never the adult's own."
    );
    expect(screen.getByText(/Incomplete pedigree \(0\/14 3-gen ancestors recorded\)/)).toBeTruthy();
    expect(document.body.textContent).toContain('0.00% reflects missing ancestry');
    const arbaBanner = screen
      .getAllByRole('status')
      .find((node) =>
        (node.textContent ?? '').includes(
          'Not eligible for ARBA show registration yet — 0/14 Gen 1–3 ancestors named'
        )
      );
    if (!arbaBanner) throw new Error('expected the ARBA show registration banner');
    expect(
      pathSentence.compareDocumentPosition(arbaBanner) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });
});
