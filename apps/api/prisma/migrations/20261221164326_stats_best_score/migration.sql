-- AlterTable
ALTER TABLE "PlayerGameStats" ADD COLUMN     "bestScore" INTEGER NOT NULL DEFAULT 0;

-- Backfill from the results already recorded.
UPDATE "PlayerGameStats" s
SET "bestScore" = r."best"
FROM (
  SELECT "userId", "gameId", MAX("score") AS "best"
  FROM "GameResult"
  GROUP BY "userId", "gameId"
) r
WHERE r."userId" = s."userId" AND r."gameId" = s."gameId";
