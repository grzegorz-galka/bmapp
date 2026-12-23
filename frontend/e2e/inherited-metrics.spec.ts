import { expect, test } from '@playwright/test';
import { en } from '../src/i18n/en';
import { formatMeetingDate } from '../src/i18n/format';
import { organizationToday } from '../src/features/board/organizationDate';
import { ADMIN_EMAIL, signInAs } from './auth';
import { addDays, apiAs, uniqueSuffix } from './api';

/*
 * Another team's project, followed without copying its number: a management
 * board's leader inherits a delivery team's project RAG status; a member of
 * the delivery team records red, which the management board shows read-only
 * with the date it was recorded. A week later the delivery team has recorded
 * nothing yet, so the management board's percentage of red projects derives
 * from the week before, says so, and keeps saying so on the tile.
 */

test("a board inherits another team's project status and an aggregate falls back to the week before", async ({
  page,
  request,
}) => {
  const suffix = uniqueSuffix();
  const deliveryLeader = `e2e.lead.${suffix}@example.com`;
  const deliveryMember = `e2e.member.${suffix}@example.com`;
  const boardLeader = `e2e.board.${suffix}@example.com`;
  const deliveryName = `E2E Delivery ${suffix}`;
  const code = `INH-${suffix}`;
  const label = `${code} · Health`;
  const aggregateName = 'Red projects';
  const today = organizationToday();
  const lastWeek = addDays(today, -7);

  const admin = await apiAs(request, ADMIN_EMAIL);
  const delivery = await admin.registerTeam(deliveryName, deliveryLeader);
  await admin.addMember(delivery.id, deliveryMember);
  const deliveryMeeting = await admin.openMeeting(delivery.id, lastWeek);
  const ragType = (await admin.metricTypes()).find((type) => type.name === 'RAG Status');
  const project = await admin.addProject(delivery.id, {
    code,
    name: `Project ${code}`,
    manager_email: deliveryLeader,
    start_date: '2026-01-01',
    end_date: '2027-12-31',
  });
  await admin.addMetric(delivery.id, {
    name: 'Health',
    metric_type_id: ragType?.id,
    project_id: project.id,
  });
  const management = await admin.registerTeam(`E2E Management ${suffix}`, boardLeader);
  const managementMeeting = await admin.openMeeting(management.id, lastWeek);

  // The management board's leader inherits the project's status: nothing to define.
  await signInAs(page, boardLeader);
  await page.goto(`/teams/${management.id}/metrics`);
  await page.getByRole('button', { name: en.metrics.create }).click();
  const create = page.getByRole('dialog', { name: en.metrics.create });
  await create.getByRole('radio', { name: en.createMetric.source_inherited }).check();
  await create.getByLabel(en.createMetric.inheritedTeamLabel).selectOption({ label: deliveryName });
  await create.getByLabel(en.createMetric.inheritedMetricLabel).selectOption({ label });
  await create.getByRole('button', { name: en.createMetric.next, exact: true }).click();
  await expect(
    create.getByText(
      en.createMetric.inheritedSummary
        .replace('{{metric}}', label)
        .replace('{{team}}', deliveryName),
    ),
  ).toBeVisible();
  await expect(create.getByLabel(en.metrics.nameLabel)).toBeHidden();
  await create.getByRole('button', { name: en.createMetric.inherit, exact: true }).click();
  await expect(create).toBeHidden();
  await expect(
    page.getByText(en.inherited.from.replace('{{team}}', deliveryName)).first(),
  ).toBeVisible();

  // A member of the delivery team records red on their own board.
  await signInAs(page, deliveryMember);
  await page.goto(`/teams/${delivery.id}?meeting=${deliveryMeeting.id}`);
  await page.getByRole('button', { name: en.board.record }).click();
  const status = page.getByRole('combobox', { name: `RAG status: ${label}` });
  // Choosing an option does not focus the list, and it is leaving it that saves.
  await status.focus();
  await status.selectOption('red');
  const comment = page.getByRole('textbox', { name: `Comment: ${label}` });
  await comment.fill('The supplier is two weeks late');
  await comment.blur();
  await expect(page.getByText(en.recording.saved).first()).toBeVisible();

  // The management board shows it read-only, with the delivery meeting's date.
  const recordedOn = formatMeetingDate(lastWeek, 'en', '');
  await signInAs(page, boardLeader);
  await page.goto(`/teams/${management.id}?meeting=${managementMeeting.id}`);
  const tile = page
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name: label }) });
  await expect(tile).toHaveAttribute('data-status', 'red');
  await expect(tile).toContainText(en.inherited.readAt.replace('{{date}}', recordedOn));
  await page.getByRole('button', { name: en.board.record }).click();
  const row = page.getByRole('row').filter({ has: page.getByRole('rowheader', { name: label }) });
  await expect(row).toContainText(en.inherited.recordedBy.replace('{{team}}', deliveryName));
  await expect(row).toContainText(en.status.red);
  await expect(page.getByRole('combobox', { name: `RAG status: ${label}` })).toHaveCount(0);

  // This week the delivery team has not recorded yet: the percentage reads last week's status.
  const thisWeek = await admin.openMeeting(management.id, today);
  await admin.addMetric(management.id, {
    name: aggregateName,
    unit: '%',
    direction: 'lower_is_better',
    derivation: {
      kind: 'colour_percentage',
      aggregate: { scope: 'projects', metric_type_id: ragType?.id, colour: 'red' },
    },
  });
  await page.goto(`/teams/${management.id}?meeting=${thisWeek.id}`);
  await page.getByRole('button', { name: en.board.record }).click();
  await expect(row).toContainText(en.inherited.noData);
  await page.getByRole('button', { name: `Derive: ${aggregateName}` }).click();
  await expect(page.getByRole('textbox', { name: `Value: ${aggregateName}` })).toHaveValue('100');
  const fallbackEntry = en.inherited.fallbackEntry
    .replace('{{metric}}', label)
    .replace('{{team}}', deliveryName)
    .replace('{{date}}', recordedOn);
  await expect(page.getByText(en.inherited.fallbackNote)).toBeVisible();
  await expect(page.getByText(fallbackEntry)).toBeVisible();
  await expect(page.getByText(en.recording.saved).first()).toBeVisible();

  // Saved with the number: the tile warns everyone who reads the board.
  await page.goto(`/teams/${management.id}?meeting=${thisWeek.id}`);
  const aggregate = page
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name: aggregateName }) });
  await expect(aggregate).toContainText('100');
  await expect(
    aggregate.getByRole('button', {
      name: en.inherited.fallbackLabel.replace('{{name}}', fallbackEntry),
    }),
  ).toBeVisible();
  await expect(tile).toContainText(en.inherited.noData);
});
