import { expect, test, type Page } from '@playwright/test';
import { en } from '../src/i18n/en';
import { pl } from '../src/i18n/pl';
import { LANGUAGE_STORAGE_KEY } from '../src/i18n/languages';
import { organizationToday } from '../src/features/board/organizationDate';
import { ADMIN_EMAIL, signInAs } from './auth';
import { addDays, apiAs, uniqueSuffix } from './api';

/*
 * Recording at a meeting, in Polish: a member types values in the Polish
 * format, sees each one's badge with its target and its two changes - since
 * the previous meeting and since four meetings earlier - and sets a status by
 * hand with a comment. A metric hidden on the board is
 * recorded and counted like any other, but has no tile. An older meeting is
 * read-only. Along
 * the way, the board's layout: the navigator on one line, the wider problems
 * and tasks column, and the metric detail clear of the sticky header.
 *
 * The meetings are placed around today, since the editing window is: four,
 * three and two weeks ago (frozen), last week (the latest held) and in three
 * days (next), so the next meeting has four meetings before it.
 */

test('a member records values in Polish and sees them judged', async ({ page, request }) => {
  const suffix = uniqueSuffix();
  const leader = `e2e.lead.${suffix}@example.com`;
  const member = `e2e.member.${suffix}@example.com`;
  const today = organizationToday();

  const admin = await apiAs(request, ADMIN_EMAIL);
  const team = await admin.registerTeam(`E2E Recording ${suffix}`, leader);
  await admin.addMember(team.id, member);
  const fourBack = await admin.openMeeting(team.id, addDays(today, -28));
  await admin.openMeeting(team.id, addDays(today, -21));
  const older = await admin.openMeeting(team.id, addDays(today, -14));
  const held = await admin.openMeeting(team.id, addDays(today, -7));
  await admin.openMeeting(team.id, addDays(today, 3));
  const revenue = await admin.addMetric(team.id, {
    name: 'Przychód',
    unit: '%',
    decimals: 1,
    direction: 'higher_is_better',
  });
  const bugs = await admin.addMetric(team.id, {
    name: 'Otwarte błędy',
    unit: 'szt.',
    decimals: 0,
    direction: 'lower_is_better',
  });
  const staff = await admin.addMetric(team.id, {
    name: 'Zatrudnienie',
    unit: 'os.',
    decimals: 0,
    direction: 'higher_is_better',
    hidden: true,
  });
  const plan = { effective_from: '2026-01-01', reason: 'Plan' };
  // Green from 95 %, amber from 85 %: the target value 100 less 5 % and 15 %.
  await admin.addThreshold(team.id, revenue.id, {
    ...plan,
    target_value: '100',
    green_pct: '5',
    amber_pct: '15',
  });
  await admin.addThreshold(team.id, bugs.id, {
    ...plan,
    target_value: '0',
    green: '5',
    amber: '10',
  });
  await admin.addThreshold(team.id, staff.id, {
    ...plan,
    target_value: '40',
    green_pct: '0',
    amber_pct: '10',
  });
  await admin.recordValue(team.id, held.id, revenue.id, '85');
  await admin.recordValue(team.id, older.id, revenue.id, '80', 'History from the old tool');
  await admin.recordValue(team.id, fourBack.id, revenue.id, '97', 'History from the old tool');

  await page.addInitScript(
    ([key, value]) => window.localStorage.setItem(key!, value!),
    [LANGUAGE_STORAGE_KEY, 'pl'],
  );
  await signInAs(page, member);
  await page.goto(`/teams/${team.id}`);

  // The board opens on the coming meeting; the member records its values.
  await page.getByRole('button', { name: pl.board.record }).click();
  await page.getByRole('textbox', { name: 'Wartość: Przychód' }).fill('95,3');
  await page.getByRole('textbox', { name: 'Komentarz: Przychód' }).click();
  await expect(page.getByText(pl.recording.saved).first()).toBeVisible();
  await page.getByRole('textbox', { name: 'Wartość: Otwarte błędy' }).fill('3');
  await page
    .getByRole('combobox', { name: 'Status: Otwarte błędy' })
    .selectOption({ label: pl.status.red });
  await page.getByRole('textbox', { name: 'Komentarz: Otwarte błędy' }).fill('Krytyczny błąd');
  // The hidden metric is listed for recording like any other.
  await page.getByRole('textbox', { name: 'Wartość: Zatrudnienie' }).fill('38');
  await page.getByRole('textbox', { name: 'Wartość: Przychód' }).click();
  await expect(
    page.getByText(
      pl.recording.completeness.replace('{{recorded}}', '3').replace('{{total}}', '3'),
    ),
  ).toBeVisible();

  // The recording view is a table: the value fields share one left edge,
  // however long each metric's name and unit.
  await page.setViewportSize({ width: 1280, height: 900 });
  const recording = page.getByRole('table');
  // Five columns in the header row; each group's heading spans them all.
  await expect(recording.locator('thead').getByRole('columnheader')).toHaveCount(5);
  const lefts = await Promise.all(
    ['Przychód', 'Otwarte błędy'].map(async (name) => {
      const box = await recording.getByRole('textbox', { name: `Wartość: ${name}` }).boundingBox();
      return box?.x ?? -1;
    }),
  );
  expect(lefts[0]).toBeGreaterThan(0);
  expect(Math.abs(lefts[0]! - lefts[1]!)).toBeLessThan(1);
  // On a phone each metric stacks as a card, and the page does not scroll sideways.
  await page.setViewportSize({ width: 375, height: 800 });
  await expect(recording.getByRole('textbox', { name: 'Wartość: Przychód' })).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 1280, height: 900 });

  // Back on the board: the badges, the two changes, and the colour set by hand.
  await page.getByRole('button', { name: pl.board.showTiles }).click();
  const tile = (name: string) =>
    page.getByRole('listitem').filter({ has: page.getByRole('heading', { name }) });
  const badge = (name: string) => tile(name).getByRole('button', { name: /\. Cel: / });
  await expect(tile('Przychód')).toContainText('95,3 %');
  await expect(badge('Przychód')).toHaveText('Cel: 100,0 %');
  await expect(badge('Przychód')).toHaveAccessibleName(`${pl.status.green}. Cel: 100,0 %`);
  // Since last week's 85: up 10,3, better. Since 97 four meetings back: down 1,7, worse.
  await expect(
    tile('Przychód').getByRole('img', {
      name: 'Od poprzedniego spotkania: +10,3 %, lepiej',
    }),
  ).toBeVisible();
  await expect(
    tile('Przychód').getByRole('img', {
      name: 'Od czwartego spotkania wstecz: −1,7 %, gorzej',
    }),
  ).toBeVisible();
  // The threshold itself is shown over the badge, on hover.
  await badge('Przychód').hover();
  await expect(tile('Przychód').getByRole('tooltip')).toContainText('Wartość docelowa 100,0');
  await expect(badge('Otwarte błędy')).toHaveAccessibleName(
    `${pl.status.red}. Kolor ustawiony ręcznie. Cel: ≤\u00a05\u00a0szt.`,
  );
  await expect(tile('Otwarte błędy')).toContainText('Krytyczny błąd');

  // The hidden metric has no tile, yet it was recorded.
  await expect(page.getByRole('heading', { name: 'Przychód' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Zatrudnienie' })).toHaveCount(0);

  // The metrics switch counts what has a number, as the pulse check counts
  // answers - the hidden metric included.
  await expect(page.getByRole('button', { name: 'Wskaźniki 3/3' })).toBeVisible();

  // The navigator stays on one line, its chooser only as wide as it needs.
  await page.setViewportSize({ width: 1280, height: 900 });
  const navigator = page.getByRole('group', { name: pl.board.navigatorLabel });
  const middles = await navigator.locator(':scope > button, :scope > select').evaluateAll((nodes) =>
    nodes.map((node) => {
      const box = node.getBoundingClientRect();
      return box.top + box.height / 2;
    }),
  );
  expect(middles).toHaveLength(3);
  // On one line: every control centred on the same row, whatever its height.
  expect(Math.max(...middles) - Math.min(...middles)).toBeLessThan(2);

  // A wide window gives the problems and tasks their wider column.
  await page.setViewportSize({ width: 1920, height: 1000 });
  const side = await page
    .locator('[class*="_layout_"]')
    .evaluate((grid) => getComputedStyle(grid).gridTemplateColumns.split(' ').at(-1));
  // 31.2rem, give or take the browser's sub-pixel rounding.
  expect(parseFloat(side ?? '0')).toBeCloseTo(31.2 * 16, 0);
  // The board stays within the shared page width, centred, not stretched.
  const boardWidth = await page
    .locator('[class*="_layout_"]')
    .evaluate((grid) => grid.getBoundingClientRect().width);
  expect(boardWidth).toBeLessThanOrEqual(1420);

  // The detail opens above the sticky header, even scrolled down, and lists
  // the values as a grid dated in ISO.
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.mouse.wheel(0, 400);
  await page.getByRole('button', { name: 'Szczegóły: Przychód' }).click();
  const detail = page.getByRole('dialog', { name: 'Przychód' });
  const heading = detail.getByRole('heading', { name: 'Przychód', level: 2 });
  await expect(heading).toBeVisible();
  const uncovered = await heading.evaluate((node) => {
    const box = node.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + 4, box.top + box.height / 2);
    return hit !== null && node.contains(hit);
  });
  expect(uncovered).toBe(true);
  const grid = detail.getByRole('table', { name: pl.detail.valuesHeading });
  await expect(grid.getByRole('row').nth(1)).toContainText(/^\d{4}-\d{2}-\d{2}95,3\s%/);
  await page.keyboard.press('Escape');
  await expect(detail).toBeHidden();

  // An older meeting is frozen: listed, not recorded.
  await page.getByLabel(pl.board.meetingSelectLabel, { exact: true }).selectOption(older.id);
  await expect(page.getByText(pl.board.frozen)).toBeVisible();
  await expect(page.getByRole('button', { name: pl.board.record })).toBeHidden();
  await page.getByRole('button', { name: pl.board.list }).click();
  await expect(page.getByText(pl.recording.readOnly)).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Wartość: Przychód' })).toBeHidden();
});

