import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { en } from '../src/i18n/en';
import { pl } from '../src/i18n/pl';
import { LANGUAGE_STORAGE_KEY } from '../src/i18n/languages';
import { THEME_STORAGE_KEY } from '../src/theme/themes';
import { organizationToday } from '../src/features/board/organizationDate';
import { ADMIN_EMAIL, displayName, signInAs } from './auth';
import { addDays, apiAs, isoWeekday, uniqueSuffix } from './api';

/**
 * Pin the language before the app boots, the way the team-board spec does:
 * seeding the remembered choice is the first step of the app's own resolution
 * order, so the run does not depend on the CI browser's advertised locales.
 *
 * Seeds only when nothing is remembered, so a choice the test makes in the app
 * survives a reload rather than being overwritten.
 */
async function useLanguage(page: Page, language: 'en' | 'pl') {
  await page.addInitScript(
    ([key, value]) => {
      if (window.localStorage.getItem(key!) === null) {
        window.localStorage.setItem(key!, value!);
      }
    },
    [LANGUAGE_STORAGE_KEY, language],
  );
}

/**
 * A team of its own for the viewer, who leads it: it meets on the weekday three
 * days from today and has opened no meeting, so the dashboard proposes one.
 * Everything the dashboard shows is recorded data now, so a run sets up what it
 * reads instead of relying on what earlier runs left behind.
 */
async function scene(request: APIRequestContext) {
  const suffix = uniqueSuffix();
  const viewer = `e2e.dashboard.${suffix}@example.com`;
  const today = organizationToday();
  const proposed = addDays(today, 3);
  const admin = await apiAs(request, ADMIN_EMAIL);
  const team = await admin.registerTeam(`E2E Dashboard ${suffix}`, viewer);
  const leader = await apiAs(request, viewer);
  await leader.setSchedule(team.id, isoWeekday(proposed), '13:00');
  return { suffix, viewer, today, proposed, team, teamName: `E2E Dashboard ${suffix}`, leader };
}

function meetingRow(page: Page, teamName: string) {
  return page
    .getByRole('region', { name: en.meetingsTile.heading })
    .getByRole('listitem')
    .filter({ hasText: teamName })
    .filter({ has: page.getByRole('button') });
}

test('the dashboard shows the declarations, the teams and the assigned items', async ({
  page,
  request,
}) => {
  const { viewer, teamName } = await scene(request);
  await useLanguage(page, 'en');
  await signInAs(page, viewer);

  await page.goto('/');

  await expect(page.getByRole('heading', { name: en.dashboard.heroTitle })).toBeVisible();

  // The company declarations, from the API in both languages.
  await expect(page.getByRole('heading', { name: en.declarations.band })).toBeVisible();
  await expect(page.getByRole('heading', { name: en.declarations.mission })).toBeVisible();
  await expect(page.getByText(en.declarations.bandNote)).toBeVisible();
  await expect(
    page.getByText('We are here to change the energy sector for the better'),
  ).toBeVisible();
  const band = page.getByRole('region', { name: en.declarations.band });
  for (const value of ['Effectiveness', 'Innovation', 'Passion', 'Collaboration']) {
    await expect(band.getByText(value, { exact: true })).toBeVisible();
  }
  for (const heading of [en.declarations.values, en.declarations.strategy, en.declarations.goals]) {
    await expect(band.getByRole('heading', { name: heading, exact: true })).toBeVisible();
  }
  await expect(band.getByText('Customer satisfaction: NPS 50+')).toBeVisible();

  // The viewer's team, with its proposed meeting's date, nothing ticking.
  const teams = page.getByRole('region', { name: en.myTeams.heading, exact: true });
  await expect(teams.getByText(teamName).first()).toBeVisible();
  await expect(teams).toContainText(en.myTeams.role_leader);
  await expect(teams.getByRole('timer')).toHaveCount(0);

  // The proposed meeting, not yet opened, and the problems and tasks tile.
  await expect(meetingRow(page, teamName)).toContainText(en.meetingsTile.notOpened);
  const items = page.getByRole('region', { name: en.itemsTile.heading });
  await expect(items.getByText(en.itemsTile.footRight)).toBeVisible();
  await expect(
    items.getByText(en.itemsTile.assignedTo.replace('{{name}}', displayName(viewer))),
  ).toBeVisible();
  await expect(items.getByText(en.itemsTile.empty)).toBeVisible();
});

