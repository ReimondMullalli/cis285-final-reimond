/**
 * CIS 285 Final Project – demo data for F1 "Close group".
 *
 * Creates the group /groups/final-demo with 3 participants and a few expenses,
 * closed, so the "Closed" banner and the "Reopen group" button show right
 * away. Idempotent: everything has a fixed id and is upserted, so running it
 * again does not duplicate anything (and does not undo changes made in the UI
 * since, such as reopening the group).
 *
 * Run with: npm run seed:demo
 */
import 'dotenv/config'
import { ActivityType, SplitMode } from '@/generated/prisma/client'
import { prisma } from '@/lib/prisma'

const GROUP_ID = 'final-demo'

const participants = [
  { id: 'final-demo-alice', name: 'Alice' },
  { id: 'final-demo-bob', name: 'Bob' },
  { id: 'final-demo-chris', name: 'Chris' },
]

const everyone = participants.map((p) => p.id)

// Amounts are in cents. Category ids come from the seeded Category table
// (0 = General, see prisma/migrations/20240108194443_add_categories).
const expenses = [
  {
    id: 'final-demo-expense-cabin',
    title: 'Cabin rental',
    amount: 36000,
    paidById: 'final-demo-alice',
    expenseDate: new Date('2026-11-20'),
    paidFor: everyone,
  },
  {
    id: 'final-demo-expense-groceries',
    title: 'Groceries',
    amount: 8450,
    paidById: 'final-demo-bob',
    expenseDate: new Date('2026-11-21'),
    paidFor: everyone,
  },
  {
    id: 'final-demo-expense-gas',
    title: 'Gas for the drive',
    amount: 4500,
    paidById: 'final-demo-chris',
    expenseDate: new Date('2026-11-22'),
    paidFor: everyone,
  },
  {
    id: 'final-demo-expense-dinner',
    title: 'Dinner (Alice & Bob)',
    amount: 6200,
    paidById: 'final-demo-bob',
    expenseDate: new Date('2026-11-22'),
    paidFor: ['final-demo-alice', 'final-demo-bob'],
  },
]

async function main() {
  const existing = await prisma.group.findUnique({ where: { id: GROUP_ID } })

  await prisma.group.upsert({
    where: { id: GROUP_ID },
    // Leave an existing demo group as it is (it may have been reopened).
    update: {},
    create: {
      id: GROUP_ID,
      name: 'CIS 285 Demo – Weekend Trip',
      information:
        'Demo group for the CIS 285 final project (F1 Close group). ' +
        'The trip is over, so the group starts closed: click "Reopen group" ' +
        'to edit expenses again, then "Close group" to lock it.',
      currency: '$',
      currencyCode: 'USD',
      closedAt: new Date('2026-11-23T18:00:00Z'),
    },
  })

  for (const participant of participants) {
    await prisma.participant.upsert({
      where: { id: participant.id },
      update: {},
      create: { ...participant, groupId: GROUP_ID },
    })
  }

  for (const { paidFor, ...expense } of expenses) {
    await prisma.expense.upsert({
      where: { id: expense.id },
      update: {},
      create: {
        ...expense,
        groupId: GROUP_ID,
        categoryId: 0,
        splitMode: SplitMode.EVENLY,
        paidFor: {
          createMany: {
            data: paidFor.map((participantId) => ({ participantId })),
          },
        },
      },
    })
  }

  await prisma.activity.upsert({
    where: { id: 'final-demo-activity-close' },
    update: {},
    create: {
      id: 'final-demo-activity-close',
      groupId: GROUP_ID,
      activityType: ActivityType.CLOSE_GROUP,
      participantId: 'final-demo-alice',
      time: new Date('2026-11-23T18:00:00Z'),
    },
  })

  console.log(
    existing
      ? `Demo group "${GROUP_ID}" already exists – left unchanged.`
      : `Demo group "${GROUP_ID}" created (closed). Open /groups/${GROUP_ID}`,
  )
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
