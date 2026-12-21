-- CreateEnum
CREATE TYPE "ChessPhase" AS ENUM ('PLAYING', 'FINISHED');

-- CreateEnum
CREATE TYPE "ChessPlayerStatus" AS ENUM ('ACTIVE', 'FORFEITED');

-- CreateTable
CREATE TABLE "ChessGame" (
    "sessionId" TEXT NOT NULL,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "phase" "ChessPhase" NOT NULL,
    "timeControl" TEXT NOT NULL,
    "colourChoice" TEXT NOT NULL,
    "clockWhite" INTEGER,
    "clockBlack" INTEGER,
    "turnStartedAt" TIMESTAMP(3) NOT NULL,
    "drawOfferBy" TEXT,
    "takebackBy" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "finishedAt" TIMESTAMP(3),
    "winnerIds" TEXT[],
    "finishReason" TEXT,

    CONSTRAINT "ChessGame_pkey" PRIMARY KEY ("sessionId")
);

-- CreateTable
CREATE TABLE "ChessPlayer" (
    "sessionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "seat" INTEGER NOT NULL,
    "colour" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "status" "ChessPlayerStatus" NOT NULL DEFAULT 'ACTIVE',
    "nextDrawOfferAt" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ChessPlayer_pkey" PRIMARY KEY ("sessionId","userId")
);

-- CreateTable
CREATE TABLE "ChessMove" (
    "sessionId" TEXT NOT NULL,
    "ply" INTEGER NOT NULL,
    "fromSq" TEXT NOT NULL,
    "toSq" TEXT NOT NULL,
    "promotion" TEXT,
    "san" TEXT NOT NULL,
    "playedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChessMove_pkey" PRIMARY KEY ("sessionId","ply")
);

-- AddForeignKey
ALTER TABLE "ChessGame" ADD CONSTRAINT "ChessGame_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "GameSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChessPlayer" ADD CONSTRAINT "ChessPlayer_sessionId_userId_fkey" FOREIGN KEY ("sessionId", "userId") REFERENCES "GamePlayer"("sessionId", "userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChessMove" ADD CONSTRAINT "ChessMove_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "GameSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

