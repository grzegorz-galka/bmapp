import { expect, test } from '@playwright/test';
import { en } from '../src/i18n/en';
import { organizationToday } from '../src/features/board/organizationDate';
import { ADMIN_EMAIL, signInAs } from './auth';
import { addDays, apiAs, uniqueSuffix } from './api';

/*
 * A project's health as a RAG status, from its definition to the board: the
 * leader adds a project's metric of the standard type "RAG Status" and shows it
 * on the board; a member records red, which waits for its comment; the tile
 * says red and why, and the meeting counts the metric as recorded.
 */

test("a project's RAG status is added, recorded with its reason and shown on the board", async ({
  page,
  request,
}) => {
  const suffix = uniqueSuffix();
  const leader = `e2e.lead.${suffix}@example.com`;
  const member = `e2e.member.${suffix}@example.com`;
  const code = `RAG-${suffix}`;
  const label = `${code} · Health`;
  const reason = 'The supplier is two weeks late';

  const admin = await apiAs(request, ADMIN_EMAIL);
  const team = await admin.registerTeam(`E2E RAG ${suffix}`, leader);
  await admin.addMember(team.id, member);
  await admin.openMeeting(team.id, addDays(organizationToday(), 3));
  const project = await admin.addProject(team.id, {
    code,
    name: 'Billing rewrite',
    manager_email: leader,
    start_date: '2026-01-01',
    end_date: '2027-12-31',
  });

  // The leader adds the metric from the type: nothing asks for a unit or direction.
  await signInAs(page, leader);
  await page.goto(`/teams/${team.id}/projects/${project.id}`);
  await page.getByRole('button', { name: en.projectsAndProducts.detail.addMetric }).click();
  const create = page.getByRole('dialog', { name: en.metrics.create });
  await create.getByRole('radio', { name: 'RAG Status', exact: true }).check();
  await create.getByRole('button', { name: en.createMetric.next, exact: true }).click();
  await create.getByLabel(en.metrics.nameLabel).fill('Health');
  await expect(create.getByLabel(en.metrics.unitLabel)).toBeHidden();
  await expect(create.getByLabel(en.metrics.directionLabel)).toBeHidden();
  await create.getByRole('button', { name: en.metrics.add, exact: true }).click();
  await expect(create).toBeHidden();
  const hidden = page.getByRole('switch', { name: 'Hidden on board: Health' });
  await expect(hidden).toBeChecked();
  await hidden.click();
  await expect(hidden).not.toBeChecked();

  // A member records red: nothing is saved until it has a comment.
  await signInAs(page, member);
  await page.goto(`/teams/${team.id}`);
  await page.getByRole('button', { name: en.board.record }).click();
  const status = page.getByRole('combobox', { name: `RAG status: ${label}` });
  // Choosing an option does not focus the list, and it is leaving it that saves.
  await status.focus();
  await status.selectOption('red');
  const comment = page.getByRole('textbox', { name: `Comment: ${label}` });
  await comment.click();
  const waiting = page.getByText(en.rag.commentNeeded.replace('{{status}}', en.status.red));
  await expect(waiting).toBeVisible();
  await expect(page.getByRole('button', { name: 'Metrics 0/1' })).toBeVisible();
  await comment.fill(reason);
  await comment.blur();
  await expect(page.getByText(en.recording.saved).first()).toBeVisible();
  await expect(waiting).toBeHidden();

  // The tile says red and why, and the metric counts as recorded.
  await page.getByRole('button', { name: en.board.showTiles }).click();
  const tile = page
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name: label }) });
  await expect(tile).toHaveAttribute('data-status', 'red');
  await expect(tile).toContainText(en.status.red);
  await expect(tile).toContainText(reason);
  await expect(page.getByRole('button', { name: 'Metrics 1/1' })).toBeVisible();
});
