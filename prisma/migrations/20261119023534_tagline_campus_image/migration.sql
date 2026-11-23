-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Listing" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "providerId" TEXT NOT NULL,
    "campusId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "tagline" TEXT NOT NULL DEFAULT '',
    "short" TEXT NOT NULL,
    "includes" TEXT NOT NULL DEFAULT '',
    "provides" TEXT NOT NULL DEFAULT '',
    "pricing" TEXT NOT NULL,
    "priceCents" INTEGER,
    "durationMins" INTEGER NOT NULL DEFAULT 60,
    "durationNote" TEXT NOT NULL DEFAULT '',
    "locations" TEXT NOT NULL DEFAULT 'campus',
    "policy" TEXT NOT NULL DEFAULT '',
    "hue" INTEGER NOT NULL DEFAULT 220,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "moderation" TEXT NOT NULL DEFAULT 'APPROVED',
    "moderationNote" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Listing_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Listing_campusId_fkey" FOREIGN KEY ("campusId") REFERENCES "Campus" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Listing" ("campusId", "category", "createdAt", "durationMins", "durationNote", "hue", "id", "includes", "locations", "moderation", "moderationNote", "policy", "priceCents", "pricing", "providerId", "provides", "short", "status", "title", "updatedAt") SELECT "campusId", "category", "createdAt", "durationMins", "durationNote", "hue", "id", "includes", "locations", "moderation", "moderationNote", "policy", "priceCents", "pricing", "providerId", "provides", "short", "status", "title", "updatedAt" FROM "Listing";
DROP TABLE "Listing";
ALTER TABLE "new_Listing" RENAME TO "Listing";
CREATE INDEX "Listing_campusId_status_idx" ON "Listing"("campusId", "status");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
