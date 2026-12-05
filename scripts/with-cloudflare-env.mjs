// `node scripts/with-cloudflare-env.mjs <env> <command> [args...]` runs the
// command with CLOUDFLARE_ENV=<env>, which makes `vite build`
// (@cloudflare/vite-plugin) build wrangler.jsonc's env.<env>
// (docs/DEPLOY_PROD.md「通常のデプロイ」). A script, not
// `CLOUDFLARE_ENV=dev npm run build`, so that it also runs under Windows' cmd.
import { spawnSync } from "node:child_process";

const [env, command, ...args] = process.argv.slice(2);
if (!env || !command) {
  console.error(
    "usage: node scripts/with-cloudflare-env.mjs <env> <command> [args...]",
  );
  process.exit(1);
}
const result = spawnSync(command, args, {
  stdio: "inherit",
  // npm puts .cmd shims on the PATH on Windows; those need a shell.
  shell: process.platform === "win32",
  env: { ...process.env, CLOUDFLARE_ENV: env },
});
if (result.error) console.error(result.error);
process.exit(result.status ?? 1);
