// Starts the local development servers (AGENTS.md「ローカルでの開発サーバー」,
// kan/game docs/GAME_GUIDE.md「ローカルの開発」): the kan-game.app ID platform
// (kan/game's cf dev) and the game (vite). The screen and the Worker (the API)
// are both served by vite through @cloudflare/vite-plugin, so there is no /api
// proxy. The ID platform takes a free port, so another project's dev server
// cannot collide. The API reaches it through the dev registry,
// which links the `ID` service binding to the running kan/game Worker.
//
// Under `roji run`, vite listens on the port roji chose and both Workers
// accept the URL roji assigned as an origin. Without roji the screen keeps
// 5173 and fails if that is taken: the Workers accept only the origins they
// were given.
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:net";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "dotenv";

/** `count` distinct free ports: all are held until every one is chosen. */
async function freePorts(count) {
  const servers = await Promise.all(
    Array.from(
      { length: count },
      () =>
        new Promise((resolve, reject) => {
          const server = createServer();
          server.once("error", reject);
          server.listen(0, "127.0.0.1", () => resolve(server));
        }),
    ),
  );
  const ports = servers.map((server) => String(server.address().port));
  await Promise.all(
    servers.map((server) => new Promise((resolve) => server.close(resolve))),
  );
  return ports;
}

/**
 * The variables of a .dev.vars file; none if there is no file. Parsed by
 * dotenv, the parser wrangler uses too (comments, `export`, `KEY: value`, the
 * last of a repeated name; node:util's parseEnv misses `KEY: value`). Their
 * versions may differ, but these rules have held across dotenv 16.
 */
function devVars(file) {
  return existsSync(file)
    ? new Map(Object.entries(parse(readFileSync(file, "utf8"))))
    : new Map();
}

// kan/game beside this repository, unless KAN_GAME_DIR says otherwise.
const gameDir = resolve(
  process.env.KAN_GAME_DIR ??
    fileURLToPath(new URL("../../game", import.meta.url)),
);
const publicKeys = devVars(resolve(gameDir, ".dev.vars")).get("ID_PUBLIC_KEYS");
if (!publicKeys) {
  console.error(
    `kan/game is needed at ${gameDir} with its local key: run \`npm install\`, \`npm run generate-key -- --dev-vars\` and \`npm run db:migrate:local\` there (see its README), or set KAN_GAME_DIR.`,
  );
  process.exit(1);
}

// The ID platform's port, and a devtools port for each Worker.
const [gamePort, apiInspector, gameInspector] = await freePorts(3);
const rojiUrl = process.env.ROJI_URL;
const screenPort = (rojiUrl && process.env.PORT) || "5173";
const screenOrigins = [
  ...(rojiUrl ? [new URL(rojiUrl).origin] : []),
  `http://localhost:${screenPort}`,
].join(",");
const portal = `http://localhost:${gamePort}`;

// npm puts .cmd shims on the PATH on Windows; those need a shell.
const shell = process.platform === "win32";

// One dev registry for both processes: vite-plugin's default
// (~/.config/cloudflare/dev-registry/v5) differs from wrangler dev's, and `ID`
// would then fail with `Worker "kan-game-local" not found`. The path is the
// one kan/game docs/GAME_GUIDE.md「ローカルの開発」 settles on (wrangler's
// default on Linux; elsewhere wrangler's default differs, but both processes
// get this value anyway).
// CLOUDFLARE_ENV left in the shell would pick an env of this wrangler.jsonc,
// and vite would read that env's files too (kan/vegtab#135). kan/game gets
// `--mode local` besides. Neither process gets it.
const { CLOUDFLARE_ENV: _, ...parentEnv } = process.env;
const registryEnv = {
  ...parentEnv,
  CLOUDFLARE_DEV_REGISTRY_PATH: join(
    homedir(),
    ".config",
    ".wrangler",
    "registry",
  ),
};

