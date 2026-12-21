-- CreateEnum
CREATE TYPE "DrawPhase" AS ENUM ('CHOOSING', 'DRAWING', 'REVEAL', 'FINISHED');

-- CreateEnum
CREATE TYPE "DrawPlayerStatus" AS ENUM ('ACTIVE', 'FORFEITED');

-- CreateTable
CREATE TABLE "DrawGame" (
    "sessionId" TEXT NOT NULL,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "phase" "DrawPhase" NOT NULL,
    "rounds" INTEGER NOT NULL,
    "drawSeconds" INTEGER NOT NULL,
    "hints" BOOLEAN NOT NULL,
    "drawOrder" TEXT[],
    "turn" INTEGER NOT NULL DEFAULT 0,
    "choices" JSONB NOT NULL DEFAULT '[]',
    "word" TEXT,
    "revealed" INTEGER[],
    "phaseEndsAt" TIMESTAMP(3),
    "drawStartedAt" TIMESTAMP(3),
    "guesses" JSONB NOT NULL DEFAULT '[]',
    "turnPoints" JSONB NOT NULL DEFAULT '{}',
    "usedWords" TEXT[],
    "lastTurnReason" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "finishedAt" TIMESTAMP(3),
    "winnerIds" TEXT[],
    "finishReason" TEXT,

    CONSTRAINT "DrawGame_pkey" PRIMARY KEY ("sessionId")
);

-- CreateTable
CREATE TABLE "DrawPlayer" (
    "sessionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "seat" INTEGER NOT NULL,
    "status" "DrawPlayerStatus" NOT NULL DEFAULT 'ACTIVE',
    "score" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "DrawPlayer_pkey" PRIMARY KEY ("sessionId","userId")
);

-- CreateTable
CREATE TABLE "DrawTurn" (
    "sessionId" TEXT NOT NULL,
    "turn" INTEGER NOT NULL,
    "round" INTEGER NOT NULL,
    "drawerId" TEXT NOT NULL,
    "word" TEXT NOT NULL,
    "points" JSONB NOT NULL,
    "drawing" JSONB,
    "reason" TEXT NOT NULL,
    "endedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DrawTurn_pkey" PRIMARY KEY ("sessionId","turn")
);

-- AddForeignKey
ALTER TABLE "DrawGame" ADD CONSTRAINT "DrawGame_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "GameSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DrawPlayer" ADD CONSTRAINT "DrawPlayer_sessionId_userId_fkey" FOREIGN KEY ("sessionId", "userId") REFERENCES "GamePlayer"("sessionId", "userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DrawTurn" ADD CONSTRAINT "DrawTurn_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "GameSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