/*
 * A derived metric: the member records its two sources, then has "Wylicz"
 * work out their mean, which is saved and judged as a typed number would be.
 */
test('a member derives a mean from two recorded values', async ({ page, request }) => {
  const suffix = uniqueSuffix();
  const leader = `e2e.lead.${suffix}@example.com`;
  const member = `e2e.member.${suffix}@example.com`;
  const admin = await apiAs(request, ADMIN_EMAIL);
  const team = await admin.registerTeam(`E2E Derive ${suffix}`, leader);
  await admin.addMember(team.id, member);
  await admin.openMeeting(team.id, addDays(organizationToday(), 3));
  const metric = (name: string) => ({
    name,
    unit: '%',
    decimals: 1,
    direction: 'higher_is_better',
  });
  const bpw = await admin.addMetric(team.id, metric('OTIF E: BPW'));
  const ckbir = await admin.addMetric(team.id, metric('OTIF E: CKBiR'));
  const otif = await admin.addMetric(team.id, {
    ...metric('OTIF E'),
    derivation: {
      kind: 'mean',
      sources: [
        { team_id: team.id, metric_id: bpw.id },
        { team_id: team.id, metric_id: ckbir.id },
      ],
    },
  });
  // Green from 95 %, amber from 85 %: the mean of 90 and 97 is amber.
  await admin.addThreshold(team.id, otif.id, {
    effective_from: '2026-01-01',
    reason: 'Plan',
    target_value: '100',
    green_pct: '5',
    amber_pct: '15',
  });

  await page.addInitScript(
    ([key, value]) => window.localStorage.setItem(key!, value!),
    [LANGUAGE_STORAGE_KEY, 'pl'],
  );
  await signInAs(page, member);
  await page.goto(`/teams/${team.id}`);
  await page.getByRole('button', { name: pl.board.record }).click();

  const field = (name: string) =>
    page.getByRole('textbox', { name: `Wartość: ${name}`, exact: true });
  const row = (name: string) => page.getByRole('row').filter({ has: field(name) });
  for (const [name, value] of [
    ['OTIF E: BPW', '90'],
    ['OTIF E: CKBiR', '97'],
  ] as const) {
    await field(name).fill(value);
    await field(name).blur();
    await expect(row(name).getByText(pl.recording.saved)).toBeVisible();
  }

  // Only the derived metric offers it.
  await expect(page.getByRole('button', { name: /^Wylicz: / })).toHaveCount(1);
  await page.getByRole('button', { name: 'Wylicz: OTIF E', exact: true }).click();
  await expect(field('OTIF E')).toHaveValue('93,5');
  // The numbers it used are the row's message, on a line of its own under it.
  await expect(page.getByText('Średnia z 2: 90 · 97')).toBeVisible();
  await expect(row('OTIF E').getByText(pl.recording.saved)).toBeVisible();

  // On the board, the derived number is a value like any other, judged by its threshold.
  await page.getByRole('button', { name: pl.board.showTiles }).click();
  const tile = page
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name: 'OTIF E', exact: true }) });
  await expect(tile).toContainText('93,5 %');
  await expect(tile.getByRole('button', { name: /\. Cel: / })).toHaveAccessibleName(
    new RegExp(`^${pl.status.amber}\\. `),
  );
});

