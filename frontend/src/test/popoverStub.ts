/**
 * jsdom has no popover API. Tests install this so a component built on
 * `popover` and `popovertarget` opens and closes as it would in a browser,
 * and hears the same `toggle` event. Light dismiss, Escape, the top layer and
 * one `auto` popover closing another are the browser's own; Playwright covers
 * them on Chromium, so they are deliberately not imitated here.
 */
const OPEN = 'data-popover-open';

function toggleEvent(oldState: string, newState: string): Event {
  const event = new Event('toggle');
  Object.assign(event, { oldState, newState });
  return event;
}

function setOpen(element: HTMLElement, open: boolean): void {
  if (element.hasAttribute(OPEN) === open) return;
  element.toggleAttribute(OPEN, open);
  element.dispatchEvent(open ? toggleEvent('closed', 'open') : toggleEvent('open', 'closed'));
}

export function stubPopover(): void {
  const proto = HTMLElement.prototype as HTMLElement & Record<string, unknown>;
  if ('showPopover' in proto) return;

  Object.assign(proto, {
    showPopover(this: HTMLElement) {
      setOpen(this, true);
    },
    hidePopover(this: HTMLElement) {
      setOpen(this, false);
    },
    togglePopover(this: HTMLElement, force?: boolean) {
      const open = force ?? !this.hasAttribute(OPEN);
      setOpen(this, open);
      return open;
    },
  });

  // jsdom's user-agent sheet hides `[popover]:not(:popover-open)`, and its
  // selector engine never matches `:popover-open`, so without this an open
  // popover's content would count as hidden to Testing Library's role queries.
  // `!important` because jsdom ranks its own sheet against a page's by
  // specificity rather than by origin.
  const shown = document.createElement('style');
  shown.textContent = `[popover][${OPEN}] { display: block !important; }`;
  document.head.append(shown);

  // A `popovertarget` button acts on its target when clicked, as in a browser.
  document.addEventListener('click', (event) => {
    const button = (event.target as Element | null)?.closest?.('button[popovertarget]');
    if (!button || (button as HTMLButtonElement).disabled) return;
    const target = document.getElementById(button.getAttribute('popovertarget') ?? '');
    if (!target) return;
    const action = button.getAttribute('popovertargetaction') ?? 'toggle';
    if (action === 'show') target.showPopover();
    else if (action === 'hide') target.hidePopover();
    else target.togglePopover();
  });
}

/** Whether the stub has a popover open; for assertions in unit tests. */
export function isPopoverOpen(element: Element): boolean {
  return element.hasAttribute(OPEN);
}
