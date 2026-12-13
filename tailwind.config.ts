import type { Config } from "tailwindcss";
import plugin from "tailwindcss/plugin";
import animate from "tailwindcss-animate";

export default {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    container: {
      center: true,
      padding: "1.5rem",
      screens: { "2xl": "1400px" },
    },
    extend: {
      // Keep `screens` to plain widths: one raw media query here makes Tailwind drop every min-[…]/max-[…]
      // class. Write such a query as an arbitrary variant (see the sideways-phone layout in JitsiLive.tsx).
      fontFamily: {
        // Driven by --brand-font-sans (default in index.css) so a client's chosen font applies at runtime.
        sans: ["var(--brand-font-sans)", "system-ui", "sans-serif"],
        display: ["var(--brand-font-display)", "system-ui", "sans-serif"],
        // Arabic marketing pages (lib/i18n.ts's "lang-ar" body class) — DM Sans/Plus
        // Jakarta Sans have no Arabic glyphs, so both sans and display swap to this one
        // face for Arabic rather than falling through to a generic system font.
        arabic: ["Cairo", "system-ui", "sans-serif"],
      },
      fontSize: {
        // The one step below Tailwind's text-xs: eyebrows, table headers, badges in dense rows.
        // Registered with tailwind-merge in lib/utils.ts; nothing in the app goes smaller.
        "2xs": ["0.6875rem", { lineHeight: "1rem" }],
      },
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        success: {
          DEFAULT: "hsl(var(--success))",
          foreground: "hsl(var(--success-foreground))",
        },
        warning: {
          DEFAULT: "hsl(var(--warning))",
          foreground: "hsl(var(--warning-foreground))",
        },
        // Settings → Branding → Accent color (brand.accentColor), applied at runtime by
        // branding.ts's setBrand() — decorative accent use (gradients, small captions,
        // badges), never a literal hex/arbitrary-value class, so a white-label deployment
        // can actually change it without a rebuild.
        "brand-accent": {
          DEFAULT: "hsl(var(--brand-accent))",
          foreground: "hsl(var(--brand-accent-foreground))",
        },
        sidebar: {
          DEFAULT: "hsl(var(--sidebar))",
          foreground: "hsl(var(--sidebar-foreground))",
          accent: "hsl(var(--sidebar-accent))",
          border: "hsl(var(--sidebar-border))",
        },
        brand: {
          navy: "#161B33",
          navyDark: "#0D1024",
          green: "#57B33B",
          // Darkened from #3C8A27 — that value still only cleared 4.32:1 against white
          // (below WCAG AA's 4.5:1), the shade this token exists for readable green
          // text/links on light backgrounds (badges, "Forgot your PIN?" / "Explore More").
          greenDark: "#3C7A29",
          cyan: "#17A9C9",
          blue: "#5B93E0",
          pink: "#F53BA6",
          violet: "#7C5CFC",
          amber: "#F5A524",
          cream: "#FFF8EF",
          ink: "#3A2A18",
          // The logo's orange (Docs/newlogo.png): `from`/`to` are the mark's own gradient ends,
          // DEFAULT is the readable accent on dark call surfaces, `deep` the solid fill.
          orange: {
            DEFAULT: "#FF8A3D",
            light: "#FFA45C",
            deep: "#F26B1D",
            from: "#F7931E",
            to: "#F2611A",
            // Orange text: deep on the light classroom, bright on the dark one (--call-accent-ink).
            ink: "rgb(var(--call-accent-ink) / <alpha-value>)",
          },
        },
        // Live classroom (Meet-style call UI): a light room in white and soft greys, with the
        // logo's orange for actions. `ink` is the text colour; `ink/NN` gives the matching tints.
        // Values live in index.css (--call-*), light by default and swapped under .dark, so the
        // classroom follows the app's own light/dark setting (lib/theme.ts).
        call: {
          bg: "rgb(var(--call-bg) / <alpha-value>)",
          surface: "rgb(var(--call-surface) / <alpha-value>)",
          raised: "rgb(var(--call-raised) / <alpha-value>)",
          hover: "rgb(var(--call-hover) / <alpha-value>)",
          muted: "rgb(var(--call-muted) / <alpha-value>)",
          ink: "rgb(var(--call-ink) / <alpha-value>)",
          /** Warning text (amber) and error text (red) tuned for each theme. */
          warn: "rgb(var(--call-warn) / <alpha-value>)",
          "danger-ink": "rgb(var(--call-danger-ink) / <alpha-value>)",
          danger: "#EA4335",
          "danger-hover": "#D93025",
          "danger-soft": "#F28B82",
        },
        role: {
          admin: "#1B5FC1",
          subadmin: "#0A6F63",
          admission: "#6F49C4", // kept in sync with ROLE_META.admission.hex in src/lib/roles.ts
          teacher: "#C2410C",
          parent: "#18713B",
          student: "#2C60B6",
          // Was #0D9488 — nearly indistinguishable from subadmin's #0E9C8C (the two read
          // as the same teal side-by-side on PortalSelect/marketing's all-8-roles grid) and
          // literally identical to CHART_PALETTE's own teal, double-booking one hex for two
          // unrelated meanings. Moved into the one genuinely open hue gap left in the whole
          // palette (nothing else in brand/role/status/chart sits between teacher's orange
          // and parent's green) — a goldenrod distinct from every other role, brand, and
          // status color. Navy clears 5.2:1 against it (picked automatically by
          // pickAccentForegroundHsl), same mechanism as every other role but admission.
          coordinator: "#7F5C08",
          // Was #7C3AED — one of five near-identical purples/violets in the system (with
          // admission's role color, brand.violet, CHART_PALETTE's violet and status.demo),
          // and the one most exposed by it: management sits beside admission in the same
          // all-8-roles grid (PortalSelect, marketing Home) where the two read as the same
          // hue. Shifted into the empty ~40° gap between the blue cluster (admin/student)
          // and the purple cluster (admission) — a distinct indigo, not "another purple."
          management: "#4F46E5",
          // Kept in sync with ROLE_META.itadmin.hex in src/lib/roles.ts.
          itadmin: "#066B84",
          // Kept in sync with ROLE_META.executive.hex in src/lib/roles.ts.
          executive: "#A04A08",
          // Kept in sync with ROLE_META.marketing.hex in src/lib/roles.ts.
          marketing: "#AB4009",
        },
        status: {
          scheduled: "#EAB308",
          completed: "#22C55E",
          // Was #EF4444 (Tailwind red-500) — a second, lighter red alongside --destructive's
          // #C52020, both meaning "cancelled/danger" and both visible in the same screen
          // (Sessions.tsx's cancelled-status dot next to its destructive-styled Cancel
          // button/dialog). Unified to the same red so "danger" has one consistent shade.
          cancelled: "#C52020",
          noshow: "#3B82F6",
          // Was #A855F7 — sat inside the same 20°-wide purple band as admission's role color
          // (#8356E7, which --primary is repointed to app-wide on the Admission portal), so
          // every row of DemoScheduling.tsx — where every session IS a demo — showed two
          // slightly-off purples together. Shifted into fuchsia, clearly its own hue rather
          // than a near-miss of the portal's own brand purple. Only ever rendered as a small
          // status dot (see StatusBadge.tsx) — no paired foreground text to re-check.
          demo: "#D946EF",
          rescheduled: "#F97316",
          holiday: "#94A3B8",
          leave: "#EC4899",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
        xl: "calc(var(--radius) + 4px)",
        "2xl": "calc(var(--radius) + 10px)",
      },
      boxShadow: {
        // Three elevations only: controls, cards, and anything that floats above the page.
        soft: "0 1px 2px 0 rgb(15 23 42 / 0.05)",
        card: "0 1px 2px 0 rgb(15 23 42 / 0.04), 0 1px 3px 0 rgb(15 23 42 / 0.03)",
        raised: "0 2px 4px -1px rgb(15 23 42 / 0.05), 0 8px 20px -8px rgb(15 23 42 / 0.12)",
        pop: "0 4px 12px -4px rgb(15 23 42 / 0.08), 0 16px 40px -12px rgb(15 23 42 / 0.22)",
      },
      keyframes: {
        "accordion-down": { from: { height: "0" }, to: { height: "var(--radix-accordion-content-height)" } },
        "accordion-up": { from: { height: "var(--radix-accordion-content-height)" }, to: { height: "0" } },
        "fade-in": { from: { opacity: "0" }, to: { opacity: "1" } },
        "slide-up": { from: { opacity: "0", transform: "translateY(6px)" }, to: { opacity: "1", transform: "translateY(0)" } },
        "pop-in": { "0%": { opacity: "0", transform: "scale(0.9)" }, "100%": { opacity: "1", transform: "scale(1)" } },
        confetti: {
          "0%": { transform: "translateY(0) translateX(0) rotate(0)", opacity: "1" },
          "55%": { transform: "translateY(160px) translateX(var(--drift, 24px)) rotate(200deg)", opacity: "1" },
          "100%": { transform: "translateY(340px) translateX(0) rotate(420deg)", opacity: "0" },
        },
        // Sparks fired outward from the celebration card on entry — the radial layer
        // that makes the moment read as a "burst" rather than confetti falling alone.
        "spark-burst": {
          "0%": { transform: "translate(-50%, -50%) scale(0.4)", opacity: "1" },
          "100%": { transform: "translate(calc(-50% + var(--tx, 80px)), calc(-50% + var(--ty, -80px))) scale(1)", opacity: "0" },
        },
        // A punchier badge entrance than a plain fade — overshoots past full size and
        // rotation before settling, the classic "pop" a sticker or medal gets on award.
        "badge-pop": {
          "0%": { transform: "scale(0.4) rotate(-25deg)", opacity: "0" },
          "55%": { transform: "scale(1.2) rotate(10deg)", opacity: "1" },
          "80%": { transform: "scale(0.95) rotate(-4deg)" },
          "100%": { transform: "scale(1) rotate(0deg)", opacity: "1" },
        },
        "page-in": { from: { opacity: "0", transform: "translateY(8px)" }, to: { opacity: "1", transform: "translateY(0)" } },
        shimmer: { from: { transform: "translateX(-100%)" }, to: { transform: "translateX(100%)" } },
        // Gentle bob for floating decorative badges (marketing hero) — small amplitude,
        // slow enough to read as "hovering" rather than distracting.
        float: { "0%, 100%": { transform: "translateY(0)" }, "50%": { transform: "translateY(-8px)" } },
        // Marketing chat's AI orb: a slowly turning gradient core, a breathing halo, and
        // equalizer-style bars while it speaks.
        "orb-spin": { from: { transform: "rotate(0deg)" }, to: { transform: "rotate(360deg)" } },
        "orb-breathe": { "0%, 100%": { transform: "scale(1)", opacity: "0.55" }, "50%": { transform: "scale(1.12)", opacity: "0.9" } },
        "orb-wave": { "0%, 100%": { transform: "scaleY(0.35)" }, "50%": { transform: "scaleY(1)" } },
        // Live class reactions: float up and fade, like Meet's.
        "reaction-rise": {
          "0%": { transform: "translateY(12px) scale(0.6)", opacity: "0" },
          "12%": { transform: "translateY(0) scale(1)", opacity: "1" },
          "80%": { opacity: "1" },
          "100%": { transform: "translateY(-160px) scale(1)", opacity: "0" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "fade-in": "fade-in 0.25s ease-out",
        "slide-up": "slide-up 0.3s ease-out",
        "pop-in": "pop-in 0.2s cubic-bezier(0.16,1,0.3,1)",
        confetti: "confetti 1.9s ease-in forwards",
        "spark-burst": "spark-burst 0.7s cubic-bezier(0.16,1,0.3,1) forwards",
        "badge-pop": "badge-pop 0.5s cubic-bezier(0.34,1.56,0.64,1) forwards",
        "page-in": "page-in 0.28s cubic-bezier(0.16,1,0.3,1)",
        shimmer: "shimmer 1.8s ease-in-out infinite",
        float: "float 4s ease-in-out infinite",
        "orb-spin": "orb-spin 6s linear infinite",
        "orb-breathe": "orb-breathe 3.2s ease-in-out infinite",
        "orb-wave": "orb-wave 0.9s ease-in-out infinite",
        "reaction-rise": "reaction-rise 3.8s ease-out forwards",
      },
    },
  },
  plugins: [
    animate,
    // `rtl:` variant, active whenever lib/i18n.ts's "lang-ar" class is on <body> (Arabic
    // selected). `dir="rtl"` alone already mirrors flexbox/text-alignment for free, but
    // NOT physical-direction utilities used directly in markup (ml-/mr-/pl-/pr-/left-/
    // right-/rounded-l-/rounded-r-, or an icon like ArrowRight that should visually point
    // the other way) — those need an explicit `rtl:` override wherever they appear.
    // Usage: `className="ml-2 rtl:ml-0 rtl:mr-2"` or `"rtl:-scale-x-100"` to flip an icon.
    plugin(({ addVariant }) => {
      addVariant("rtl", ".lang-ar &");
    }),
  ],
} satisfies Config;