/*
 * A weighted mean, in a real browser at 1280 x 800: the recording view lists
 * the metrics under their groups at the board's full width, with no problems
 * and tasks column, keeps a metric's threshold and previous number on one
 * line, and keeps "Wylicz" on the number field's line. The derived value's
 * sources are then read back in the metric detail.
 */
test('a member derives a weighted mean in the full-width recording view', async ({
  page,
  request,
}) => {
  const suffix = uniqueSuffix();
  const leader = `e2e.lead.${suffix}@example.com`;
  const member = `e2e.member.${suffix}@example.com`;
  const today = organizationToday();
  const admin = await apiAs(request, ADMIN_EMAIL);
  const team = await admin.registerTeam(`E2E Weighted ${suffix}`, leader);
  await admin.addMember(team.id, member);
  const held = await admin.openMeeting(team.id, addDays(today, -7));
  await admin.openMeeting(team.id, addDays(today, 3));
  const delivery = await admin.addGroup(team.id, 'Dostawa');
  const quality = await admin.addGroup(team.id, 'Jakość');
  const metric = (name: string, groupId: string | null) => ({
    name,
    unit: '%',
    decimals: 1,
    direction: 'higher_is_better',
    group_id: groupId,
  });
  const bpw = await admin.addMetric(team.id, metric('OTIF E: BPW', delivery.id));
  const ckbir = await admin.addMetric(team.id, metric('OTIF E: CKBiR', delivery.id));
  const otif = await admin.addMetric(team.id, {
    ...metric('OTIF E', quality.id),
    derivation: {
      kind: 'weighted_mean',
      sources: [
        { team_id: team.id, metric_id: bpw.id, weight: '2' },
        { team_id: team.id, metric_id: ckbir.id, weight: '1' },
      ],
    },
  });
  await admin.addMetric(team.id, metric('Uwagi klientów', null));
  await admin.addThreshold(team.id, otif.id, {
    effective_from: '2026-01-01',
    reason: 'Plan',
    target_value: '100',
    green_pct: '5',
    amber_pct: '15',
  });
  // A previous number, so the metric's details carry both parts.
  await admin.recordValue(team.id, held.id, otif.id, '88.5');

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript(
    ([key, value]) => window.localStorage.setItem(key!, value!),
    [LANGUAGE_STORAGE_KEY, 'pl'],
  );
  await signInAs(page, member);
  await page.goto(`/teams/${team.id}`);
  await page.getByRole('button', { name: pl.board.record }).click();

  // The groups head their metrics, in the board's order, the ungrouped last.
  const recording = page.getByRole('table');
  await expect(recording.locator('th[scope="rowgroup"]')).toHaveText([
    'Dostawa',
    'Jakość',
    pl.board.noGroup,
  ]);
  // No problems and tasks column: the table takes the board's width.
  await expect(page.getByRole('complementary', { name: pl.items.listsLabel })).toHaveCount(0);
  await expect(page.locator('[class*="_layout_"]')).toHaveCount(0);

  const field = (name: string) =>
    page.getByRole('textbox', { name: `Wartość: ${name}`, exact: true });
  const row = (name: string) => page.getByRole('row').filter({ has: field(name) });
  for (const [name, value] of [
    ['OTIF E: BPW', '90'],
    ['OTIF E: CKBiR', '96'],
  ] as const) {
    await field(name).fill(value);
    await field(name).blur();
    await expect(row(name).getByText(pl.recording.saved)).toBeVisible();
  }

  // A metric's details stay on one line: its threshold and previous number,
  // at least 60 characters, laid out as a single line box.
  const meta = row('OTIF E').locator('[class*="_metricMeta_"]');
  expect(((await meta.textContent()) ?? '').length).toBeGreaterThanOrEqual(60);
  const lines = await meta.evaluate((node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
  });
  expect(lines).toBe(1);

  // "Wylicz" sits on the number field's line, not wrapped under it.
  const derive = page.getByRole('button', { name: 'Wylicz: OTIF E', exact: true });
  const middle = async (locator: typeof derive) => {
    const box = await locator.boundingBox();
    return box ? box.y + box.height / 2 : -1;
  };
  expect(Math.abs((await middle(derive)) - (await middle(field('OTIF E'))))).toBeLessThan(2);

  // (2 x 90 + 1 x 96) / 3 = 92, saved like a typed number, the weights named.
  await derive.click();
  await expect(field('OTIF E')).toHaveValue(/^92(,0+)?$/);
  await expect(page.getByText(/^Średnia ważona z 2: /)).toBeVisible();
  await expect(row('OTIF E').getByText(pl.recording.saved)).toBeVisible();

  // The detail lists the sources the value came from, with their weights.
  await page.getByRole('button', { name: pl.board.showTiles }).click();
  await page.getByRole('button', { name: 'Szczegóły: OTIF E', exact: true }).click();
  const detail = page.getByRole('dialog', { name: 'OTIF E' });
  await detail.getByText(pl.detail.sourcesHeading, { exact: true }).click();
  const sources = detail.getByRole('table', { name: 'Źródła wskaźnika OTIF E' });
  await expect(sources.getByRole('row')).toHaveCount(3);
  const bpwSource = sources.getByRole('row').filter({ hasText: 'OTIF E: BPW' });
  await expect(bpwSource.getByRole('cell')).toContainText(['E2E Weighted', '', '90', '2']);
  await expect(detail).toContainText(/Wyliczono: 92(,0+)?\s%/);
  // The value recorded is the one its sources give now.
  await expect(detail).not.toContainText('Źródła zmieniły się');
});

