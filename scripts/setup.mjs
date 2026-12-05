// One-command local setup: creates .env, applies migrations, seeds demo data.
// Runs automatically before `npm run dev`.
//   node scripts/setup.mjs          # only what's needed
//   node scripts/setup.mjs --reset  # wipe all data + uploads and reseed (safe while the dev server runs)
import { execSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { appendFileSync, copyFileSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const reset = process.argv.includes("--reset");
const run = (cmd) => execSync(cmd, { stdio: "inherit" });

if (!existsSync(".env")) {
  copyFileSync(".env.example", ".env");
  console.log("Created .env from .env.example");
} else {
  // Add settings introduced since .env was created, without touching existing values.
  const have = new Set(readFileSync(".env", "utf8").split("\n").map((l) => l.split("=")[0].trim()));
  const missing = readFileSync(".env.example", "utf8").split("\n").filter((l) => /^[A-Z_]+=/.test(l) && !have.has(l.split("=")[0]));
  if (missing.length) {
    appendFileSync(".env", "\n# Added by scripts/setup.mjs\n" + missing.join("\n") + "\n");
    console.log("Added new settings to .env:", missing.map((l) => l.split("=")[0]).join(", "));
  }
}

// A random secret for hashing sign-in codes, generated once per machine.
{
  const env = readFileSync(".env", "utf8");
  if (!/^AUTH_SECRET="?[^"\s]{32,}/m.test(env)) {
    const secret = randomBytes(48).toString("base64url");
    writeFileSync(".env", /^AUTH_SECRET=.*$/m.test(env) ? env.replace(/^AUTH_SECRET=.*$/m, `AUTH_SECRET="${secret}"`) : env + `\nAUTH_SECRET="${secret}"\n`);
    console.log("Generated AUTH_SECRET in .env");
  }
}

if (reset || !existsSync("prisma/dev.db")) {
  console.log(reset ? "Resetting local database and uploads…" : "First run: creating local database…");
  for (const d of ["listings", "avatars", "campuses"]) rmSync(`uploads/${d}`, { recursive: true, force: true });
  run("npx prisma migrate deploy");
  run("npx prisma db seed");
} else {
  // Apply any new migrations (quiet when there are none).
  execSync("npx prisma migrate deploy", { stdio: "ignore" });
  // Add any real schools from prisma/schools.ts (never removes or overwrites).
  run("npx tsx prisma/schools.ts");
}
