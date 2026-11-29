# Proposal

## Why

Three overlays in the interface are built by hand, even though the browser now
does the same job: the header's Configuration group and account menu each
listen on the whole document for clicks outside, sit at a z-index, and handle
Escape themselves; and the tile badge's threshold tooltip keeps its own
hover, focus and dismissed state. The browser's own versions are more
reliable and can't end up underneath other content. The organization runs
managed Edge and Chrome only (CLAUDE.md, *Browser support*), and every
feature these need has shipped there, so they can be used with no polyfill
and no fallback. While here, the page behind an open dialog still scrolls
under the backdrop; one stylesheet rule stops it.

## What Changes

- The Configuration group and the account menu become native popovers opened
  by their buttons. Clicking anywhere outside closes them; so do Escape,
  choosing a destination, and a change of page. They are drawn above
  everything on the page. Each button still reports whether its menu is
  open, and is still filled with the accent colour while it is.
- The page behind any modal dialog (`Modal`, the problem and task dialog,
  the development login window) no longer scrolls while the dialog is open,
  with the pointer over the backdrop or inside the dialog.
- The tile badge becomes a button that opens its tooltip on hover, on
  keyboard focus, and now also on a press or tap, so the threshold can be
  read on a touch screen in the meeting room. The tooltip is a native
  hint popover anchored to the badge: it is no longer clipped by the tile,
  it stays open while the pointer moves onto it, and only one is open at a
  time. Assistive technology hears the badge's status and target as its
  name and whether the threshold is shown, instead of hearing the threshold
  read as a description. **BREAKING** for that one scenario of the
  `metric-values` spec, which now says this.
- No dependency is added; none is removed.

Non-goals: closing a dialog by clicking its backdrop (it would discard what was
typed in a form); open and close animations; the native `switch` attribute,
which Edge and Chrome do not support.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `dashboard`: the header's Configuration group and account menu close on a
  click outside, on Escape and on a change of page, and are drawn above the
  page.
- `appearance`: the page behind an open modal dialog does not scroll.
- `metric-values`: the threshold tooltip over a tile's badge also opens on a
  press or tap, can be hovered, is not clipped, and is announced as
  expanded or collapsed rather than read as the badge's description.

## Impact

- Frontend only: `components/AppHeader.tsx`, `components/AccountControl.tsx`
  and their CSS modules; `components/Modal.module.css`,
  `features/board/items` dialog styles and `features/auth/DevLoginDialog.module.css`;
  `features/board/TileMarks.tsx` and `features/board/board.module.css`.
- Tests: the unit tests of the header, the account control and the badge;
  `e2e/navigation.spec.ts`, `e2e/sign-in-and-out.spec.ts` and
  `e2e/record-meeting-metrics.spec.ts`, which find the badge by
  `[role="img"]`.
- jsdom has no popover support, so unit tests get a stub as `<dialog>` already
  has (`features/auth/dialogStub.ts`); closing on an outside click, on Escape
  and the top layer are verified in Playwright on Chromium.
- No API, backend or database change.
