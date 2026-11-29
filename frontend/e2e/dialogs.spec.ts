import { expect, test, type Page } from '@playwright/test';
import { en } from '../src/i18n/en';
import { organizationToday } from '../src/features/board/organizationDate';
import { ADMIN_EMAIL, signInAs } from './auth';
import { addDays, apiAs, uniqueSuffix } from './api';

/*
 * The page behind an open dialog stays still. A problem's dialog is opened
 * from the middle of a board taller than the window: a short window and a
 * long list of problems. The window is short enough that the dialog's own
 * form overflows too, so it scrolls inside.
 *
 * Chromium chains a wheel over the backdrop, or past the end of a dialog's
 * content, to the document; only the global overscroll rules in theme.css stop
 * it. The page keeps its scrollbar: nothing hides overflow on <html> or <body>.
 */

test.use({ viewport: { width: 1280, height: 420 } });

const PROBLEMS = 16;

/** Opens a long board scrolled halfway down, and returns where it settled. */
async function openLongBoard(page: Page, request: Parameters<typeof apiAs>[0]) {
  const suffix = uniqueSuffix();
  const leader = `e2e.dialogs.lead.${suffix}@example.com`;
  const admin = await apiAs(request, ADMIN_EMAIL);
  const team = await admin.registerTeam(`E2E Dialogs ${suffix}`, leader);
  await admin.openMeeting(team.id, addDays(organizationToday(), 3));
  const asLeader = await apiAs(request, leader);
  const summaries: string[] = [];
  for (let i = 1; i <= PROBLEMS; i++) {
    const summary = `Long board problem ${i} ${suffix}`;
    await asLeader.raiseProblem(team.id, { summary });
    summaries.push(summary);
  }

  await signInAs(page, leader);
  await page.goto(`/teams/${team.id}`);
  await expect(page.getByText(summaries[PROBLEMS - 1]!)).toBeVisible();

  const y = await page.evaluate(() => {
    const root = document.documentElement;
    window.scrollTo(0, Math.round((root.scrollHeight - root.clientHeight) / 2));
    return window.scrollY;
  });
  expect(y).toBeGreaterThan(100);

  // The opener is a problem in view there, not one the page was centred on,
  // so focus going back to it on close cannot put a moved page back in place.
  const middle = await page.evaluate((all) => {
    const header = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0;
    return all.find((summary) => {
      const item = [...document.querySelectorAll('li')].find((li) =>
        li.textContent?.includes(summary),
      );
      const rect = item?.getBoundingClientRect();
      return rect && rect.top > header && rect.bottom < window.innerHeight;
    });
  }, summaries);
  expect(middle).toBeDefined();
  const edit = page.getByRole('button', {
    name: en.items.editLabel.replace('{{summary}}', middle!),
  });
  return { edit, before: y };
}

/** Pressed from the keyboard, so Playwright does not scroll the page to it. */
async function openProblemDialog(page: Page, edit: ReturnType<Page['getByRole']>) {
  await expect(edit).toBeInViewport();
  await edit.evaluate((button) => (button as HTMLElement).focus({ preventScroll: true }));
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: en.items.editProblemHeading });
  await expect(dialog).toBeVisible();
  return dialog;
}

/** The document still overflows, and nothing hides its scrollbar. */
async function expectPageScrollable(page: Page) {
  const state = await page.evaluate(() => ({
    overflowing: document.documentElement.scrollHeight > document.documentElement.clientHeight,
    scrollbar: window.innerWidth - document.documentElement.clientWidth,
    html: getComputedStyle(document.documentElement).overflowY,
    body: getComputedStyle(document.body).overflowY,
  }));
  expect(state.overflowing).toBe(true);
  expect(state.html).not.toBe('hidden');
  expect(state.body).not.toBe('hidden');
  // Headless Chromium may draw overlay scrollbars of no width, so the width
  // is compared with what it was before the dialog opened, by the caller.
  return state.scrollbar;
}

const scrollY = (page: Page) => page.evaluate(() => window.scrollY);

/** Wheels down then up, then waits for any smooth scroll to settle. */
async function wheelBothWays(page: Page) {
  await page.mouse.wheel(0, 600);
  await page.mouse.wheel(0, -1200);
  await page.waitForTimeout(300);
}

test('Scrolling over the backdrop does not move the page', async ({ page, request }) => {
  const { edit, before } = await openLongBoard(page, request);
  await openProblemDialog(page, edit);

  // The window's top-left corner is backdrop: the dialog is centred.
  await page.mouse.move(8, 8);
  await wheelBothWays(page);

  expect(await scrollY(page)).toBe(before);
  await expectPageScrollable(page);
});

test('Scrolling past the end of a dialog does not move the page', async ({ page, request }) => {
  const { edit, before } = await openLongBoard(page, request);
  const dialog = await openProblemDialog(page, edit);

  const content = await dialog.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
    return {
      overflows: element.scrollHeight > element.clientHeight,
      atEnd: Math.ceil(element.scrollTop + element.clientHeight) >= element.scrollHeight,
    };
  });
  expect(content).toEqual({ overflows: true, atEnd: true });

  const box = (await dialog.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 600);
  await page.waitForTimeout(300);

  expect(await scrollY(page)).toBe(before);
  await expectPageScrollable(page);
});

test('The page is where it was when the dialog closes', async ({ page, request }) => {
  const { edit, before } = await openLongBoard(page, request);
  const scrollbar = await expectPageScrollable(page);
  const dialog = await openProblemDialog(page, edit);

  expect(await expectPageScrollable(page)).toBe(scrollbar);
  await page.mouse.move(8, 8);
  await wheelBothWays(page);
  expect(await expectPageScrollable(page)).toBe(scrollbar);

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  expect(await scrollY(page)).toBe(before);
  expect(await expectPageScrollable(page)).toBe(scrollbar);
});
