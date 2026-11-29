# Design

## Context

See proposal.md for why. Today:

- `AppHeader.tsx` and `AccountControl.tsx` each keep an `open` state, add a
  document `mousedown` listener while open to close on an outside click, handle
  Escape in a `keydown` on the wrapper and move focus back to the button, and
  render the panel only while open, `position: absolute` with `z-index: 1`
  inside a header at `z-index: 20`. The Configuration group also closes on a
  change of address, by remembering the pathname it was opened at.
- `TileBadge` in `TileMarks.tsx` is a `<span role="img" tabIndex={0}>` with
  `aria-describedby` pointing to a `role="tooltip"` span. Three booleans
  (`hovered`, `focused`, `dismissed`) decide whether the span is `hidden`; it
  is `position: absolute; z-index: 10` inside the tile.
- The three modal dialogs (`Modal`, `ItemDialog`, `DevLoginDialog`) use
  `showModal()`. Nothing stops scrolling from reaching the page behind them.
- Supported browsers: managed, current Edge and Chrome only (CLAUDE.md). The
  e2e suite runs Chromium only. jsdom, under Vitest, has `<dialog>` without
  `showModal()` and no popover methods; its user-agent sheet does hide
  `[popover]:not(:popover-open)`, but it never matches `:popover-open`, so the
  test stub (D5) also has to show an open popover.
- React 19 has `popover`, `popoverTarget`, `popoverTargetAction` and
  `onToggle` built in. It does not know `interestfor`, which it passes through
  as an unknown lower-case attribute.

## Goals / Non-Goals

**Goals:**

- Hand closing, stacking and focus return to the browser and delete the code
  that does them by hand.
- Keep every existing scenario of the Configuration group, the account menu and
  the badge passing, apart from the one the `metric-values` delta changes.

**Non-Goals:**

- No `closedby="any"` on any dialog, no open/close animations
  (`@starting-style`), no change to dialog markup or focus handling.
- No polyfill and no `@supports` fallback for Safari or Firefox.
- No general popover component: two menus and one tooltip don't justify one
  (KISS; abstract when needed a third time).

## Decisions

### D1. Menus are `popover="auto"` panels opened by `popoverTarget`

The Configuration list and the account menu each get `popover="auto"` and an
`id`. Their buttons get `popoverTarget={id}` and lose their `onClick`. The
browser then closes the panel on an outside click and on Escape, closes one
`auto` popover when another opens (the "one at a time" scenario comes for
free), draws the panel in the top layer, and returns focus to the button when
the panel closes while focus is inside it.

The component still keeps an `open` state, updated only from the panel's
`onToggle` event, for three reasons:

- `aria-expanded={open}` stays on the button. Chromium exposes the expanded
  state of a `popovertarget` button by itself, but the accent fill is selected
  by `[aria-expanded='true']` (appearance spec), and the unit tests read the
  attribute.
- The panel's children are rendered only while `open`. The panel element is
  always in the DOM (it has to exist to be a target), but a closed menu has no
  links or buttons in it. That keeps "the menu is not shown" true in unit
  tests whatever the stub does with display, and keeps the existing unit
  tests' queries valid.
- The Configuration group closes on a change of page by calling
  `hidePopover()` in an effect on `pathname`, and from a destination's
  `onClick` (choosing the page already shown changes no pathname). This
  replaces the remembered `openedAt` address.

The `mousedown` listeners, the `keydown` Escape handlers, the `ref`s used
only by them, and both `z-index` rules go.

*Alternatives:* `commandfor`/`command="toggle-popover"` invoker commands do the
same with a newer attribute, but React 19 doesn't type them, and
`popoverTarget` is typed and long supported. An ARIA `menu` with arrow-key
handling was ruled out when these were built: both hold ordinary links and a
button reached by Tab, and they stay disclosures.

### D2. Panels are placed by implicit anchor positioning

A `popovertarget` button is its popover's implicit anchor, so no
`anchor-name` is needed. The panels get `inset: auto; margin: 0;
position-area: block-end span-inline-end` (the account menu
`span-inline-start`, as it sits at the right edge) and
`position-try-fallbacks: flip-inline`, which reproduces the current dropdown
placement and keeps it inside the window on a narrow screen. Rules are not
wrapped in `@supports`: per the browser policy, there is no browser to fall
back for.

### D3. The badge is a toggletip: a button with `interestfor` and `popoverTarget`

`TileBadge` renders:

