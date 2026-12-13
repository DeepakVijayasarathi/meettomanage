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

## Follow-up improvements

- **Settings** has a grouped side list on desktop and a single "Section" picker on phones and tablets, instead of ten tabs over two rows. Existing links to a section still work. Warnings about live rates and credentials appear only on the sections they apply to.
- **Teacher payouts on phones** show each month as its own block. Nothing scrolls sideways.
- **Seventeen duplicated pages** are now one screen each for admin and delegated portals, with the same permission checks as before: Class logs, Courses, Payouts, Departments, Fee suspension, Email templates, Activity bank, Quiz bank, Progress reports, Store inquiries, Enrolment review, Packages, Payment mapping, Billing, Batches, Permissions and Users. Admins gained capacity editing, Archive batch and save validation on Batches, and delegated staff gained the Maintenance menu's single entry point, with every action gated by its own permission. Users keeps separate layouts for admin and delegated staff behind one file, and delegated staff gained import, export, bulk credential resend and the PIN column, each behind its own permission. Permissions is one file but still two views: the admin editor and the delegated read-only "My Permissions" page. Delegated staff gain no editing, because the backend rules did not clearly make it safe. Each portal also picked up small fixes the other already had.
- **`min-[…]` classes work again.** The raw media query that disabled them is gone from the Tailwind config.
- **Hidden tab panels** no longer take keyboard focus.

## Suggested next

1. **Review who may reset credentials:** the backend lets any account with Edit access on User Management reset the PIN or change the email of another staff account that is not an Admin. The pages now follow that rule, but the rule itself is worth reviewing.
2. **Make the browser tests reliable on the development computer:** they sometimes freeze for minutes while Windows sends data to the local server. Antivirus network filtering is suspected but not confirmed.
