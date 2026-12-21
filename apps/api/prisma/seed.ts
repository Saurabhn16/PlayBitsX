/**
 * Development seed: three demo users who are friends, and a Bingo lobby
 * (code BINGO1) with alice hosting and bob ready. Password: password123
 */
import '../src/config/env'; // loads .env files
import { PrismaClient } from '@prisma/client';
import argon2 from 'argon2';

const prisma = new PrismaClient();

const pairKey = (a: string, b: string) => (a < b ? `${a}:${b}` : `${b}:${a}`);

async function main() {
  const passwordHash = await argon2.hash('password123', { type: argon2.argon2id });
  const people = [
    { username: 'alice', displayName: 'Alice', avatarColor: '#ec4899' },
    { username: 'bob', displayName: 'Bob', avatarColor: '#06b6d4' },
    { username: 'carol', displayName: 'Carol', avatarColor: '#f59e0b' },
  ];
  const [alice, bob, carol] = await Promise.all(
    people.map((p) =>
      prisma.user.upsert({
        where: { email: `${p.username}@example.com` },
        update: {},
        create: { ...p, email: `${p.username}@example.com`, passwordHash },
      }),
    ),
  );

  for (const [a, b] of [
    [alice!, bob!],
    [alice!, carol!],
    [bob!, carol!],
  ] as const) {
    await prisma.friendship.upsert({
      where: { pairKey: pairKey(a.id, b.id) },
      update: {},
      create: { requesterId: a.id, addresseeId: b.id, pairKey: pairKey(a.id, b.id), status: 'ACCEPTED', respondedAt: new Date() },
    });
  }

  const room = await prisma.gameRoom.upsert({
    where: { code: 'BINGO1' },
    update: {},
    create: {
      code: 'BINGO1',
      gameId: 'bingo',
      name: 'Demo Bingo Room',
      hostId: alice!.id,
      maxPlayers: 4,
      visibility: 'PUBLIC',
      config: { winningLines: 5, turnTimeLimitSeconds: 30, setupTimeLimitSeconds: 60 },
    },
  });
  for (const [seat, user, isReady] of [
    [0, alice!, true],
    [1, bob!, true],
  ] as const) {
    await prisma.roomMember.upsert({
      where: { roomId_userId: { roomId: room.id, userId: user.id } },
      update: {},
      create: { roomId: room.id, userId: user.id, seat, isReady },
    });
  }

  console.log('Seed completed');
  console.log('Users: alice@example.com, bob@example.com, carol@example.com (password123)');
  console.log(`Room: ${room.code} (${room.id})`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
