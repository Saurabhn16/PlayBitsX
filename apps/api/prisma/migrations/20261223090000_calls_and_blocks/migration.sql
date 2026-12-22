-- CreateEnum
CREATE TYPE "CallKind" AS ENUM ('VOICE', 'VIDEO');

-- CreateEnum
CREATE TYPE "CallInvitePolicy" AS ENUM ('EVERYONE', 'HOST');

-- CreateEnum
CREATE TYPE "CallEndReason" AS ENUM ('ALL_LEFT', 'HOST_ENDED');

-- CreateEnum
CREATE TYPE "CallParticipantStatus" AS ENUM ('JOINING', 'JOINED', 'LEFT', 'REMOVED', 'OUT');

-- CreateEnum
CREATE TYPE "CallInvitationStatus" AS ENUM ('RINGING', 'ACCEPTED', 'DECLINED', 'MISSED', 'CANCELLED', 'CLOSED');

-- CreateTable
CREATE TABLE "UserBlock" (
    "blockerId" TEXT NOT NULL,
    "blockedId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserBlock_pkey" PRIMARY KEY ("blockerId","blockedId")
);

-- CreateTable
CREATE TABLE "CallSession" (
    "id" TEXT NOT NULL,
    "roomId" TEXT,
    "hostId" TEXT NOT NULL,
    "kind" "CallKind" NOT NULL DEFAULT 'VOICE',
    "invitePolicy" "CallInvitePolicy" NOT NULL DEFAULT 'EVERYONE',
    "locked" BOOLEAN NOT NULL DEFAULT false,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    "endReason" "CallEndReason",

    CONSTRAINT "CallSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CallParticipant" (
    "callId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "CallParticipantStatus" NOT NULL,
    "firstJoinedAt" TIMESTAMP(3),
    "connectedAt" TIMESTAMP(3),
    "lostAt" TIMESTAMP(3),
    "tokenAt" TIMESTAMP(3),
    "leftAt" TIMESTAMP(3),

    CONSTRAINT "CallParticipant_pkey" PRIMARY KEY ("callId","userId")
);

-- CreateTable
CREATE TABLE "CallInvitation" (
    "id" TEXT NOT NULL,
    "callId" TEXT NOT NULL,
    "inviterId" TEXT NOT NULL,
    "inviteeId" TEXT NOT NULL,
    "status" "CallInvitationStatus" NOT NULL DEFAULT 'RINGING',
    "ringUntil" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "respondedAt" TIMESTAMP(3),

    CONSTRAINT "CallInvitation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "UserBlock_blockedId_idx" ON "UserBlock"("blockedId");

-- CreateIndex
CREATE INDEX "CallSession_endedAt_idx" ON "CallSession"("endedAt");

-- CreateIndex
CREATE INDEX "CallParticipant_userId_status_idx" ON "CallParticipant"("userId", "status");

-- CreateIndex
CREATE INDEX "CallInvitation_callId_inviteeId_idx" ON "CallInvitation"("callId", "inviteeId");

-- CreateIndex
CREATE INDEX "CallInvitation_inviteeId_status_idx" ON "CallInvitation"("inviteeId", "status");

-- CreateIndex
CREATE INDEX "CallInvitation_status_ringUntil_idx" ON "CallInvitation"("status", "ringUntil");

-- AddForeignKey
ALTER TABLE "UserBlock" ADD CONSTRAINT "UserBlock_blockerId_fkey" FOREIGN KEY ("blockerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserBlock" ADD CONSTRAINT "UserBlock_blockedId_fkey" FOREIGN KEY ("blockedId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallSession" ADD CONSTRAINT "CallSession_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "GameRoom"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallSession" ADD CONSTRAINT "CallSession_hostId_fkey" FOREIGN KEY ("hostId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallParticipant" ADD CONSTRAINT "CallParticipant_callId_fkey" FOREIGN KEY ("callId") REFERENCES "CallSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallParticipant" ADD CONSTRAINT "CallParticipant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallInvitation" ADD CONSTRAINT "CallInvitation_callId_fkey" FOREIGN KEY ("callId") REFERENCES "CallSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallInvitation" ADD CONSTRAINT "CallInvitation_inviterId_fkey" FOREIGN KEY ("inviterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallInvitation" ADD CONSTRAINT "CallInvitation_inviteeId_fkey" FOREIGN KEY ("inviteeId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- One live call per room.
CREATE UNIQUE INDEX "CallSession_live_room_key" ON "CallSession"("roomId") WHERE "endedAt" IS NULL AND "roomId" IS NOT NULL;