/*
 * The threshold definition over a tile's badge: a toggletip the browser opens
 * on hover, on keyboard focus and on a press or a tap (`interestfor` and
 * `popoverTarget` on a `popover="hint"`), and closes on Escape, on a click
 * elsewhere and when another opens. Hover and focus open it after the
 * browser's interest delay, so every wait is an assertion that polls.
 *
 * Four metrics with the target value 10, green −5 %, amber −10 %: two tiles
 * to a row at 1280 wide.
 */
const DEFINITION = /Target value 10\.0\s% · green −5% · amber −10%/;

async function boardWithFourTiles(page: Page, request: Parameters<typeof apiAs>[0]) {
  const suffix = uniqueSuffix();
  const leader = `e2e.lead.${suffix}@example.com`;
  const member = `e2e.member.${suffix}@example.com`;
  const admin = await apiAs(request, ADMIN_EMAIL);
  const team = await admin.registerTeam(`E2E Badge ${suffix}`, leader);
  await admin.addMember(team.id, member);
  const next = await admin.openMeeting(team.id, addDays(organizationToday(), 3));
  for (const [name, value] of [
    ['Uptime', '10'],
    ['Coverage', '9.2'],
    ['Velocity', '5'],
    ['Lead time', '9.8'],
  ] as const) {
    const metric = await admin.addMetric(team.id, {
      name,
      unit: '%',
      decimals: 1,
      direction: 'higher_is_better',
    });
    await admin.addThreshold(team.id, metric.id, {
      effective_from: '2026-01-01',
      reason: 'Plan',
      target_value: '10',
      green_pct: '5',
      amber_pct: '10',
    });
    await admin.recordValue(team.id, next.id, metric.id, value);
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await signInAs(page, member);
  await page.goto(`/teams/${team.id}`);
  const tile = (name: string) =>
    page.getByRole('listitem').filter({ has: page.getByRole('heading', { name, exact: true }) });
  const badge = (name: string) => tile(name).getByRole('button', { name: /\. Target: / });
  const tooltip = (name: string) => tile(name).getByRole('tooltip');
  await expect(badge('Lead time')).toBeVisible();
  return { tile, badge, tooltip };
}

test.describe('the threshold definition over the badge', () => {
  test('Hovering the badge shows the threshold', async ({ page, request }) => {
    const { badge, tooltip } = await boardWithFourTiles(page, request);
    await expect(tooltip('Coverage')).toBeHidden();

    await badge('Coverage').hover();

    await expect(tooltip('Coverage')).toBeVisible();
    await expect(tooltip('Coverage')).toContainText(en.status.amber);
    await expect(tooltip('Coverage')).toContainText(DEFINITION);
    // The pointer leaving both closes it again.
    await page.mouse.move(5, 5);
    await expect(tooltip('Coverage')).toBeHidden();
  });

  test('Keyboard focus shows the threshold', async ({ page, request }) => {
    const { badge, tooltip } = await boardWithFourTiles(page, request);
    await expect(badge('Coverage')).toHaveAttribute('aria-expanded', 'false');

    // Tab until the badge has the focus, as a keyboard user would reach it.
    for (let presses = 0; presses < 60; presses++) {
      if (await badge('Coverage').evaluate((node) => node === document.activeElement)) break;
      await page.keyboard.press('Tab');
    }
    await expect(badge('Coverage')).toBeFocused();

    await expect(tooltip('Coverage')).toBeVisible();
    await expect(tooltip('Coverage')).toContainText(DEFINITION);
    await expect(badge('Coverage')).toHaveAccessibleName(`${en.status.amber}. Target: 10.0\u00a0%`);
    await expect(badge('Coverage')).toHaveAttribute('aria-expanded', 'true');
  });

  test.describe('on a touch screen', () => {
    test.use({ hasTouch: true });

    test('Tapping the badge shows the threshold', async ({ page, request }) => {
      const { badge, tooltip } = await boardWithFourTiles(page, request);

      await badge('Coverage').tap();

      await expect(tooltip('Coverage')).toBeVisible();
      await expect(tooltip('Coverage')).toContainText(DEFINITION);
      await expect(badge('Coverage')).toHaveAttribute('aria-expanded', 'true');
      // A second tap leaves it open: the badge shows, it does not toggle.
      await badge('Coverage').tap();
      await expect(tooltip('Coverage')).toBeVisible();
      await expect(badge('Coverage')).toHaveAttribute('aria-expanded', 'true');
    });
  });

  test('The tooltip can be hovered', async ({ page, request }) => {
    const { badge, tooltip } = await boardWithFourTiles(page, request);
    await badge('Coverage').hover();
    await expect(tooltip('Coverage')).toBeVisible();

    await tooltip('Coverage').hover();
    // Longer than the browser's delay before interest is lost (0.25 s by
    // default); the control below shows the same wait closes it elsewhere.
    await page.waitForTimeout(1000);

    await expect(tooltip('Coverage')).toBeVisible();
    await page.mouse.move(5, 5);
    await page.waitForTimeout(1000);
    await expect(tooltip('Coverage')).toBeHidden();
  });

  test('Escape closes the tooltip', async ({ page, request }) => {
    const { badge, tooltip } = await boardWithFourTiles(page, request);
    await badge('Coverage').click();
    await expect(tooltip('Coverage')).toBeVisible();

    await page.keyboard.press('Escape');

    await expect(tooltip('Coverage')).toBeHidden();
    await expect(badge('Coverage')).toBeFocused();
    await expect(badge('Coverage')).toHaveAttribute('aria-expanded', 'false');
  });

  test('The tooltip is not clipped', async ({ page, request }) => {
    const { badge, tooltip } = await boardWithFourTiles(page, request);
    for (const width of [1280, 375]) {
      await page.setViewportSize({ width, height: 900 });
      // The last tile of the first row: the one furthest right on the top line.
      const last = await page.evaluate(() => {
        const tiles = [...document.querySelectorAll('li')].filter((item) =>
          item.querySelector('button[popovertarget]'),
        );
        const top = Math.min(...tiles.map((item) => item.getBoundingClientRect().top));
        const row = tiles.filter((item) => Math.abs(item.getBoundingClientRect().top - top) < 2);
        const rightmost = row.reduce((a, b) =>
          a.getBoundingClientRect().right >= b.getBoundingClientRect().right ? a : b,
        );
        return rightmost.querySelector('h3, h2, h4')!.textContent!;
      });
      await badge(last).click();
      await expect(tooltip(last)).toBeVisible();

      const box = (await tooltip(last).boundingBox())!;
      const viewport = page.viewportSize()!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
      expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
      // Nothing is drawn over it - probed inside its rounded corners - and
      // none of its text is cut off inside it.
      const shown = await tooltip(last).evaluate((node) => {
        const r = node.getBoundingClientRect();
        const inset = 10;
        const points = [
          [r.left + inset, r.top + inset],
          [r.right - inset, r.top + inset],
          [r.left + inset, r.bottom - inset],
          [r.right - inset, r.bottom - inset],
          [r.left + r.width / 2, r.top + r.height / 2],
        ];
        return {
          covered: points.filter(([x, y]) => !node.contains(document.elementFromPoint(x!, y!)))
            .length,
          overflowing: node.scrollHeight > node.clientHeight || node.scrollWidth > node.clientWidth,
        };
      });
      expect(shown).toEqual({ covered: 0, overflowing: false });
      await page.keyboard.press('Escape');
      await expect(tooltip(last)).toBeHidden();
    }
  });

  test('One tooltip at a time', async ({ page, request }) => {
    const { badge, tooltip } = await boardWithFourTiles(page, request);
    await badge('Coverage').hover();
    await expect(tooltip('Coverage')).toBeVisible();

    await badge('Velocity').hover();

    await expect(tooltip('Velocity')).toBeVisible();
    await expect(tooltip('Coverage')).toBeHidden();
    await expect(page.getByRole('tooltip')).toHaveCount(1);
  });
});
