-- CreateEnum
CREATE TYPE "SquaresPhase" AS ENUM ('PLAYING', 'FINISHED');

-- CreateEnum
CREATE TYPE "SquaresPlayerStatus" AS ENUM ('ACTIVE', 'FORFEITED');

-- CreateTable
CREATE TABLE "SquaresGame" (
    "sessionId" TEXT NOT NULL,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "phase" "SquaresPhase" NOT NULL,
    "gridSize" INTEGER NOT NULL,
    "requestedGridSize" INTEGER,
    "turnTimeLimitSeconds" INTEGER NOT NULL,
    "turnIndex" INTEGER NOT NULL DEFAULT 0,
    "chain" INTEGER NOT NULL DEFAULT 0,
    "turnDeadlineAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3) NOT NULL,
    "finishedAt" TIMESTAMP(3),
    "winnerIds" TEXT[],
    "finishReason" TEXT,

    CONSTRAINT "SquaresGame_pkey" PRIMARY KEY ("sessionId")
);

-- CreateTable
CREATE TABLE "SquaresPlayer" (
    "sessionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "seat" INTEGER NOT NULL,
    "status" "SquaresPlayerStatus" NOT NULL DEFAULT 'ACTIVE',
    "consecutiveTimeouts" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "SquaresPlayer_pkey" PRIMARY KEY ("sessionId","userId")
);

-- CreateTable
CREATE TABLE "SquaresMove" (
    "sessionId" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "line" INTEGER NOT NULL,
    "playerId" TEXT NOT NULL,
    "boxes" INTEGER[],
    "auto" BOOLEAN NOT NULL DEFAULT false,
    "drawnAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SquaresMove_pkey" PRIMARY KEY ("sessionId","sequence")
);

-- CreateIndex
CREATE INDEX "SquaresPlayer_sessionId_seat_idx" ON "SquaresPlayer"("sessionId", "seat");

-- CreateIndex
CREATE UNIQUE INDEX "SquaresMove_sessionId_line_key" ON "SquaresMove"("sessionId", "line");

-- AddForeignKey
ALTER TABLE "SquaresGame" ADD CONSTRAINT "SquaresGame_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "GameSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SquaresPlayer" ADD CONSTRAINT "SquaresPlayer_sessionId_userId_fkey" FOREIGN KEY ("sessionId", "userId") REFERENCES "GamePlayer"("sessionId", "userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SquaresMove" ADD CONSTRAINT "SquaresMove_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "GameSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

