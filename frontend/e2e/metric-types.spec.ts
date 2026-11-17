import { expect, test } from '@playwright/test';
import { en } from '../src/i18n/en';
import { organizationToday } from '../src/features/board/organizationDate';
import { ADMIN_EMAIL, displayName, signInAs } from './auth';
import { addDays, apiAs, uniqueSuffix } from './api';

/*
 * A metric type from definition to a coloured tile and back to a metric of
 * the board's own: an administrator adds the type with a threshold, a team's
 * leader creates a metric linked to it, a member records a value at the
 * coming meeting, and the leader then detaches the metric, which keeps its
 * colour.
 *
 * Metric type names are unique company-wide and the stack keeps its data
 * between runs, so the name carries the run's suffix.
 */

/** An English caption with its placeholders filled in. */
function caption(template: string, values: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? '');
}

test('a metric type is defined, followed by a board, recorded there and detached', async ({
  page,
  request,
}) => {
  const suffix = uniqueSuffix();
  const leader = `e2e.lead.${suffix}@example.com`;
  const member = `e2e.member.${suffix}@example.com`;
  const name = `Availability ${suffix}`;

  const admin = await apiAs(request, ADMIN_EMAIL);
  const team = await admin.registerTeam(`E2E Types ${suffix}`, leader);
  await admin.addMember(team.id, member);
  await admin.openMeeting(team.id, addDays(organizationToday(), 3));

  // The administrator defines the type and its threshold in the catalogue.
  await signInAs(page, ADMIN_EMAIL);
  await page.goto('/metric-types');
  await expect(page.getByRole('heading', { name: en.metricTypes.heading })).toBeVisible();
  // No add form on the page itself: it opens in a dialog.
  await expect(page.getByLabel(en.metrics.nameLabel)).toBeHidden();
  await page.getByRole('button', { name: en.metricTypes.add, exact: true }).click();
  const adding = page.getByRole('dialog', { name: en.metricTypes.add });
  await adding.getByLabel(en.metrics.nameLabel).fill(name);
  await adding.getByLabel(en.metrics.unitLabel).fill('%');
  await adding.getByLabel(en.metrics.decimalsLabel).fill('1');
  await adding.getByLabel(en.metrics.directionLabel).selectOption('higher_is_better');
  await adding.getByRole('button', { name: en.metrics.add, exact: true }).click();
  await expect(adding).toBeHidden();
  const row = page
    .getByRole('list', { name: en.metricTypes.listLabel })
    .getByRole('listitem')
    .filter({ hasText: name });
  await expect(row).toBeVisible();

  await page
    .getByRole('button', { name: caption(en.metrics.changeThresholdLabel, { name }) })
    .click();
  const dialog = page.getByRole('dialog', {
    name: caption(en.metrics.thresholdHeading, { name }),
  });
  await dialog.getByLabel(en.metrics.effectiveFromLabel).fill('2026-01-01');
  // A target value with tolerances: green from 99 %, amber from 95 %.
  await dialog.getByLabel(en.metrics.targetValueLabel, { exact: true }).fill('100');
  await dialog.getByLabel(en.metrics.greenPctLabel, { exact: true }).fill('1');
  await dialog.getByLabel(en.metrics.amberPctLabel, { exact: true }).fill('5');
  await dialog.getByLabel(en.metrics.reasonLabel).fill('Company plan');
  await dialog.getByRole('button', { name: en.metrics.recordThreshold }).click();
  await expect(dialog).toBeHidden();
  const threshold = caption(en.threshold.target_higher_is_better, {
    target: '100.0 %',
    green: '1',
    amber: '5',
  });
  await expect(row).toContainText(threshold);

  // The leader creates a metric linked to it, under the type's name.
  await signInAs(page, leader);
  await page.goto(`/teams/${team.id}/metrics`);
  await page.getByRole('button', { name: en.metrics.create }).click();
  const create = page.getByRole('dialog', { name: en.metrics.create });
  await create.getByRole('button', { name: en.createMetric.next, exact: true }).click();
  await create.getByRole('radio', { name, exact: true }).check();
  await create.getByRole('button', { name: en.createMetric.next, exact: true }).click();
  await expect(create.getByLabel(en.metrics.nameLabel)).toHaveValue(name);
  await expect(create.getByLabel(en.metrics.unitLabel)).toBeHidden();
  await create.getByLabel(en.metrics.ownerLabel).selectOption({ label: displayName(member) });
  await create.getByRole('button', { name: en.metrics.add, exact: true }).click();
  await expect(create).toBeHidden();
  const setting = page.getByRole('listitem').filter({ hasText: name });
  await expect(setting).toContainText(caption(en.metrics.linkedTo, { name }));
  await expect(setting).toContainText(threshold);
  await expect(
    page.getByRole('button', { name: caption(en.metrics.changeThresholdLabel, { name }) }),
  ).toBeHidden();

  // A member records a value at the coming meeting and sees it judged by the type.
  await signInAs(page, member);
  await page.goto(`/teams/${team.id}`);
  await page.getByRole('button', { name: en.board.record }).click();
  await page.getByRole('textbox', { name: caption(en.recording.valueLabel, { name }) }).fill('97');
  await page.getByRole('textbox', { name: caption(en.recording.commentLabel, { name }) }).click();
  await expect(page.getByText(en.recording.saved).first()).toBeVisible();

  await page.getByRole('button', { name: en.board.showTiles }).click();
  const tile = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name }) });
  await expect(tile).toContainText('97.0 %');
  await expect(tile).toHaveAttribute('data-status', 'amber');
  await expect(tile).toContainText(threshold);

  // The leader detaches it: it keeps the type's threshold as its own.
  await signInAs(page, leader);
  await page.goto(`/teams/${team.id}/metrics`);
  await page.getByRole('button', { name: caption(en.metrics.detachLabel, { name }) }).click();
  const detach = page.getByRole('dialog', { name: caption(en.metrics.detachHeading, { name }) });
  await detach.getByRole('button', { name: en.metrics.detach, exact: true }).click();
  await expect(detach).toBeHidden();
  const detached = page.getByRole('listitem').filter({ hasText: name });
  await expect(detached).not.toContainText(caption(en.metrics.linkedTo, { name }));
  await expect(detached).toContainText(threshold);
  await expect(
    page.getByRole('button', { name: caption(en.metrics.changeThresholdLabel, { name }) }),
  ).toBeVisible();

  await page.goto(`/teams/${team.id}`);
  await expect(
    page.getByRole('listitem').filter({ has: page.getByRole('heading', { name }) }),
  ).toHaveAttribute('data-status', 'amber');
});
