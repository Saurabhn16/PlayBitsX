import { PrismaClient } from '@prisma/client';
import argon2 from 'argon2';

const prisma = new PrismaClient();

async function main() {
  // Create demo users
  const passwordHash = await argon2.hash('password123');

  const user1 = await prisma.user.upsert({
    where: { email: 'alice@example.com' },
    update: {},
    create: {
      email: 'alice@example.com',
      username: 'alice',
      passwordHash,
    },
  });

  const user2 = await prisma.user.upsert({
    where: { email: 'bob@example.com' },
    update: {},
    create: {
      email: 'bob@example.com',
      username: 'bob',
      passwordHash,
    },
  });

  // Create a demo room
  const room = await prisma.gameRoom.upsert({
    where: { code: 'BINGO1' },
    update: {},
    create: {
      code: 'BINGO1',
      name: 'Demo Bingo Room',
      hostId: user1.id,
      maxPlayers: 4,
      status: 'WAITING',
    },
  });

  // Add players to room
  await prisma.roomPlayer.upsert({
    where: { roomId_userId: { roomId: room.id, userId: user1.id } },
    update: {},
    create: {
      roomId: room.id,
      userId: user1.id,
      position: 1,
      isReady: true,
    },
  });

  await prisma.roomPlayer.upsert({
    where: { roomId_userId: { roomId: room.id, userId: user2.id } },
    update: {},
    create: {
      roomId: room.id,
      userId: user2.id,
      position: 2,
      isReady: true,
    },
  });

  console.log('Seed completed');
  console.log(`User 1: ${user1.email} (id: ${user1.id})`);
  console.log(`User 2: ${user2.email} (id: ${user2.id})`);
  console.log(`Room: ${room.code} (id: ${room.id})`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
