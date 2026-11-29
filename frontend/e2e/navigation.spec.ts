/**
 * Requirement: a team's pages lead back to where they were opened from.
 * See specs/dashboard/spec.md and add-navigation-context's design.md.
 *
 * The origin travels in the router's location state, which only a real
 * browser history exercises end to end: a view switch on the board is a
 * history entry of its own, and must carry the origin on.
 */
import { expect, test, type Page } from '@playwright/test';
import { en } from '../src/i18n/en';
import { organizationToday } from '../src/features/board/organizationDate';
import { ADMIN_EMAIL, displayName, signInAs } from './auth';
import { addDays, apiAs, uniqueSuffix } from './api';

test('a board leads back to the screen it was opened from', async ({ page, request }) => {
  const suffix = uniqueSuffix();
  const teamName = `E2E Back ${suffix}`;
  const member = `e2e.back.member.${suffix}@example.com`;
  const admin = await apiAs(request, ADMIN_EMAIL);
  const team = await admin.registerTeam(teamName, `e2e.back.lead.${suffix}@example.com`);
  await admin.addMember(team.id, member);
  await admin.openMeeting(team.id, addDays(organizationToday(), 2));

  await signInAs(page, member);
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: en.nav.label });
  const board = page.getByRole('heading', { name: `Board of ${teamName}` });

  // Opened from My meetings.
  await nav.getByRole('link', { name: en.nav.myMeetings }).click();
  await page
    .getByRole('region', { name: en.meetings.upcomingHeading })
    .getByRole('link')
    .filter({ hasText: teamName })
    .click();
  await expect(board).toBeVisible();

  // The board's own views keep the origin.
  const views = page.getByRole('group', { name: en.pulse.viewSwitchLabel }).getByRole('button');
  await views.nth(1).click();
  await expect(page).toHaveURL(/view=pulse/);
  await views.nth(0).click();
  await expect(page).not.toHaveURL(/view=/);

  await page.getByRole('link', { name: en.back.myMeetings }).click();
  await expect(page).toHaveURL(/\/my-meetings$/);
  await expect(
    page.getByRole('heading', { name: en.personal.meetingsHeading, level: 1 }),
  ).toBeVisible();

  // Opened from the dashboard.
  await nav.getByRole('link', { name: en.nav.dashboard }).click();
  await page
    .getByRole('region', { name: en.itemsTile.teamLinksHeading })
    .getByRole('listitem')
    .filter({ hasText: teamName })
    .getByRole('link', { name: en.itemsTile.archiveLink })
    .click();
  await expect(board).toBeVisible();
  await expect(page.getByRole('link', { name: en.back.dashboard })).toHaveAttribute('href', '/');
});

/*
 * Requirement: the header's menus close the way people expect. The menus are
 * native popovers, so closing them on an outside click and on Escape, and
 * keeping one open at a time, is the browser's work; only a browser proves it.
 */

/** The Configuration button and its destinations, on a signed-in page. */
async function configurationOn(page: Page, path = '/') {
  await signInAs(page);
  await page.goto(path);
  const nav = page.getByRole('navigation', { name: en.nav.label });
  return {
    button: nav.getByRole('button', { name: en.nav.configuration }),
    teams: nav.getByRole('link', { name: en.nav.teams, exact: true }),
  };
}

test('A click outside closes the Configuration group', async ({ page }) => {
  const { button, teams } = await configurationOn(page);
  await button.click();
  await expect(teams).toBeVisible();

  await page.getByRole('heading', { name: en.dashboard.heroTitle }).click();

  await expect(teams).toBeHidden();
  await expect(button).toHaveAttribute('aria-expanded', 'false');
});

test('Escape closes the Configuration group', async ({ page }) => {
  const { button, teams } = await configurationOn(page);
  await button.click();
  // The links arrive with the toggle event, a moment after the click.
  await expect(teams).toBeVisible();
  // Focus inside the group, so its return to the button is the browser's doing.
  await page.keyboard.press('Tab');
  await expect(teams).toBeFocused();

  await page.keyboard.press('Escape');

  await expect(teams).toBeHidden();
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await expect(button).toBeFocused();
});

test('A change of page closes the Configuration group', async ({ page }) => {
  const { button, teams } = await configurationOn(page);
  await page
    .getByRole('navigation', { name: en.nav.label })
    .getByRole('link', { name: en.nav.myTeams })
    .click();
  await expect(page).toHaveURL(/\/my-teams$/);
  await button.click();
  await expect(teams).toBeVisible();

  await page.goBack();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: en.dashboard.heroTitle })).toBeVisible();
  await expect(teams).toBeHidden();
  await expect(button).toHaveAttribute('aria-expanded', 'false');
});

test('Opening one menu closes the other', async ({ page }) => {
  const { button, teams } = await configurationOn(page);
  const accountMenu = page.getByRole('banner').getByRole('button', {
    name: en.auth.accountLabel.replace('{{name}}', displayName(ADMIN_EMAIL)),
  });
  await button.click();
  await expect(teams).toBeVisible();

  await accountMenu.click();

  await expect(accountMenu).toHaveAttribute('aria-expanded', 'true');
  await expect(
    page.getByRole('banner').getByRole('button', { name: en.auth.signOut }),
  ).toBeVisible();
  await expect(teams).toBeHidden();
  await expect(button).toHaveAttribute('aria-expanded', 'false');
});
