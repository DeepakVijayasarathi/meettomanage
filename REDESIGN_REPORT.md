# Redesign report

13 December 2026. Covers the web app in this repository. The backend and mobile app were not changed.

## Summary

Every portal, the marketing console and the platform console now share one design system. Login, signup and the PIN pages were aligned with it. No routes, API calls, permissions or dependencies were changed as part of the redesign.

All automated checks on the app pass. Testing used demo data and mocked responses, because the local dev server forwards to the production API. **Saving, paying and messaging were not tested against a real backend.**

## Scope

| Area | What was done |
| --- | --- |
| Admin, relationship manager, teacher, parent, student, admissions, coordinator, management, founder and IT portals | Shared components, tokens and layout; admin dashboard and Operations Hub restructured |
| Marketing console | Same, with a simpler login and dashboards |
| Platform console | Same scale, darker orange for contrast, plain metric cards |
| Login, signup, PIN pages | Aligned colours and headings; layout kept |
| Public marketing site | Contrast and markup fixes only; its design was kept |
| Live classroom | Not redesigned; it has its own in-call layout and palette |

## How it was built

- **Tokens first** in `index.css` and `tailwind.config.ts`, then the primitives in `components/ui`, so most pages improved without page-level edits.
- **New shared components:** `StatStrip`, `SectionHeader`, `TopbarAction`.
- **Scripted clean-up** of one-off sizes, radii, shadows and status colours across the portals, followed by page-by-page review.
- **Removed:** `useFixedButtonCollision`, not needed now that nothing floats over the page.

## Test results

| Check | Result |
| --- | --- |
| TypeScript and ESLint | Clean |
| Unit tests | 433 of 433 pass (see note 1) |
| Playwright e2e, mocked API | 24 of 24 pass |
| Interaction script: navigation, search, dialogs, tables, login, forms | 21 of 21 pass |
| Every route without a URL parameter, at desktop, tablet and phone | 408 routes each; none failed to load, no sideways overflow |
| Accessibility scan, light | No serious issues left on those routes after fixes |
| Accessibility scan, dark | No serious issues left on 313 portal routes after fixes |
| Platform console, mocked API | 19 pages and sign-in render on desktop and phone |
| Production build, SEO audit, route guard audit | Pass |
| CSS size | 254,575 of 280,000 bytes |

Where a scan found a problem, the affected pages were fixed and scanned again. The full set was not re-scanned after the last small fixes.

### Notes

1. `npx vitest` also reports two failed files in `e2e-live/`. They are Playwright tests from separate work that Vitest picks up by mistake; excluding that folder from Vitest fixes it.
2. The build could not pre-render 2 of 49 pages, both blog articles, and kept their existing HTML. This is the build's normal fallback.
3. `/status` logs an error in demo mode because there is no API to read.

## Follow-up, same day

Settings navigation, phone payouts, the Tailwind `short` screen and seventeen duplicated pages were improved after the results above. See "Follow-up improvements" in [UI_UX_IMPROVEMENTS.md](UI_UX_IMPROVEMENTS.md).

- New tests cover which actions each permission unlocks on all the merged pages with actions, and that admins are never limited.
- The affected pages were re-scanned at desktop, tablet and phone sizes with no failures, overflow or serious accessibility issues.
- Live classroom styles were compared before and after the Tailwind change at six screen sizes and were identical.

## Not covered

- Pages that need a record in the URL, such as a single server or a payment link, were not in the route scan. One payment link is covered by e2e.
- Platform menus, configuration and learning games were checked with empty data only.
- Only Chromium was used. Safari and Firefox were not tested.

## Check on a test academy before relying on it

1. Create and edit a user, batch and session.
2. Take a payment and approve a refund.
3. Join a live class from a computer and a phone.
4. Apply a custom brand colour and confirm buttons stay readable.
5. Open each role once on a real iPhone and Android phone.
