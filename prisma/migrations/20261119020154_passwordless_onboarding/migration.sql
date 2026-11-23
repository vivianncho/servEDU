-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Campus" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "shortName" TEXT NOT NULL,
    "city" TEXT NOT NULL DEFAULT '',
    "timezone" TEXT NOT NULL DEFAULT 'America/New_York',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "new_Campus" ("active", "createdAt", "id", "name", "shortName", "slug", "timezone") SELECT "active", "createdAt", "id", "name", "shortName", "slug", "timezone" FROM "Campus";
DROP TABLE "Campus";
ALTER TABLE "new_Campus" RENAME TO "Campus";
CREATE UNIQUE INDEX "Campus_slug_key" ON "Campus"("slug");
CREATE TABLE "new_EmailVerification" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT,
    "purpose" TEXT NOT NULL DEFAULT 'SCHOOL',
    "email" TEXT NOT NULL,
    "campusId" TEXT,
    "codeHash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" DATETIME NOT NULL,
    "consumedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EmailVerification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_EmailVerification" ("attempts", "campusId", "codeHash", "consumedAt", "createdAt", "email", "expiresAt", "id", "purpose", "userId") SELECT "attempts", "campusId", "codeHash", "consumedAt", "createdAt", "email", "expiresAt", "id", "purpose", "userId" FROM "EmailVerification";
DROP TABLE "EmailVerification";
ALTER TABLE "new_EmailVerification" RENAME TO "EmailVerification";
CREATE INDEX "EmailVerification_userId_createdAt_idx" ON "EmailVerification"("userId", "createdAt");
CREATE TABLE "new_User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT,
    "firstName" TEXT NOT NULL,
    "lastInitial" TEXT NOT NULL DEFAULT '',
    "year" TEXT NOT NULL DEFAULT '',
    "major" TEXT NOT NULL DEFAULT '',
    "bio" TEXT NOT NULL DEFAULT '',
    "interests" TEXT NOT NULL DEFAULT '',
    "avatarHue" INTEGER NOT NULL DEFAULT 250,
    "avatarKey" TEXT,
    "providerMode" BOOLEAN NOT NULL DEFAULT false,
    "onboardedAt" DATETIME,
    "isAdmin" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "payoutAccountId" TEXT,
    "payoutsEnabled" BOOLEAN NOT NULL DEFAULT false,
    "emailVerifiedAt" DATETIME,
    "campusId" TEXT,
    "schoolEmail" TEXT,
    "studentVerifiedAt" DATETIME,
    "studentVerificationMethod" TEXT,
    "verifiedCampusId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "User_campusId_fkey" FOREIGN KEY ("campusId") REFERENCES "Campus" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "User_verifiedCampusId_fkey" FOREIGN KEY ("verifiedCampusId") REFERENCES "Campus" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_User" ("avatarHue", "bio", "campusId", "createdAt", "email", "emailVerifiedAt", "firstName", "id", "interests", "isAdmin", "lastInitial", "major", "passwordHash", "payoutAccountId", "payoutsEnabled", "schoolEmail", "status", "studentVerificationMethod", "studentVerifiedAt", "verifiedCampusId", "year") SELECT "avatarHue", "bio", "campusId", "createdAt", "email", "emailVerifiedAt", "firstName", "id", "interests", "isAdmin", "lastInitial", "major", "passwordHash", "payoutAccountId", "payoutsEnabled", "schoolEmail", "status", "studentVerificationMethod", "studentVerifiedAt", "verifiedCampusId", "year" FROM "User";
DROP TABLE "User";
ALTER TABLE "new_User" RENAME TO "User";
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE UNIQUE INDEX "User_schoolEmail_key" ON "User"("schoolEmail");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
