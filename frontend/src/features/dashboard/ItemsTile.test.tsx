/**
 * "My teams' problems and tasks": the funnel, the way to each team's lists,
 * and the items assigned to the viewer.
 * See specs/dashboard/spec.md, "The problems and tasks of the viewer's teams",
 * "The tile leads to each team's problems and tasks" and "The items assigned
 * to the viewer".
 */
import { afterEach, describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithLanguage } from '../../test/render';
import { AddressProbe } from '../../test/AddressProbe';
import { changeLanguage } from '../../i18n';
import { en } from '../../i18n/en';
import { pl } from '../../i18n/pl';
import type { AssignedItem } from '../../api/dashboard';
import controls from '../../styles/controls.module.css';
import { ItemsTile } from './ItemsTile';
import { dashboardSummary } from './dashboardFixture';

const summary = dashboardSummary();

/** A class of the shared controls; a missing one must fail, not pass as undefined. */
function control(name: 'button' | 'default' | 'link'): string {
  const resolved = controls[name];
  if (!resolved) throw new Error(`controls.module.css has no .${name}`);
  return resolved;
}
const BUTTON = control('button');
const DEFAULT = control('default');
const LINK = control('link');

afterEach(async () => {
  await changeLanguage('en');
  window.localStorage.clear();
});

async function renderTile(
  { items = summary.assigned_items }: { items?: AssignedItem[] } = {},
  language: 'en' | 'pl' = 'en',
) {
  await renderWithLanguage(
    <>
      <ItemsTile
        funnel={summary.funnel}
        teams={summary.teams}
        items={items}
        name={summary.current_user.display_name}
      />
      <AddressProbe />
    </>,
    language,
  );
}

const address = () => screen.getByTestId('address');
const assigned = () => screen.getByRole('region', { name: en.itemsTile.assignedHeading });

describe('the funnel', () => {
  it('Each stage shows its figures', async () => {
    await renderTile();
    const stages = screen.getAllByRole('listitem').slice(0, 3);

    expect(stages[0]).toHaveTextContent(en.itemsTile.stage_open);
    expect(stages[1]).toHaveTextContent(en.itemsTile.stage_in_progress);
    expect(stages[2]).toHaveTextContent(en.itemsTile.stage_archived);
    // Totals are summed from the split, not sent.
    expect(stages[0]).toHaveTextContent('18');
    expect(stages[1]).toHaveTextContent('11');
    expect(stages[2]).toHaveTextContent('64');
    expect(stages[0]).toHaveTextContent('11 problems · 7 tasks');
    expect(screen.getByText('Across my teams: 3')).toBeInTheDocument();
    expect(screen.getByText(en.itemsTile.footRight)).toBeInTheDocument();
  });

  it('states the stages and the scope in Polish when Polish is active', async () => {
    await renderTile({}, 'pl');

    expect(screen.getByText(pl.itemsTile.stage_archived)).toBeInTheDocument();
    expect(screen.getByText(pl.itemsTile.scope.replace('{{count}}', '3'))).toBeInTheDocument();
  });
});

