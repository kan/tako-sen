import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig, type Plugin } from "vite";
import vue from "@vitejs/plugin-vue";
import { VitePWA } from "vite-plugin-pwa";
import {
  licensesPlugin,
  SERVER_PACKAGES,
  SERVICE_WORKER_PACKAGES,
} from "./scripts/licenses-plugin.ts";

/**
 * The vars scripts/dev.mjs passes to the Worker under `vite`, as JSON in
 * TAKO_DEV_VARS (kan/game docs/GAME_GUIDE.md「ローカルの開発」): what
 * `wrangler dev --var` used to give. Unlike `--var`, they lose to .dev.vars
 * (or .env), which vite reads for every name passed here too, so
 * scripts/dev.mjs refuses to start when both name one, unless the value came
 * from that file.
 */
function devVars(): Record<string, string> {
  return JSON.parse(process.env.TAKO_DEV_VARS ?? "{}");
}

/** The plugins, run in the screen's environment alone. */
function clientOnly(plugins: Plugin[]): Plugin[] {
  for (const plugin of plugins) {
    // A plugin's own condition still applies.
    const own = plugin.applyToEnvironment;
    plugin.applyToEnvironment = (environment) =>
      environment.name === "client" && (own ? own(environment) : true);
  }
  return plugins;
}

export default defineConfig(({ command }) => ({
  plugins: [
    vue(),
    // The Worker (src/worker/) is built and served together with the screen.
    // `CLOUDFLARE_ENV=dev|production` picks wrangler.jsonc's env at build
    // time; without it the top level (local) is used (docs/DEPLOY_PROD.md).
    cloudflare({
      inspectorPort: process.env.TAKO_INSPECTOR_PORT
        ? Number(process.env.TAKO_INSPECTOR_PORT)
        : undefined,
      // Also called by `vite build`: the local values must not reach a
      // deployed Worker.
      config:
        command === "serve"
          ? (config) => ({ vars: { ...config.vars, ...devVars() } })
          : undefined,
    }),
    licensesPlugin({
      serviceWorker: SERVICE_WORKER_PACKAGES,
      server: SERVER_PACKAGES,
    }),
    // An installable app with a service worker, as vegtab has
    // (vegtab frontend/vite.config.ts). The worker keeps the screens for
    // offline starts and shows the daily notice (public/push-sw.js). The
    // screen's build only: in the Worker's environment it would add its own
    // files to the Worker (kan/vegtab#135).
    ...clientOnly(
      VitePWA({
        registerType: "autoUpdate",
        // The manifest's icons are left to the globs below.
        includeManifestIcons: false,
        // Registered from src/main.ts, after the screens are up.
        injectRegister: false,
        manifest: {
          name: "TAKO-SEN",
          short_name: "TAKO-SEN",
          description: "タコを置いていくロジックパズル",
          lang: "ja",
          theme_color: "#fff7ec",
          background_color: "#fff7ec",
          display: "standalone",
          start_url: "/",
          scope: "/",
          icons: [
            { src: "/pwa-192.png", sizes: "192x192", type: "image/png" },
            { src: "/pwa-512.png", sizes: "512x512", type: "image/png" },
            {
              src: "/pwa-maskable-512.png",
              sizes: "512x512",
              type: "image/png",
              purpose: "maskable",
            },
          ],
        },
        workbox: {
          // licenses.json, so the About dialog lists them offline too. Named
          // alone, so no other JSON joins the precache by accident.
          globPatterns: ["**/*.{js,css,html,svg,png,woff2}", "licenses.json"],
          // Not needed offline: the large icons are fetched by the system when
          // the app is added, and push-sw.js is part of the worker itself.
          globIgnores: [
            "pwa-512.png",
            "pwa-maskable-512.png",
            "apple-touch-icon.png",
            "push-sw.js",
          ],
          // Every page is the app; the API is never answered from the cache.
          // Its answers depend on the device's ID cookie, which a cache key
          // does not see: vegtab once served the old account's answers after
          // a transfer.
          navigateFallback: "/index.html",
          navigateFallbackDenylist: [/^\/api\//],
          importScripts: ["/push-sw.js"],
          // A new version takes over at once (registerType "autoUpdate" then
          // reloads the page) and the old version's files go. Without these
          // the new worker waited until every tab of the game was closed.
          skipWaiting: true,
          clientsClaim: true,
          cleanupOutdatedCaches: true,
        },
      }),
    ),
  ],
  environments: {
    client: {
      build: {
        // Vite 6's default. Vite 8 raised it to Safari 16.4, but styles.css
        // still supports iOS Safari before 16.2, so keep the older browsers
        // here. The screen's alone: at the top level it would reach the
        // Worker's environment too and stop the build.
        target: ["es2020", "edge88", "firefox78", "chrome87", "safari14"],
      },
    },
  },
  server: {
    // Vite admits *.localhost by itself; roji's domain can be another one.
    allowedHosts: process.env.ROJI_HOST ? [process.env.ROJI_HOST] : undefined,
  },
}));
