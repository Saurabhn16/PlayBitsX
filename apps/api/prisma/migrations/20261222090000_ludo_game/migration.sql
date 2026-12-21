-- CreateEnum
CREATE TYPE "LudoPhase" AS ENUM ('PLAYING', 'FINISHED');

-- CreateEnum
CREATE TYPE "LudoTurnPhase" AS ENUM ('ROLL', 'MOVE');

-- CreateEnum
CREATE TYPE "LudoPlayerStatus" AS ENUM ('ACTIVE', 'FINISHED', 'FORFEITED');

-- CreateEnum
CREATE TYPE "LudoMoveKind" AS ENUM ('PLAYER', 'ONLY_MOVE', 'TIMEOUT');

-- CreateTable
CREATE TABLE "LudoGame" (
    "sessionId" TEXT NOT NULL,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "phase" "LudoPhase" NOT NULL,
    "turnPhase" "LudoTurnPhase" NOT NULL,
    "turnTimeLimitSeconds" INTEGER NOT NULL,
    "quickGame" BOOLEAN NOT NULL,
    "threeSixes" BOOLEAN NOT NULL,
    "captureBonus" BOOLEAN NOT NULL,
    "overshootBounces" BOOLEAN NOT NULL,
    "turnIndex" INTEGER NOT NULL DEFAULT 0,
    "dice" INTEGER,
    "sixes" INTEGER NOT NULL DEFAULT 0,
    "autoMoveAt" TIMESTAMP(3),
    "turnDeadlineAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3) NOT NULL,
    "finishedAt" TIMESTAMP(3),
    "finishOrder" TEXT[],
    "winnerIds" TEXT[],
    "finishReason" TEXT,

    CONSTRAINT "LudoGame_pkey" PRIMARY KEY ("sessionId")
);

-- CreateTable
CREATE TABLE "LudoPlayer" (
    "sessionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "seat" INTEGER NOT NULL,
    "colour" INTEGER NOT NULL,
    "status" "LudoPlayerStatus" NOT NULL DEFAULT 'ACTIVE',
    "tokens" INTEGER[],
    "captures" INTEGER NOT NULL DEFAULT 0,
    "consecutiveTimeouts" INTEGER NOT NULL DEFAULT 0,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "LudoPlayer_pkey" PRIMARY KEY ("sessionId","userId")
);

-- CreateTable
CREATE TABLE "LudoMove" (
    "sessionId" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "playerId" TEXT NOT NULL,
    "roll" INTEGER NOT NULL,
    "token" INTEGER,
    "fromPos" INTEGER,
    "toPos" INTEGER,
    "captured" JSONB NOT NULL DEFAULT '[]',
    "kind" "LudoMoveKind" NOT NULL DEFAULT 'PLAYER',
    "noMove" TEXT,
    "bonus" BOOLEAN NOT NULL DEFAULT false,
    "finished" BOOLEAN NOT NULL DEFAULT false,
    "movedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LudoMove_pkey" PRIMARY KEY ("sessionId","sequence")
);

-- CreateIndex
CREATE INDEX "LudoPlayer_sessionId_seat_idx" ON "LudoPlayer"("sessionId", "seat");

-- AddForeignKey
ALTER TABLE "LudoGame" ADD CONSTRAINT "LudoGame_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "GameSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LudoPlayer" ADD CONSTRAINT "LudoPlayer_sessionId_userId_fkey" FOREIGN KEY ("sessionId", "userId") REFERENCES "GamePlayer"("sessionId", "userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LudoMove" ADD CONSTRAINT "LudoMove_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "GameSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

