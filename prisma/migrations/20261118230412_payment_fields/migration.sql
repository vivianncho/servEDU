-- AlterTable
ALTER TABLE "Booking" ADD COLUMN "metAt" DATETIME;

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastInitial" TEXT NOT NULL DEFAULT '',
    "year" TEXT NOT NULL DEFAULT '',
    "major" TEXT NOT NULL DEFAULT '',
    "bio" TEXT NOT NULL DEFAULT '',
    "interests" TEXT NOT NULL DEFAULT '',
    "avatarHue" INTEGER NOT NULL DEFAULT 250,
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
INSERT INTO "new_User" ("avatarHue", "bio", "campusId", "createdAt", "email", "emailVerifiedAt", "firstName", "id", "interests", "isAdmin", "lastInitial", "major", "passwordHash", "schoolEmail", "status", "studentVerificationMethod", "studentVerifiedAt", "verifiedCampusId", "year") SELECT "avatarHue", "bio", "campusId", "createdAt", "email", "emailVerifiedAt", "firstName", "id", "interests", "isAdmin", "lastInitial", "major", "passwordHash", "schoolEmail", "status", "studentVerificationMethod", "studentVerifiedAt", "verifiedCampusId", "year" FROM "User";
DROP TABLE "User";
ALTER TABLE "new_User" RENAME TO "User";
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE UNIQUE INDEX "User_schoolEmail_key" ON "User"("schoolEmail");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