// The vars the API's Worker gets under vite, as JSON in TAKO_DEV_VARS
// (vite.config.ts devVars). It checks the ID cookie with kan/game's local
// public key, and accepts the screen's origins.
const apiVars = {
  ID_PUBLIC_KEYS: publicKeys,
  ALLOWED_ORIGINS: screenOrigins,
};
// What vite gives the Worker besides: .dev.vars, or without one .env and
// .env.local, the latter winning (wrangler's getVarsForDev; they are read with
// the same parser).
const ownFile = (name) => fileURLToPath(new URL(`../${name}`, import.meta.url));
const ownFiles = (
  existsSync(ownFile(".dev.vars")) ? [".dev.vars"] : [".env", ".env.local"]
).map((name) => ({ name, vars: devVars(ownFile(name)) }));
const ownVars = new Map(ownFiles.flatMap(({ vars }) => [...vars]));
// The daily-v3 boards need a seed secret. A local one is fine to be known; a
// value in this repository's .dev.vars wins.
if (!ownVars.has("DAILY_SEED_SECRET"))
  apiVars.DAILY_SEED_SECRET = "local-daily-seed";
else if (!ownVars.get("DAILY_SEED_SECRET")) {
  // vite would give the Worker the empty value, and every daily board fails.
  console.error(
    "DAILY_SEED_SECRET is empty in the file vite reads: set a value, or remove the line for a local one.",
  );
  process.exit(1);
}
// Web Push stays off locally unless the private key of wrangler.jsonc's local
// VAPID_PUBLIC_KEY, or a pair of one's own (scripts/generate-vapid-keys.ts),
// is given in the environment or in those files. vite takes from the files
// the names wrangler.jsonc declares and those cloudflare({ config }) adds to
// the vars, so once passed here VAPID_PRIVATE_KEY is read from the files too:
// in both places, the files would win, so that is a clash like the others.
const fromFiles = new Set();
for (const name of ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY"])
  if (process.env[name]) apiVars[name] = process.env[name];
  else if (ownVars.get(name)) {
    apiVars[name] = ownVars.get(name);
    fromFiles.add(name);
  }
// Under vite a value in those files beats the one passed here (unlike
// `wrangler dev --var`), so it would be used silently: roji's origin would be
// refused, or the cookie checked with another key. Whatever its value, as
// whether it matches would depend on how the servers were started. A value
// taken from the files themselves is the same either way.
const clashes = ownFiles.flatMap(({ name, vars }) =>
  Object.keys(apiVars)
    .filter((key) => vars.has(key) && !fromFiles.has(key))
    .map((key) => `${key} (${name})`),
);
if (clashes.length > 0) {
  console.error(
    `scripts/dev.mjs passes these itself, but vite would use the value in the file instead: ${clashes.join(", ")}. Remove them from the file.`,
  );
  process.exit(1);
}
// Without .dev.vars vite reads the process environment too: these names come
// through TAKO_DEV_VARS alone.
const viteEnv = { ...registryEnv };
for (const name of Object.keys(apiVars)) delete viteEnv[name];

// The ID platform takes requests from the screen (through the API) and serves
// its own portal pages. cf passes what follows `--` to wrangler dev.
const gameArgs = [
  "dev",
  "--mode",
  "local",
  "--",
  "--port",
  gamePort,
  "--inspector-port",
  gameInspector,
  "--var",
  `ALLOWED_ORIGINS:${screenOrigins}`,
  "--var",
  `PORTAL_ORIGIN:${portal}`,
];

const children = [
  // Only one process may read the keyboard: two readers would split the key
  // presses, so it is this repository's vite. cf is kan/game's own: it is not
  // installed here.
  spawn(
    resolve(gameDir, "node_modules/.bin", shell ? "cf.cmd" : "cf"),
    gameArgs,
    {
      cwd: gameDir,
      stdio: ["ignore", "inherit", "inherit"],
      shell,
      env: registryEnv,
    },
  ),
  // A moved port would be an origin the Workers reject, so fail instead.
  spawn("vite", ["--port", screenPort, "--strictPort"], {
    stdio: "inherit",
    shell,
    env: {
      ...viteEnv,
      TAKO_DEV_VARS: JSON.stringify(apiVars),
      TAKO_INSPECTOR_PORT: apiInspector,
      VITE_KAN_GAME_PORTAL: portal,
    },
  }),
];

let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) child.kill("SIGTERM");
  // A server that ignores SIGTERM must not keep its port.
  setTimeout(() => {
    for (const child of children) child.kill("SIGKILL");
  }, 5000).unref();
}

for (const child of children) {
  child.once("error", (error) => {
    console.error(error);
    stop(1);
  });
  // No server alone is a working app.
  child.once("exit", (code) => stop(code ?? 1));
}
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => stop(0));
