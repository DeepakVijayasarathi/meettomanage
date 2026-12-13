# Meet to Manage: design system

The rules every screen in the web app follows, and where each one lives in code. If a screen needs something this page does not cover, extend the shared component or token. Do not style the one page.

| What | Where |
| --- | --- |
| Colour, radius and font tokens | `src/index.css` |
| Type, shadow and brand scales | `tailwind.config.ts` |
| Primitives (button, input, card, dialog…) | `src/components/ui/` |
| Page building blocks | `src/components/` |
| Platform console building blocks | `src/features/platform/saasUi.tsx` |

## Principles

1. **One thing leads.** A page has one title and one filled button. Everything else is outline, ghost or a link.
2. **Colour carries meaning.** Neutral by default; the portal colour marks the primary action and the current page; green, amber and red mean status only.
3. **Borders before shadows.** Cards sit on a hairline border. Larger shadows are for things that float.
4. **Same task, same place.** Title top left, page actions top right, filters above the table, pagination below it.
5. **Say what happened.** Every list has loading, empty and error states. Every save confirms or explains.

## Colour

Always use the token class, never a hex value or a raw Tailwind palette colour. Portal roles and white-label branding change `--primary` while the app runs, so a hard-coded colour will be wrong for some customers.

| Token | Light (HSL) | Dark (HSL) | Use |
| --- | --- | --- | --- |
| `background` | 220 20% 98% | 224 18% 7% | Page |
| `card` | 0 0% 100% | 224 16% 10% | Cards, tables, inputs |
| `foreground` | 224 24% 11% | 210 20% 96% | Main text |
| `muted` | 220 14% 95.5% | 222 20% 16% | Table headers, quiet fills |
| `muted-foreground` | 215 16% 42% | 215 16% 65% | Labels, help text |
| `border` / `input` | 220 13% 90% / 87% | 224 12% 18% / 22% | Rules / field outlines |
| `primary` | set per portal | set per portal | Main action, current page, focus |
| `success` | 152 70% 24% | 152 50% 55% | Paid, active, completed |
| `warning` | 33 92% 50% | 33 92% 58% | Needs attention |
| `destructive` | 3 76% 41% | 3 85% 68% | Errors, delete, overdue |

Status fills are a tint with solid text: `bg-success/10 text-success`, `bg-destructive/10 text-destructive`, `bg-warning/15 text-warning-foreground`. Amber text on white is unreadable, so warnings use `warning-foreground`.

**Portal colours** are `role.*` in `tailwind.config.ts`, kept in step with `ROLE_META` in `src/lib/roles.ts`. `AppShell` applies them. The platform console has its own orange theme under `:root.console-light` and is light only.

**Login, signup and PIN pages** use the marketing orange, `#C2410C` (hover `#9A3412`), because they are seen before a portal or academy theme applies. The marketing site and live classroom have their own palettes.

## Type

Inter for text, Plus Jakarta Sans (`font-display`) for page titles. White-label settings can replace both.

| Role | Classes |
| --- | --- |
| Page title | `font-display text-xl sm:text-2xl font-bold` (from `PageHeader`) |
| Section heading | `SectionHeader` |
| Card title | `text-base font-semibold` (from `CardTitle`) |
| Body, table cells | `text-sm` |
| Labels, help, table headers | `text-xs` |
| Smallest allowed | `text-2xs` (11px) |
| Headline figures | `text-2xl font-semibold tabular` |

Use sentence case for labels and headers. Avoid all-caps micro-labels and arbitrary sizes such as `text-[13px]`.

## Space, radius, shadow

- 4px grid. Card padding `p-4 sm:p-5`; gaps `gap-3 sm:gap-4`; sections `gap-6`.
- Radius: `rounded-md` for small controls, `rounded-lg` for buttons and inputs, `rounded-xl` for cards and dialogs, `rounded-full` for badges and avatars only.
- Shadows: `shadow-soft` (buttons), `shadow-card` (cards), `shadow-raised` (hover on clickable cards), `shadow-pop` (dialogs, menus, panels).

## Components

**Button.** `default` for the one main action, `outline` for other visible actions, `ghost` for toolbars, `destructive` only where it deletes, `soft` for a quiet accent, `link` in text. Sizes `xs`, `sm`, `default` (36px), `lg` (40px), `icon`. The button spaces its own icon, so do not add a margin. Icon-only buttons need an `aria-label`.

**Forms.** A `Label` above every field, joined by `htmlFor`/`id`. Help text sits below in `text-xs text-muted-foreground`. On error set `aria-invalid` (the border and ring follow) and put the message under the field in `text-destructive`. Placeholders are examples, never labels.

**PageHeader.** Starts every portal page: title, one sentence of description, actions. Use `eyebrow` only for something the breadcrumb does not already say.

**KpiCard and StatStrip.** Use `StatStrip` for up to four figures that open a page. Use `KpiCard` when a figure needs a trend, a tone or a click. Set `trend.lowerIsBetter` for refunds and no-shows so a fall shows green. KPI rows are two across on phones:

```tsx
<div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
```

**DataTable.** Sorting, search, pagination, skeleton loading and empty states are built in. It becomes cards on phones, so do not write a second mobile list.

**StatusBadge and Badge.** `StatusBadge` for record states, `Badge` for other tags. Capitalise raw API values (`capitalize`).

**Tabs.** Up to about six, in one row. With more, group them in a side list and use a `Select` on small screens, as Settings does.

**Dialog.** For a short task or confirmation. The title says the action, and the confirm button repeats the verb ("Cancel session", not "OK").

**EmptyState, ErrorState, InlineAlert, Skeleton.** Empty: what would be here and the next step. Error: what failed and a retry. InlineAlert: a problem on an otherwise working page. Skeletons match the shape of what is loading.

**TopbarAction.** Puts a global launcher in the top bar. Nothing floats over page content.

**Sidebar.** Sections fold and remember their state. The current page stays visible when its section is folded.

**Icons.** `lucide-react`, 16px (`h-4 w-4`), `currentColor`. Add `aria-hidden` when text sits beside them.

## Responsive

| Width | Layout |
| --- | --- |
| Under 640px | One column, KPI cards two across, tables as cards |
| 640px (`sm`) | Two-column forms, header actions beside the title |
| 1024px (`lg`) | Sidebar fixed; below this it is a drawer |
| 1280px and up | Full dashboards |

**Keep `screens` in the Tailwind config to plain widths.** One raw media query there makes Tailwind drop every `min-[…]` and `max-[…]` class, with only a build warning. Write that kind of query as a variant in the class itself, for example `[@media(orientation:landscape)_and_(max-height:520px)]:`.

## Motion

150ms colour and shadow changes only. No lift, scale or decorative animation. Respect `prefers-reduced-motion`.

## Accessibility

- Text contrast 4.5:1 in light and dark. Check new tints of a portal colour.
- One `h1` per page, headings in order.
- Everything works from the keyboard with a visible focus ring. Off-screen panels are `invisible`, so they cannot take focus.
- Status is never shown by colour alone.

## Before you merge a screen

- [ ] Uses `PageHeader`, shared components and token classes only
- [ ] One filled button
- [ ] Loading, empty and error states
- [ ] Checked at 390, 820 and 1440px, light and dark
- [ ] Works with the keyboard; icon buttons are named
