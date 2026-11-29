import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { isPopoverOpen } from './popoverStub';

describe('the popover stub', () => {
  it('opens and closes a target from its popovertarget button, with toggle events', async () => {
    const states: string[] = [];
    render(
      <>
        <button type="button" popoverTarget="panel">
          Open
        </button>
        <div
          id="panel"
          popover="auto"
          onToggle={(event) => states.push((event.nativeEvent as ToggleEvent).newState)}
        />
      </>,
    );
    const panel = document.getElementById('panel')!;

    await userEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(isPopoverOpen(panel)).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(isPopoverOpen(panel)).toBe(false);
    expect(states).toEqual(['open', 'closed']);
  });

  it('only shows with the action show, and hidePopover closes', async () => {
    const onToggle = vi.fn();
    render(
      <>
        <button type="button" popoverTarget="hint" popoverTargetAction="show">
          Show
        </button>
        <span id="hint" popover="manual" onToggle={onToggle} />
      </>,
    );
    const hint = document.getElementById('hint')!;

    await userEvent.click(screen.getByRole('button', { name: 'Show' }));
    await userEvent.click(screen.getByRole('button', { name: 'Show' }));
    expect(isPopoverOpen(hint)).toBe(true);
    expect(onToggle).toHaveBeenCalledTimes(1);

    hint.hidePopover();
    expect(isPopoverOpen(hint)).toBe(false);
  });
});
