/** A tile's badge and change indicator on their own. */
import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { en } from '../../i18n/en';
import { isPopoverOpen } from '../../test/popoverStub';
import {
  CKIP,
  projectParent,
  RAG_TYPE,
  ragDefinition,
  ragTile,
  threshold,
  tile,
} from './boardFixture';
import { renderWithLanguage } from '../../test/render';
import type { Language } from '../../i18n/languages';
import { pl } from '../../i18n/pl';
import type { Fallback } from '../../api/metrics';
import { ChangeIndicator, FallbackMark, RagChangeIndicator, TileBadge } from './TileMarks';

const PERCENT = { unit: '%', decimals: 1 };

async function indicator(
  change: string | null,
  improvement: boolean | null,
  since: 'previous' | 'four' = 'previous',
  language: Language = 'en',
): Promise<HTMLElement> {
  await renderWithLanguage(
    <ChangeIndicator change={change} improvement={improvement} since={since} metric={PERCENT} />,
    language,
  );
  return screen.getByRole('img');
}

describe('ChangeIndicator', () => {
  it('draws a rise as an up arrow with a plus sign, green when better', async () => {
    const shown = await indicator('5', true);

    expect(shown).toHaveTextContent('▲+5.0 %week');
    expect(shown).toHaveAttribute('data-improvement', 'true');
    expect(shown).toHaveAccessibleName('Since the previous meeting: +5.0 %, better');
  });

  it('draws a fall as a down arrow with a minus sign, red when worse', async () => {
    const shown = await indicator('-2.5', false, 'four');

    expect(shown).toHaveTextContent('▼−2.5 %4 mtgs');
    expect(shown).toHaveAttribute('data-improvement', 'false');
    expect(shown).toHaveAccessibleName('Since four meetings earlier: −2.5 %, worse');
  });

  it('draws no change as a level arrow with no sign, neutral', async () => {
    const shown = await indicator('0', null);

    expect(shown).toHaveTextContent('→0.0 %week');
    expect(shown).toHaveAttribute('data-improvement', 'null');
    expect(shown).toHaveAccessibleName(
      'Since the previous meeting: 0.0 %, neither better nor worse',
    );
  });

  it('draws nothing to compare as a dash and no arrow', async () => {
    const shown = await indicator(null, null, 'four');

    expect(shown).toHaveTextContent('–4 mtgs');
    expect(shown).toHaveAccessibleName('Since four meetings earlier: nothing to compare');
  });

  it('reads in Polish', async () => {
    const shown = await indicator('-2', true, 'four', 'pl');

    expect(shown).toHaveTextContent('▼−2,0 %4 spotk.');
    expect(shown).toHaveAccessibleName('Od czwartego spotkania wstecz: −2,0 %, lepiej');
  });

  it('captions the previous meeting in Polish', async () => {
    const shown = await indicator(null, null, 'previous', 'pl');

    expect(shown).toHaveTextContent('–tydz.');
    expect(shown).toHaveAccessibleName('Od poprzedniego spotkania: brak porównania');
  });
});

/*
 * Hover, focus, Escape, a click elsewhere and one hint at a time are the
 * browser's (`interestfor`, `popover="hint"`); Playwright proves them. Here:
 * the button, its name, and `aria-expanded` following the hint.
 */