describe('the lists of each team', () => {
  it('Links lead to the board’s lists', async () => {
    await renderTile();
    const lists = screen.getByRole('region', { name: en.itemsTile.teamLinksHeading });
    const payments = within(lists).getByText('Payments').closest('li')!;

    await userEvent.click(within(payments).getByRole('link', { name: en.itemsTile.problemsLink }));
    expect(address()).toHaveTextContent(/^\/teams\/payments#problems$/);

    await userEvent.click(within(payments).getByRole('link', { name: en.itemsTile.tasksLink }));
    expect(address()).toHaveTextContent(/^\/teams\/payments#tasks$/);

    await userEvent.click(within(payments).getByRole('link', { name: en.itemsTile.archiveLink }));
    expect(address()).toHaveTextContent(/^\/teams\/payments\?view=archived$/);
  });

  it("The dashboard's list links are links", async () => {
    await renderTile();
    const lists = screen.getByRole('region', { name: en.itemsTile.teamLinksHeading });

    const links = within(lists).getAllByRole('link');
    // Three per team, each in the link style and none drawn as a button.
    expect(links).toHaveLength(3 * summary.teams.length);
    for (const link of links) {
      expect(link).toHaveClass(LINK);
      expect(link).not.toHaveClass(BUTTON);
      expect(link).not.toHaveClass(DEFAULT);
      expect(link.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    }
    expect(within(lists).queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('the assigned items', () => {
  it('Assigned items are shown in detail', async () => {
    await renderTile();
    const [task, problem, undated] = within(assigned()).getAllByRole('listitem');

    expect(task).toHaveTextContent(en.items.kind_task);
    expect(task).toHaveTextContent('Skrócić czas realizacji poniżej 5 dni');
    expect(task).toHaveTextContent('Payments');
    expect(task).toHaveTextContent(en.pdca.plan);
    expect(task).toHaveTextContent(/Due \d+ Sept?/);
    expect(task).toHaveTextContent('Metric: Lead time');
    expect(task).toHaveTextContent('From problem: Releases wait for approval');

    expect(problem).toHaveTextContent(en.items.kind_problem);
    expect(problem).toHaveTextContent('Deploy pipeline flaky');
    expect(problem).not.toHaveTextContent(/Metric:|From problem:/);

    expect(undated).toHaveTextContent('Runbook missing');
    expect(undated).toHaveTextContent(en.items.noDueDate);

    expect(screen.getByText('Assigned to Adam Wałek')).toBeInTheDocument();
  });

  it('An overdue item is distinguished', async () => {
    await renderTile();
    const [overdue, onTime] = within(assigned()).getAllByRole('listitem');

    // A word, not only a colour.
    expect(within(overdue!).getByText(en.items.overdue)).toBeInTheDocument();
    expect(onTime).not.toHaveTextContent(en.items.overdue);
    expect(within(assigned()).getAllByText(en.items.overdue)).toHaveLength(1);
  });

  it('An assigned item leads to its list', async () => {
    await renderTile();

    await userEvent.click(
      within(assigned()).getByRole('link', { name: 'Skrócić czas realizacji poniżej 5 dni' }),
    );
    expect(address()).toHaveTextContent(/^\/teams\/payments#task-item-3$/);
    // The board is told where it was opened from, so it can lead back.
    expect(screen.getByTestId('location-state')).toHaveTextContent('"screen":"dashboard"');

    await userEvent.click(within(assigned()).getByRole('link', { name: 'Deploy pipeline flaky' }));
    expect(address()).toHaveTextContent(/^\/teams\/platform-core#problem-item-1$/);
  });

  it('shows a summary as it was typed, whatever the active language', async () => {
    await renderTile({}, 'pl');
    const list = screen.getByRole('region', { name: pl.itemsTile.assignedHeading });

    expect(within(list).getByText('Deploy pipeline flaky')).toBeInTheDocument();
    expect(within(list).getByText(pl.pdca.do)).toBeInTheDocument();
  });

  it("An assigned item's stage is shown, not operated", async () => {
    await renderTile();
    const atDo = within(assigned()).getByText('Deploy pipeline flaky').closest('li')!;

    // Named in words beside the symbol, which is decorative.
    expect(within(atDo).getByText(en.pdca.do)).toBeInTheDocument();
    expect(atDo.querySelector('svg[data-stage="do"]')).toHaveAttribute('aria-hidden', 'true');
    expect(within(assigned()).queryByRole('button')).not.toBeInTheDocument();
  });

  it("Only the viewer's active items are listed", async () => {
    // Which items are the viewer's and active is the server's call; the tile
    // lists exactly those it is given and adds none of the teams' others.
    const [activeTask] = summary.assigned_items;
    await renderTile({ items: [activeTask!] });

    const rows = within(assigned()).getAllByRole('listitem');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent('Skrócić czas realizacji poniżej 5 dni');
    expect(within(assigned()).queryByText('Deploy pipeline flaky')).not.toBeInTheDocument();
    expect(within(assigned()).queryByText('Runbook missing')).not.toBeInTheDocument();
  });

  it('The viewer has no assigned items', async () => {
    await renderTile({ items: [] }, 'pl');
    const list = screen.getByRole('region', { name: pl.itemsTile.assignedHeading });

    expect(within(list).getByText(pl.itemsTile.empty)).toBeInTheDocument();
    expect(within(list).queryByRole('list')).not.toBeInTheDocument();
  });
});