test('preparing data on a proposed meeting opens it in the recording view', async ({
  page,
  request,
}) => {
  const { viewer, teamName, team, leader } = await scene(request);
  // The board offers the recording view only once it has a metric to record.
  await leader.addMetric(team.id, {
    name: 'Open bugs',
    unit: 'pcs',
    decimals: 0,
    direction: 'lower_is_better',
  });
  await useLanguage(page, 'en');
  await signInAs(page, viewer);
  await page.goto('/');

  const row = meetingRow(page, teamName);
  await expect(row).toContainText(en.meetingsTile.notOpened);
  // Three days ahead, so it is not today's and cannot be started yet.
  await expect(row.getByRole('button', { name: en.meetingsTile.start })).toHaveCount(0);
  await row.getByRole('button', { name: en.meetingsTile.prepare }).click();

  await expect(page).toHaveURL(
    new RegExp(`/teams/${team.id}\\?meeting=[0-9a-f-]{36}&mode=record$`),
  );
  await expect(
    page.getByRole('heading', { name: en.recording.heading.split('{{')[0] }),
  ).toBeVisible();

  // The meeting now exists, so back on the dashboard the row is no longer a proposal.
  await page.goto('/');
  await expect(meetingRow(page, teamName)).not.toContainText(en.meetingsTile.notOpened);
  await expect(meetingRow(page, teamName)).toContainText(
    en.meetingsTile.recorded.replace('{{recorded}}', '0').replace('{{total}}', '1'),
  );
});

test('filling the pulse check opens the answer form', async ({ page, request }) => {
  const { viewer, teamName, team, leader, proposed } = await scene(request);
  const meeting = await leader.openMeeting(team.id, proposed);
  await useLanguage(page, 'en');
  await signInAs(page, viewer);
  await page.goto('/');

  const row = meetingRow(page, teamName);
  await expect(row).toContainText(en.meetingsTile.pulseNotAnswered);
  await row.getByRole('button', { name: en.meetingsTile.fillPulse }).click();

  await expect(page).toHaveURL(
    new RegExp(`/teams/${team.id}\\?meeting=${meeting.id}&view=pulse&mode=answer$`),
  );
  await expect(
    page.getByRole('heading', { name: en.pulse.formHeading.split('{{')[0] }),
  ).toBeVisible();
});

test("an assigned task leads to the board's tasks list", async ({ page, request }) => {
  const { suffix, viewer, teamName, team, leader } = await scene(request);
  const colleague = `e2e.dashboard.colleague.${suffix}@example.com`;
  await leader.addMember(team.id, colleague);
  const members = (await leader.team(team.id)).members;
  const me = members.find((member) => member.email === viewer)!;
  const them = members.find((member) => member.email === colleague)!;
  const summary = `Separate test database ${uniqueSuffix()}`;
  const raised = await leader.raiseTask(team.id, {
    summary,
    responsible_employee_id: me.employee_id,
  });
  // Someone else's, which "Assigned to me" leaves out.
  const theirTask = `Book the room ${suffix}`;
  const theirProblem = `Builds are flaky ${suffix}`;
  await leader.raiseTask(team.id, {
    summary: theirTask,
    responsible_employee_id: them.employee_id,
  });
  await leader.raiseProblem(team.id, {
    summary: theirProblem,
    reason: 'Shared test database',
    responsible_employee_id: them.employee_id,
  });
  await useLanguage(page, 'en');
  await signInAs(page, viewer);
  await page.goto('/');

  const items = page.getByRole('region', { name: en.itemsTile.heading });
  const link = items.getByRole('link', { name: summary });
  await expect(link).toBeVisible();
  await expect(items).toContainText(teamName);
  await link.click();

  await expect(page).toHaveURL(new RegExp(`/teams/${team.id}#task-${raised.id}$`));
  // The task's own entry: in view, marked in words as the one asked for, and focused.
  const entry = page.locator(`#task-${raised.id}`);
  await expect(entry).toBeInViewport();
  await expect(entry).toHaveAttribute('aria-current', 'true');
  await expect(entry).toContainText(en.items.askedFor);
  await expect(
    entry.getByRole('button', { name: en.items.editLabel.replace('{{summary}}', summary) }),
  ).toBeFocused();

  const problems = page.getByRole('region', { name: en.items.problemsHeading, exact: true });
  const tasks = page.getByRole('region', { name: en.items.tasksHeading, exact: true });
  await expect(tasks.getByText(theirTask)).toBeVisible();
  await expect(problems.getByText(theirProblem)).toBeVisible();

  const mine = page.getByRole('button', { name: en.items.mineToggle });
  await expect(mine).toHaveAttribute('aria-pressed', 'false');
  await mine.click();

  await expect(mine).toHaveAttribute('aria-pressed', 'true');
  await expect(tasks.getByRole('listitem')).toHaveCount(1);
  await expect(tasks.getByRole('listitem')).toContainText(summary);
  await expect(problems.getByText(en.items.noProblemsMine)).toBeVisible();
  await expect(problems.getByText(theirProblem)).toHaveCount(0);
  // Every active item is still counted.
  await expect(tasks).toContainText('Open: 2');
  await expect(tasks).toContainText('1 assigned to you');
});