describe('TileBadge', () => {
  const TEN = threshold({
    target_value: '10',
    green_pct: '5',
    amber_pct: '10',
    green_lo: '9.5',
    amber_lo: '9',
  });

  async function badge(entry = tile({ threshold: TEN })) {
    await renderWithLanguage(<TileBadge entry={entry} />, 'en');
    const button = screen.getByRole('button');
    const hint = screen.getByRole('tooltip', { hidden: true });
    return { button, hint };
  }

  it('is a button named by its status and target, with its hint collapsed', async () => {
    const { button, hint } = await badge();

    expect(button).toHaveAccessibleName('Amber. Target: 10.0\u00a0%');
    expect(button).toHaveTextContent('Target: 10.0 %');
    expect(button).toHaveAttribute('type', 'button');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).not.toHaveAttribute('aria-describedby');
    expect(isPopoverOpen(hint)).toBe(false);
  });

  it('opens its hint on interest and on a press, both aimed at the hint', async () => {
    const { button, hint } = await badge();

    expect(hint).toHaveAttribute('popover', 'hint');
    expect(button).toHaveAttribute('interestfor', hint.id);
    expect(button).toHaveAttribute('popovertarget', hint.id);
    expect(button).toHaveAttribute('popovertargetaction', 'show');
  });

  it('Tapping the badge shows the threshold', async () => {
    const user = userEvent.setup();
    const { button, hint } = await badge();

    await user.click(button);

    expect(isPopoverOpen(hint)).toBe(true);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(hint).toHaveTextContent(en.status.amber);
    expect(hint).toHaveTextContent('Target value 10.0 % · green −5% · amber −10%');

    // A second press leaves it open: the action is show, not toggle.
    await user.click(button);
    expect(isPopoverOpen(hint)).toBe(true);
    expect(button).toHaveAttribute('aria-expanded', 'true');
  });

  it('is collapsed again when the browser closes the hint', async () => {
    const user = userEvent.setup();
    const { button, hint } = await badge();
    await user.click(button);

    hint.hidePopover();

    await screen.findByRole('button', { expanded: false });
    expect(isPopoverOpen(hint)).toBe(false);
  });

  it('keeps the by-hand mark and says so in its name and its hint', async () => {
    const { button, hint } = await badge(
      tile({ status: 'red', set_by_hand: true, manual_status: 'red', comment: 'Slipped' }),
    );

    expect(button).toHaveAccessibleName('Red. Colour set by hand. Target: ≥\u00a095.0\u00a0%');
    expect(screen.getByText('✎')).toHaveAttribute('aria-hidden', 'true');
    expect(hint).toHaveTextContent(`${en.status.red} · ${en.status.setByHand}`);
  });
});

describe("a RAG metric's badge", () => {
  it("A RAG metric's badge", async () => {
    const { container } = await renderWithLanguage(
      <>
        <TileBadge entry={ragTile()} />
        <TileBadge entry={ragTile({ rag: null, status: 'no_data' })} />
      </>,
      'en',
    );

    const [amber, none] = container.querySelectorAll('[data-status]');
    expect(amber).toHaveAttribute('data-status', 'amber');
    expect(within(amber as HTMLElement).getByText(en.rag.kind)).toHaveAttribute(
      'aria-hidden',
      'true',
    );
    expect(within(amber as HTMLElement).getByText('Amber. RAG status')).toHaveClass(
      'visually-hidden',
    );
    // Only green, amber and red are drawn in their colour; the rest are grey.
    expect(none).toHaveAttribute('data-status', 'no_data');
    expect(within(none as HTMLElement).getByText(en.rag.kind)).toBeInTheDocument();
  });

  it("A RAG metric's badge shows what the colour means", async () => {
    const user = userEvent.setup();
    await renderWithLanguage(<TileBadge entry={ragTile({ rag: 'red', status: 'red' })} />, 'en');
    const button = screen.getByRole('button', { name: 'Red. RAG status' });
    const hint = screen.getByRole('tooltip', { hidden: true });
    expect(button).toHaveTextContent(en.rag.kind);
    // Hovering is the browser's, through this attribute; jsdom has a press.
    expect(button).toHaveAttribute('interestfor', hint.id);

    await user.click(button);

    expect(isPopoverOpen(hint)).toBe(true);
    expect(hint).toHaveTextContent(`${en.status.red} ${RAG_TYPE.red_meaning}`);
  });

  it("A RAG metric's badge without a meaning has no tooltip", async () => {
    const user = userEvent.setup();
    await renderWithLanguage(<TileBadge entry={ragTile({ metric: ragDefinition() })} />, 'en');

    await user.tab();

    expect(document.body).toHaveFocus();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('tooltip', { hidden: true })).not.toBeInTheDocument();
  });
});

