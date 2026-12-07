-- AlterTable
ALTER TABLE "User" ADD COLUMN "name" TEXT NOT NULL DEFAULT '';
ALTER TABLE "User" ADD COLUMN "major" TEXT NOT NULL DEFAULT 'Computer Science';
ALTER TABLE "User" ADD COLUMN "college" TEXT NOT NULL DEFAULT 'UNC Charlotte';
ALTER TABLE "User" ADD COLUMN "classStanding" TEXT NOT NULL DEFAULT 'Freshman';
ALTER TABLE "User" ADD COLUMN "graduationYear" INTEGER;

-- AlterTable
ALTER TABLE "Project" ADD COLUMN "highlight" TEXT;

-- AlterTable
-- Resume is rebuilt instead of ALTERed: SQLite rejects ADD COLUMN with a non-constant
-- default (CURRENT_TIMESTAMP), so adding "updatedAt" fails on any existing dev.db.
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Resume" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "title" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "bullets" TEXT NOT NULL DEFAULT '[]',
    "content" TEXT,
    "userId" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Resume_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Resume" ("id", "title", "date", "content", "userId", "createdAt", "updatedAt")
SELECT "id", "title", "date", "content", "userId", "createdAt", CURRENT_TIMESTAMP FROM "Resume";
DROP TABLE "Resume";
ALTER TABLE "new_Resume" RENAME TO "Resume";
PRAGMA foreign_keys=ON;
CREATE INDEX "Resume_userId_idx" ON "Resume"("userId");