/**
 * A viewer who leads four teams, each with a meeting opened on a later day, so
 * both the My teams and the My board meetings tiles have one more than they show.
 */
async function fourTeams(request: APIRequestContext) {
  const suffix = uniqueSuffix();
  const viewer = `e2e.dashboard.four.${suffix}@example.com`;
  const today = organizationToday();
  const admin = await apiAs(request, ADMIN_EMAIL);
  const teams = [];
  for (const day of [1, 2, 3, 4]) {
    const name = `E2E Four ${day} ${suffix}`;
    teams.push({ ...(await admin.registerTeam(name, viewer)), name });
  }
  // Signed in only now: the development login accepts a recorded employee.
  const leader = await apiAs(request, viewer);
  for (const [index, team] of teams.entries()) {
    await leader.openMeeting(team.id, addDays(today, index + 1));
  }
  return { viewer, teams };
}

test("a team's name leads to its members and its next meeting to its meetings", async ({
  page,
  request,
}) => {
  const { viewer, teams } = await fourTeams(request);
  await useLanguage(page, 'en');
  await signInAs(page, viewer);
  await page.goto('/');

  const tile = page.getByRole('region', { name: en.myTeams.heading, exact: true });
  const first = tile.getByRole('listitem').filter({ hasText: teams[0]!.name });
  await first.getByRole('link', { name: teams[0]!.name }).click();
  await expect(page).toHaveURL(new RegExp(`/teams/${teams[0]!.id}/members$`));
  await expect(
    page.getByRole('heading', {
      name: en.members.heading.replace('{{name}}', teams[0]!.name),
    }),
  ).toBeVisible();
  await page.getByRole('link', { name: en.back.dashboard }).click();

  // The date is the link to the team's meetings; it is the only other link on the row.
  const links = first.getByRole('link');
  await expect(links).toHaveCount(2);
  await links.nth(1).click();
  await expect(page).toHaveURL(new RegExp(`/teams/${teams[0]!.id}/meetings$`));
  await expect(
    page.getByRole('heading', {
      name: en.meetings.heading.replace('{{name}}', teams[0]!.name),
    }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: en.back.dashboard })).toBeVisible();
});

test('the dashboard lists three teams and three meetings, and links to the rest', async ({
  page,
  request,
}) => {
  const { viewer, teams } = await fourTeams(request);
  await useLanguage(page, 'en');
  await signInAs(page, viewer);
  await page.goto('/');

  const teamsTile = page.getByRole('region', { name: en.myTeams.heading, exact: true });
  await expect(teamsTile.getByRole('listitem')).toHaveCount(3);
  await expect(teamsTile).not.toContainText(teams[3]!.name);
  await expect(teamsTile.getByRole('timer')).toHaveCount(0);

  const meetingsTile = page.getByRole('region', { name: en.meetingsTile.heading });
  // A row lists its facts in a list of its own; a row is the item with the actions.
  await expect(
    meetingsTile.getByRole('listitem').filter({ has: page.getByRole('button') }),
  ).toHaveCount(3);
  await expect(meetingsTile).not.toContainText(teams[3]!.name);

  await teamsTile.getByRole('link', { name: en.dashboard.moreTeams }).click();
  await expect(page).toHaveURL(/\/my-teams$/);
  await expect(
    page.getByRole('heading', { level: 1, name: en.personal.teamsHeading }),
  ).toBeVisible();
  await expect(page.getByText(teams[3]!.name)).toBeVisible();

  await page.goto('/');
  await meetingsTile.getByRole('link', { name: en.dashboard.moreMeetings }).click();
  await expect(page).toHaveURL(/\/my-meetings$/);
  await expect(page.getByRole('heading', { name: en.personal.meetingsHeading })).toBeVisible();
  await expect(page.getByText(teams[3]!.name)).toBeVisible();
});