describe('RagChangeIndicator', () => {
  it("A RAG metric's indicators", async () => {
    await renderWithLanguage(
      <>
        <RagChangeIndicator current="amber" earlier="red" improvement since="previous" />
        <RagChangeIndicator current="amber" earlier="green" improvement={false} since="four" />
      </>,
      'en',
    );

    const better = screen.getByRole('img', {
      name: 'Since the previous meeting: was Red, better',
    });
    expect(better).toHaveTextContent('▲was Redweek');
    expect(better).toHaveAttribute('data-improvement', 'true');
    const worse = screen.getByRole('img', {
      name: 'Since four meetings earlier: was Green, worse',
    });
    expect(worse).toHaveTextContent('▼was Green4 mtgs');
    expect(worse).toHaveAttribute('data-improvement', 'false');
  });

  it('A RAG status that did not change', async () => {
    await renderWithLanguage(
      <RagChangeIndicator current="green" earlier="green" improvement={null} since="previous" />,
      'en',
    );

    const level = screen.getByRole('img', {
      name: 'Since the previous meeting: was Green, neither better nor worse',
    });
    expect(level).toHaveTextContent('→was Greenweek');
    expect(level).toHaveAttribute('data-improvement', 'null');
  });

  it.each([
    ['now', null, 'red'],
    ['then', 'red', null],
  ] as const)('draws a dash with no status %s', async (_when, current, earlier) => {
    await renderWithLanguage(
      <RagChangeIndicator current={current} earlier={earlier} improvement={null} since="four" />,
      'en',
    );

    expect(
      screen.getByRole('img', { name: 'Since four meetings earlier: nothing to compare' }),
    ).toHaveTextContent('–4 mtgs');
  });
});

// Requirement: A saved fallback is shown with the value (derived-metrics).
describe('the fallback warning', () => {
  const PRJ_042: Fallback = {
    team: CKIP,
    metric: { id: 'metric-prj-042-rag', name: 'RAG Status', ...projectParent('PRJ-042') },
    meeting_id: 'm-ckip-2026-10-06',
    date: '2026-10-06',
  };
  const ENTRY = 'PRJ-042 · RAG Status of CKI-P, from Tue, 6 Oct 2026';

  it('The tile warns', async () => {
    const user = userEvent.setup();
    await renderWithLanguage(<FallbackMark fallback={[PRJ_042]} />, 'en');

    const button = screen.getByRole('button');
    // In words, not by colour alone: the sentence in sight, each source in its name.
    expect(button).toHaveTextContent(en.inherited.fallbackTitle);
    expect(button).toHaveAccessibleName(`${en.inherited.fallbackTitle}: ${ENTRY}`);
    const hint = screen.getByRole('tooltip', { hidden: true });
    expect(button).toHaveAttribute('popovertarget', hint.id);

    await user.click(button);

    expect(isPopoverOpen(hint)).toBe(true);
    expect(within(hint).getByRole('listitem')).toHaveTextContent(ENTRY);
  });

  it('names several sources, in Polish', async () => {
    const other: Fallback = {
      ...PRJ_042,
      metric: { ...PRJ_042.metric, id: 'metric-prj-043-rag', ...projectParent('PRJ-043') },
    };
    await renderWithLanguage(<FallbackMark fallback={[PRJ_042, other]} />, 'pl');

    expect(screen.getByRole('button')).toHaveTextContent(pl.inherited.fallbackTitleSeveral);
    expect(
      within(screen.getByRole('tooltip', { hidden: true })).getAllByRole('listitem', {
        hidden: true,
      }),
    ).toHaveLength(2);
  });

  it('says nothing without a fallback', async () => {
    const { container } = await renderWithLanguage(<FallbackMark fallback={[]} />, 'en');

    expect(container).toBeEmptyDOMElement();
  });
});
