# UI and UX improvements

What changed for the people using Meet to Manage, and why. Component rules are in [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md); test evidence is in [REDESIGN_REPORT.md](REDESIGN_REPORT.md).

## Finding your way around

| Before | Now |
| --- | --- |
| Notes, chat and voice buttons floated over page content and could cover it | They sit in the top bar, and their panels open beneath it |
| The sidebar was one long list with many icon colours | Sections fold and stay how you left them; only the current page is coloured |
| A label above many page titles repeated the breadcrumb | Removed, so titles sit higher |
| On phones, dark mode took up space in a crowded top bar | It is in the account menu |
| The closed phone menu could still take keyboard focus | It cannot |

## Dashboards

- The admin dashboard opens with a greeting, five common actions, then today's figures and what needs attention.
- Large coloured banners on Operations Hub, the marketing console and tenant operations are now a standard title and one row of figures.
- Headline cards sit two across on phones, which roughly halves the scrolling before the main content.
- Rising refunds now show red and falling refunds green. It was the other way round.
- "All clear" replaces an empty attention panel.

## Lists and tables

- All tables share one look, with skeleton rows while loading and cards on phones.
- Sort direction is announced to screen readers.
- Long lists of children wrap inside their column in Users, which leaves room for the PIN actions.
- Labels and headers are in sentence case.

## Forms

- Inputs, selects and text areas share one height, border and focus ring, and show errors the same way.
- The report builder's dropdowns now have labels linked to them.
- Login, signup and the PIN pages use the same orange button. They were orange, navy and green.

## Colour and motion

- Status colours come from three shared tokens instead of dozens of one-off greens, ambers and reds.
- Buttons and cards no longer lift or grow on hover. Only clickable cards react.
- Decorative gradients were removed from the parent and student banners and the platform overview.
- The platform console uses the same title and figure sizes as the portals.

## Accessibility

- Fixed low-contrast text and buttons in the parent portal, learning games, platform console and several marketing pages.
- Learning games are readable in dark mode, both the list and the game itself.
- Login and PIN pages now have a main heading, and icon-only buttons have names.

## Suggested next

These are not done:

1. **Settings** has ten tabs and wraps to two rows. Grouping them into a side list would scale better.
2. **Teacher payouts on phones** scrolls sideways inside each teacher's card. Stacked rows would read better.
3. **The `short` screen in `tailwind.config.ts`** silently disables `min-[…]` classes. The WhatsApp label in the home page's phone bar is still affected.
4. **Some admin and relationship manager pages are near-copies**, such as Batches, Courses and Payouts. Sharing them would stop the two drifting apart.
