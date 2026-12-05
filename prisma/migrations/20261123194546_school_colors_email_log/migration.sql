-- CreateTable
CREATE TABLE "EmailLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT,
    "to" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "providerId" TEXT,
    "error" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EmailLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Campus" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "shortName" TEXT NOT NULL,
    "city" TEXT NOT NULL DEFAULT '',
    "imageKey" TEXT,
    "timezone" TEXT NOT NULL DEFAULT 'America/New_York',
    "colorPrimary" TEXT NOT NULL DEFAULT '#173e78',
    "colorAccent" TEXT NOT NULL DEFAULT '#f5bb38',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "new_Campus" ("active", "city", "createdAt", "id", "imageKey", "name", "shortName", "slug", "timezone") SELECT "active", "city", "createdAt", "id", "imageKey", "name", "shortName", "slug", "timezone" FROM "Campus";
DROP TABLE "Campus";
ALTER TABLE "new_Campus" RENAME TO "Campus";
CREATE UNIQUE INDEX "Campus_slug_key" ON "Campus"("slug");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "EmailLog_createdAt_idx" ON "EmailLog"("createdAt");

-- CreateIndex
CREATE INDEX "EmailLog_to_idx" ON "EmailLog"("to");