test("today's meeting is started from the dashboard", async ({ page, request }) => {
  const { viewer, teamName, team, leader, today } = await scene(request);
  const meeting = await leader.openMeeting(team.id, today);
  await useLanguage(page, 'en');
  await signInAs(page, viewer);
  await page.goto('/');

  await meetingRow(page, teamName).getByRole('button', { name: en.meetingsTile.start }).click();

  await expect(page).toHaveURL(new RegExp(`/teams/${team.id}\\?meeting=${meeting.id}$`));
  await expect(
    page.getByRole('heading', { name: en.board.heading.replace('{{name}}', teamName) }),
  ).toBeVisible();
});

test('the dashboard reads in Polish and switches back without a reload', async ({ page }) => {
  await signInAs(page);
  await useLanguage(page, 'en');

  await page.goto('/');
  await expect(page.getByRole('heading', { name: en.dashboard.heroTitle })).toBeVisible();

  await page.getByRole('button', { name: en.language.switchToPl }).click();

  await expect(page.getByRole('heading', { name: pl.dashboard.heroTitle })).toBeVisible();
  await expect(page.getByRole('heading', { name: pl.meetingsTile.heading })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'pl');
  // The declarations came from the API carrying both languages, so they follow.
  await expect(page.getByRole('heading', { name: pl.declarations.mission })).toBeVisible();
  await expect(page.getByText('Jesteśmy po to, aby zmieniać energetykę na lepsze')).toBeVisible();

  await page.getByRole('button', { name: pl.language.switchToEn }).click();

  await expect(page.getByRole('heading', { name: en.dashboard.heroTitle })).toBeVisible();
});

test('the theme can be toggled and the choice is remembered', async ({ page }) => {
  await signInAs(page);
  await useLanguage(page, 'en');

  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  await page.getByRole('button', { name: en.theme.switchToLight }).click();

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(
    page.evaluate((key) => window.localStorage.getItem(key), THEME_STORAGE_KEY),
  ).resolves.toBe('light');

  // The remembered choice is applied before the bundle loads, so the reload
  // comes back light rather than flashing dark first.
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.getByRole('button', { name: en.theme.switchToDark })).toBeVisible();
});

test('the header navigates to the team page and back', async ({ page }) => {
  await signInAs(page);
  await useLanguage(page, 'en');

  await page.goto('/');
  const nav = page.getByRole('navigation', { name: en.nav.label });

  const configuration = nav.getByRole('button', { name: en.nav.configuration });
  await configuration.click();
  await expect(configuration).toHaveAttribute('aria-expanded', 'true');
  await nav.getByRole('link', { name: en.nav.teams, exact: true }).click();

  await expect(page).toHaveURL(/\/teams$/);
  await expect(page.getByRole('heading', { name: en.teams.heading, exact: true })).toBeVisible();
  await expect(configuration).toHaveAttribute('aria-current', 'page');

  await nav.getByRole('link', { name: en.nav.dashboard }).click();

  await expect(page.getByRole('heading', { name: en.dashboard.heroTitle })).toBeVisible();
});

test('the navigation names what a person does, and no archive', async ({ page }) => {
  await signInAs(page);
  await useLanguage(page, 'en');

  await page.goto('/');
  const nav = page.getByRole('navigation', { name: en.nav.label });

  await expect(nav.getByRole('link', { name: en.nav.dashboard })).toBeVisible();
  for (const name of [en.nav.myTeams, en.nav.myMeetings, en.nav.myPulse]) {
    await expect(nav.getByRole('link', { name })).toBeVisible();
  }
  await expect(nav.getByText(/archive/i)).toHaveCount(0);

  await nav.getByRole('link', { name: en.nav.myMeetings }).click();
  await expect(page).toHaveURL(/\/my-meetings$/);
  await page.reload();
  await expect(page.getByRole('heading', { name: en.personal.meetingsHeading })).toBeVisible();
});

test('an address nobody recognises lands on the dashboard', async ({ page }) => {
  await signInAs(page);
  await useLanguage(page, 'en');

  await page.goto('/no-such-page');

  await expect(page.getByRole('heading', { name: en.dashboard.heroTitle })).toBeVisible();
});

test('the dashboard has no horizontal scroll on a narrow screen', async ({ page }) => {
  await signInAs(page);
  await useLanguage(page, 'en');
  await page.setViewportSize({ width: 400, height: 900 });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: en.dashboard.heroTitle })).toBeVisible();

  const overflows = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  );
  expect(overflows).toBe(false);
});
