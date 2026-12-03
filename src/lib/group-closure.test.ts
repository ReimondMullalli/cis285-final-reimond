import {
  closeGroup,
  createExpense,
  deleteExpense,
  reopenGroup,
  updateExpense,
} from './api'
import {
  assertGroupOpen,
  GroupClosureError,
  isGroupClosed,
} from './group-closure'
import { prisma } from './prisma'
import { ExpenseFormValues } from './schemas'

jest.mock('./prisma', () => ({
  prisma: {
    activity: { create: jest.fn() },
    expense: {
      create: jest.fn(),
      delete: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    group: { findUnique: jest.fn(), updateMany: jest.fn() },
  },
}))

// nanoid is ESM-only; ids don't matter here (same as api.test.ts).
jest.mock('./random', () => ({ randomId: () => 'random-id' }))

const mockedPrisma = jest.mocked(prisma, { shallow: false })

const openGroup = {
  id: 'group-1',
  name: 'Trip',
  closedAt: null,
  participants: [{ id: 'p1', name: 'Alice', groupId: 'group-1' }],
}
const closedGroup = { ...openGroup, closedAt: new Date('2026-12-01') }

const expenseFormValues = {
  title: 'Dinner',
  expenseDate: new Date('2026-11-30'),
  amount: 1000,
  category: 0,
  paidBy: 'p1',
  paidFor: [{ participant: 'p1', shares: 1 }],
  splitMode: 'EVENLY',
  saveDefaultSplittingOptions: false,
  isReimbursement: false,
  documents: [],
  notes: '',
  recurrenceRule: 'NONE',
} as unknown as ExpenseFormValues

beforeEach(() => jest.clearAllMocks())

describe('isGroupClosed / assertGroupOpen (FR-02, FR-03)', () => {
  it('treats a group with closedAt set as closed, and others as open', () => {
    expect(isGroupClosed({ closedAt: new Date() })).toBe(true)
    expect(isGroupClosed({ closedAt: null })).toBe(false)
    expect(isGroupClosed(undefined)).toBe(false)
  })

  it('throws a GROUP_CLOSED GroupClosureError only for a closed group', () => {
    expect(() => assertGroupOpen({ closedAt: null })).not.toThrow()
    expect(() => assertGroupOpen({ closedAt: new Date() })).toThrow(
      expect.objectContaining({
        name: 'GroupClosureError',
        code: 'GROUP_CLOSED',
      }),
    )
  })
})

describe('closeGroup / reopenGroup (FR-01, FR-04, FR-05)', () => {
  it('closes an open group with one conditional update and logs CLOSE_GROUP', async () => {
    mockedPrisma.group.updateMany.mockResolvedValue({ count: 1 })

    await closeGroup('group-1', 'p1')

    expect(mockedPrisma.group.updateMany).toHaveBeenCalledWith({
      where: { id: 'group-1', closedAt: null },
      data: { closedAt: expect.any(Date) },
    })
    expect(mockedPrisma.activity.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        groupId: 'group-1',
        activityType: 'CLOSE_GROUP',
        participantId: 'p1',
      }),
    })
  })

  it('reopens a closed group and logs REOPEN_GROUP', async () => {
    mockedPrisma.group.updateMany.mockResolvedValue({ count: 1 })

    await reopenGroup('group-1')

    expect(mockedPrisma.group.updateMany).toHaveBeenCalledWith({
      where: { id: 'group-1', closedAt: { not: null } },
      data: { closedAt: null },
    })
    expect(mockedPrisma.activity.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ activityType: 'REOPEN_GROUP' }),
    })
  })

  it('rejects closing an already closed group, without logging anything', async () => {
    mockedPrisma.group.updateMany.mockResolvedValue({ count: 0 })
    mockedPrisma.group.findUnique.mockResolvedValue(closedGroup as never)

    await expect(closeGroup('group-1')).rejects.toMatchObject({
      code: 'ALREADY_CLOSED',
    })
    expect(mockedPrisma.activity.create).not.toHaveBeenCalled()
  })

  it('rejects reopening an open group, and closing an unknown group', async () => {
    mockedPrisma.group.updateMany.mockResolvedValue({ count: 0 })
    mockedPrisma.group.findUnique.mockResolvedValueOnce(openGroup as never)
    await expect(reopenGroup('group-1')).rejects.toMatchObject({
      code: 'NOT_CLOSED',
    })

    mockedPrisma.group.findUnique.mockResolvedValueOnce(null)
    await expect(closeGroup('missing')).rejects.toMatchObject({
      code: 'GROUP_NOT_FOUND',
    })
  })
})

describe('expense writes in a closed group (FR-02)', () => {
  beforeEach(() => {
    mockedPrisma.group.findUnique.mockResolvedValue(closedGroup as never)
  })

  it('createExpense is rejected and writes nothing, not even the activity log', async () => {
    await expect(
      createExpense(expenseFormValues, 'group-1', 'p1'),
    ).rejects.toBeInstanceOf(GroupClosureError)

    expect(mockedPrisma.activity.create).not.toHaveBeenCalled()
    expect(mockedPrisma.expense.create).not.toHaveBeenCalled()
  })

  it('updateExpense and deleteExpense are rejected and write nothing', async () => {
    await expect(
      updateExpense('group-1', 'expense-1', expenseFormValues, 'p1'),
    ).rejects.toMatchObject({ code: 'GROUP_CLOSED' })
    await expect(
      deleteExpense('group-1', 'expense-1', 'p1'),
    ).rejects.toMatchObject({ code: 'GROUP_CLOSED' })

    expect(mockedPrisma.activity.create).not.toHaveBeenCalled()
    expect(mockedPrisma.expense.update).not.toHaveBeenCalled()
    expect(mockedPrisma.expense.delete).not.toHaveBeenCalled()
  })

  it('createExpense still works once the group is open (NFR-01)', async () => {
    mockedPrisma.group.findUnique.mockResolvedValue(openGroup as never)
    mockedPrisma.expense.create.mockResolvedValue({ id: 'new' } as never)

    await expect(
      createExpense(expenseFormValues, 'group-1', 'p1', 'new'),
    ).resolves.toEqual({ id: 'new' })
    expect(mockedPrisma.activity.create).toHaveBeenCalledTimes(1)
    expect(mockedPrisma.expense.create).toHaveBeenCalledTimes(1)
  })
})
