import { expect, test } from '@playwright/test';
import { en } from '../src/i18n/en';
import { organizationToday } from '../src/features/board/organizationDate';
import { ADMIN_EMAIL, signInAs } from './auth';
import { addDays, apiAs, uniqueSuffix } from './api';

/*
 * How many of a team's projects' statuses are red, from the definition to the
 * board: the leader creates the percentage over all active projects; a member,
 * with two projects' statuses recorded, derives it, then changes one status
 * and is told what the statuses give now.
 */

test('a leader creates the percentage of red over all projects and a member derives it', async ({
  page,
  request,
}) => {
  const suffix = uniqueSuffix();
  const leader = `e2e.lead.${suffix}@example.com`;
  const member = `e2e.member.${suffix}@example.com`;
  const codes = [`AGA-${suffix}`, `AGB-${suffix}`] as const;
  const name = 'Red projects';

  const admin = await apiAs(request, ADMIN_EMAIL);
  const team = await admin.registerTeam(`E2E Aggregate ${suffix}`, leader);
  await admin.addMember(team.id, member);
  const meeting = await admin.openMeeting(team.id, addDays(organizationToday(), 3));
  const ragType = (await admin.metricTypes()).find((type) => type.name === 'RAG Status');
  const health: string[] = [];
  for (const code of codes) {
    const project = await admin.addProject(team.id, {
      code,
      name: `Project ${code}`,
      manager_email: leader,
      start_date: '2026-01-01',
      end_date: '2027-12-31',
    });
    const metric = await admin.addMetric(team.id, {
      name: 'Health',
      metric_type_id: ragType?.id,
      project_id: project.id,
    });
    health.push(metric.id);
  }
  await admin.recordRag(team.id, meeting.id, health[0]!, 'red', 'Two weeks late');
  await admin.recordRag(team.id, meeting.id, health[1]!, 'green');

  // The leader asks for a share of one colour: no source is named by hand.
  await signInAs(page, leader);
  await page.goto(`/teams/${team.id}/metrics`);
  await page.getByRole('button', { name: en.metrics.create }).click();
  const create = page.getByRole('dialog', { name: en.metrics.create });
  await create.getByRole('radio', { name: en.createMetric.source_derivation }).check();
  await create
    .getByLabel(en.metrics.derivationKindLabel)
    .selectOption({ label: en.metrics.kind_colour_percentage });
  await create.getByRole('radio', { name: en.aggregate.scope_projects }).check();
  await create.getByLabel(en.metrics.typeLabel).selectOption({ label: 'RAG Status' });
  await create.getByLabel(en.aggregate.colourLabel).selectOption({ label: en.status.red });
  await create.getByRole('button', { name: en.createMetric.next, exact: true }).click();
  await create.getByRole('button', { name: en.createMetric.next, exact: true }).click();
  await create.getByLabel(en.metrics.nameLabel).fill(name);
  await expect(create.getByLabel(en.metrics.unitLabel)).toHaveValue('%');
  await expect(create.getByLabel(en.metrics.directionLabel)).toHaveValue('lower_is_better');
  await create.getByRole('button', { name: en.metrics.add, exact: true }).click();
  await expect(create).toBeHidden();

  // A member derives it from the two statuses recorded.
  await signInAs(page, member);
  await page.goto(`/teams/${team.id}`);
  await page.getByRole('button', { name: en.board.record }).click();
  await page.getByRole('button', { name: `Derive: ${name}` }).click();
  const number = page.getByRole('textbox', { name: `Value: ${name}` });
  await expect(number).toHaveValue('50');
  await expect(page.getByText('Red: 1 of 2.')).toBeVisible();

  // Another status turns red: the number stays, and the row says what they give now.
  const second = `${codes[1]} · Health`;
  const status = page.getByRole('combobox', { name: `RAG status: ${second}` });
  await status.focus();
  await status.selectOption('red');
  const comment = page.getByRole('textbox', { name: `Comment: ${second}` });
  await comment.fill('The budget is spent');
  await comment.blur();
  const stale = page.getByText(/^The statuses now give 100/);
  await expect(stale).toBeVisible();
  await expect(number).toHaveValue('50');

  await page.getByRole('button', { name: `Derive: ${name}` }).click();
  await expect(number).toHaveValue('100');
  await expect(stale).toBeHidden();

  await page.getByRole('button', { name: en.board.showTiles }).click();
  const tile = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name }) });
  await expect(tile).toContainText('100');
});
