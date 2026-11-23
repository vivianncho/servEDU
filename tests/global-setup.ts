import { execSync } from "node:child_process";
import { rmSync } from "node:fs";

// Fresh SQLite database for integration tests (prisma/test.db).
export default function setup() {
  rmSync("prisma/test.db", { force: true });
  rmSync(".test-uploads", { recursive: true, force: true });
  execSync("npx prisma migrate deploy", { stdio: "ignore", env: { ...process.env, DATABASE_URL: "file:./test.db" } });
  return () => {
    rmSync("prisma/test.db", { force: true });
    rmSync(".test-uploads", { recursive: true, force: true });
  };
}