```
<button type="button" class=badge aria-label="<status>. <target>"
        interestfor=ID popoverTarget=ID popoverTargetAction="show"
        aria-expanded={open}>target</button>
<span id=ID popover="hint" role="tooltip" onToggle=...>status · threshold</span>
```

- `interestfor` opens the tooltip on hover and on keyboard focus, keeps it open
  while the pointer moves onto it, and closes it when interest is lost.
  `popover="hint"` closes it on Escape and on a click elsewhere, and closes
  any other open hint, without closing an open `auto` menu.
- `popoverTarget` with the action `show` opens it on a press or a tap. `show`,
  not `toggle`, because hover usually opened it already and a toggle would
  close it on the click that follows.
- ARIA follows the guide's toggletip pattern: `role="tooltip"` on the hint and
  `aria-expanded` on the button, synced from the hint's `toggle` event, with no
  `aria-describedby`. A description read after "button" would suggest that
  pressing it does something else. The accessible name stays exactly what it
  is today, so the e2e name assertions hold.
- The hint is anchored implicitly and placed below the badge, aligned to its
  right edge as today (`position-area: block-end span-inline-start`,
  `position-try-fallbacks: flip-block, flip-inline`). In the top layer it can
  no longer be cut off by the tile or the board.
- `interestfor` is not in React's types, so it is passed as
  `{...({ interestfor: id } as Record<string, string>)}`, which React renders
  as written.
- The browser's default interest delay stays. It stops a row of tooltips
  flashing as the pointer crosses the board, and no scenario asks for an
  instant tooltip.
- `.badge` keeps its look: a `<button>` gets the badge's own border,
  background and font and nothing from `controls.module.css`. It is a status
  mark, not an action, and `controls.test.ts` only matches
  `.button`/`.default`/`.primary` classes. The global `:focus-visible` outline
  already covers `button`.

The three booleans, the `onMouseEnter`/`onMouseLeave`/`onFocus`/`onBlur`/
`onKeyDown` handlers and the `.tooltip[hidden]` rule go.

*Alternative considered:* `interestfor` alone, with the tooltip as the
button's description. The user chose tap-to-show for touch screens in the
meeting room (see the proposal), which makes it a toggletip.

### D4. One global rule stops scrolling behind every modal dialog

In `styles/theme.css`, beside the other global rules:

```
dialog:modal     { overscroll-behavior: contain; }
dialog::backdrop { overflow: hidden; overscroll-behavior: contain; }
```

It is global rather than added to three CSS modules, so a future dialog gets
it without anyone remembering. `<html>` and `<body>` are not touched: setting
`overflow: hidden` there would hide the scrollbar, shift the layout and break
the sticky header. The rule needs Chromium 144+ for a dialog whose content
does not overflow, which current Edge and Chrome are.

### D5. Tests: stub popovers in jsdom, prove behaviour in Playwright

- `features/auth/dialogStub.ts` gets a sibling stub, installed in the Vitest
  setup, that defines `showPopover`/`hidePopover`/`togglePopover` and, when a
  `[popovertarget]` button is clicked, toggles its target and dispatches a
  `toggle` event with `newState`. Unit tests then cover: the menu's links
  appear on click, `aria-expanded` follows, a destination's click hides the
  panel, a pathname change hides it, the badge's `aria-expanded` and name.
- What only a browser does is covered in Playwright on Chromium: an outside
  click, Escape with focus return, one menu closing the other, a menu above
  the scrolled board, the tooltip on hover, focus and tap, staying open when
  the pointer moves onto it, not clipped in the last tile of a row, one
  tooltip at a time, and the page not scrolling under a dialog (wheel over the
  backdrop, then `window.scrollY` unchanged).

## Risks / Trade-offs

- [A managed browser lags behind (anchor positioning per the guide needs
  Chromium 157, November 2026; overscroll on dialogs 144)] → The panels would
  then show centred in the window, which still works, and the page would
  scroll under a dialog as it does today. Nothing breaks; check the fleet's
  version before release.
- [The jsdom stub hides real browser behaviour] → The stub only toggles and
  dispatches events. Every behaviour the browser provides has a Playwright
  scenario on a real Chromium.
- [The badge becomes a tab stop announced as a button] → It already is a tab
  stop. "Collapsed/expanded" now tells a screen reader user there is more to
  hear, and pressing it gives it, which a focusable image didn't offer.
- [A rendered but empty `[popover]` panel stays in the header] → It has no
  content and is hidden by the user-agent rule until opened, so assistive
  technology finds nothing in it.
