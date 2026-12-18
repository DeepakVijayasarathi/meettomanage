import { configDefaults, defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  server: {
    port: 5173,
    // Test runs write HTML reports and traces inside the project. Vite treats any changed .html file as a
    // reason to reload every open page, which reloaded the browsers mid-test and made the suite flaky and slow.
    watch: {
      ignored: ["**/.test-dashboard/**", "**/playwright-report/**", "**/test-results/**", "**/qa-report/**"],
    },
    // Routes are lazy-loaded, so a cold dev server compiles each on first visit. Under parallel
    // E2E load that left login, classroom and guest-join pages on "Loading" past the test timeouts.
    warmup: {
      clientFiles: [
        "./src/main.tsx",
        "./src/App.tsx",
        "./src/features/auth/Login.tsx",
        "./src/features/parent/Schedule.tsx",
        "./src/components/AppShell.tsx",
        "./src/features/classroom/*.tsx",
        "./src/features/{teacher,parent,coordinator,admission,management,subadmin,admin}/*.tsx",
        "./src/features/public/GuestJoin.tsx",
        "./src/features/public/PersonalRoomGuestJoin.tsx",
      ],
    },
    proxy: {
      // Same as nginx.conf: an academy's app manifest is built by the API but served from the web origin.
      "^/t/[^/]+/manifest\\.webmanifest$": {
        target: process.env.E2E_TENANT_API_ORIGIN ?? "https://api.meettomanage.cloud",
        changeOrigin: true,
        rewrite: (requestPath) => requestPath.replace("manifest.webmanifest", "api/settings/app-manifest"),
      },
      "^/__api/": {
        target: process.env.E2E_TENANT_API_ORIGIN ?? "https://api.meettomanage.cloud",
        changeOrigin: true,
        ws: true,
        rewrite: (requestPath) => requestPath.slice("/__api".length),
      },
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    css: false,
    // Agent worktrees under .claude/ hold full repo copies with their own node_modules
    // resolution; collecting them yields duplicate-React failures unrelated to this app.
    // desktop/demo-guard.test.cjs is a standalone Node assertion script (run by
    // desktop/package.json), not a Vitest suite. Vitest 5 started collecting it and
    // failing CI with "No test suite found", which prevented Jenkins deployment.
    exclude: [...configDefaults.exclude, ".claude/**", "e2e/**", "e2e-live/**", "desktop/**"],
  },
  build: {
    rollupOptions: {
      output: {
        // Split framework/vendor code (changes rarely) from app code (changes every
        // deploy) so a deploy doesn't force every returning visitor to re-download
        // React/Radix/router again — those chunks stay cached across releases.
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          // Small utilities the app shell and recharts both use. Rollup otherwise parks them in the
          // chart chunk, which makes the entry import all of recharts just to get `clsx`.
          if (/[\\/](clsx|tailwind-merge|class-variance-authority)[\\/]/.test(id)) return "vendor-react";
          if (/[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/.test(id)) {
            return "vendor-react";
          }
          if (id.includes("@radix-ui")) {
            return "vendor-radix";
          }
          // recharts (plus its own charting-specific dependency graph) was landing
          // inside whichever feature chunk first imported it — Rollup's automatic
          // splitting still isolates it into a shared chunk since many routes pull
          // it in, but that chunk's hash changes on almost every deploy along with
          // the app code it happens to get named after, forcing a ~375KB re-download
          // of a large, rarely-changing chart library that most portal dashboards
          // load on first visit. Same fix as vendor-react/vendor-radix: pin it to
          // its own stable chunk so it only invalidates when recharts itself bumps.
          if (/[\\/](recharts|recharts-scale|victory-vendor|react-smooth|d3-[a-z-]+)[\\/]/.test(id)) {
            return "vendor-recharts";
          }
        },
      },
    },
  },
});
