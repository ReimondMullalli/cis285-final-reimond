/**
 * Tests the F1 tRPC procedures end to end through a server-side caller:
 * zod input validation and the mapping of GroupClosureError to TRPC codes.
 * src/lib/api is mocked, so no database is needed.
 */
import { GroupClosureError } from '@/lib/group-closure'
import { TRPCError } from '@trpc/server'
import { createTRPCRouter } from '../../init'
import { closeGroupProcedure } from './close.procedure'
import { groupExpensesRouter } from './expenses'
import { reopenGroupProcedure } from './reopen.procedure'

// Relative path: jest.mock is not rewritten through the `@/` alias.
jest.mock('../../../lib/api', () => ({
  closeGroup: jest.fn(),
  reopenGroup: jest.fn(),
  createExpense: jest.fn(),
  updateExpense: jest.fn(),
  deleteExpense: jest.fn(),
}))

// superjson is ESM-only, which Jest can only load on Node >= 24.9. A server-side
// caller never serializes anything, so a pass-through stub is enough and keeps
// this test runnable on any Node version.
jest.mock('superjson', () => ({
  __esModule: true,
  default: {
    serialize: (v: unknown) => ({ json: v }),
    deserialize: (v: { json: unknown }) => v.json,
    registerCustom: () => {},
  },
}))

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = jest.mocked(require('../../../lib/api'))

// Only the procedures under test, not the whole `groups` router: the latter
// also loads src/lib/env.ts (via featureFlags), which requires the database
// env vars, and those don't exist in CI.
const router = createTRPCRouter({
  close: closeGroupProcedure,
  reopen: reopenGroupProcedure,
  expenses: groupExpensesRouter,
})
const caller = router.createCaller({})

async function errorCodeOf(promise: Promise<unknown>) {
  try {
    await promise
  } catch (error) {
    if (error instanceof TRPCError) return error.code
    throw error
  }
  return 'OK'
}

beforeEach(() => jest.clearAllMocks())

describe('groups.close / groups.reopen', () => {
  it('closes and reopens a valid group', async () => {
    await expect(caller.close({ groupId: 'group-1' })).resolves.toEqual({})
    await expect(
      caller.reopen({ groupId: 'group-1', participantId: 'p1' }),
    ).resolves.toEqual({})
    expect(api.closeGroup).toHaveBeenCalledWith('group-1', undefined)
    expect(api.reopenGroup).toHaveBeenCalledWith('group-1', 'p1')
  })

  it('rejects invalid input with BAD_REQUEST before touching the data layer (FR-05)', async () => {
    expect(await errorCodeOf(caller.close({ groupId: '' }))).toBe('BAD_REQUEST')
    expect(await errorCodeOf(caller.close({ groupId: '   ' }))).toBe(
      'BAD_REQUEST',
    )
    expect(await errorCodeOf(caller.reopen({ groupId: 'x'.repeat(65) }))).toBe(
      'BAD_REQUEST',
    )
    expect(await errorCodeOf(caller.close({ groupId: 42 } as never))).toBe(
      'BAD_REQUEST',
    )
    expect(api.closeGroup).not.toHaveBeenCalled()
    expect(api.reopenGroup).not.toHaveBeenCalled()
  })

  it('maps closure errors to CONFLICT and NOT_FOUND (FR-05)', async () => {
    api.closeGroup.mockRejectedValueOnce(
      new GroupClosureError('ALREADY_CLOSED'),
    )
    expect(await errorCodeOf(caller.close({ groupId: 'group-1' }))).toBe(
      'CONFLICT',
    )

    api.reopenGroup.mockRejectedValueOnce(new GroupClosureError('NOT_CLOSED'))
    expect(await errorCodeOf(caller.reopen({ groupId: 'group-1' }))).toBe(
      'CONFLICT',
    )

    api.closeGroup.mockRejectedValueOnce(
      new GroupClosureError('GROUP_NOT_FOUND'),
    )
    expect(await errorCodeOf(caller.close({ groupId: 'missing' }))).toBe(
      'NOT_FOUND',
    )
  })
})

describe('groups.expenses.* in a closed group (FR-02)', () => {
  // A valid form, so that zod passes and the closed check is what fails.
  const expenseFormValues = {
    expenseDate: new Date('2026-11-30'),
    title: 'Dinner',
    amount: '10',
    paidBy: 'p1',
    splitMode: 'EVENLY',
    saveDefaultSplittingOptions: false,
    isReimbursement: false,
    paidFor: [{ participant: 'p1', shares: '1' }],
  }

  it('answers FORBIDDEN with a readable message for create, update and delete', async () => {
    const closed = () => Promise.reject(new GroupClosureError('GROUP_CLOSED'))
    api.createExpense.mockImplementation(closed)
    api.updateExpense.mockImplementation(closed)
    api.deleteExpense.mockImplementation(closed)

    await expect(
      caller.expenses.create({
        groupId: 'group-1',
        expenseFormValues: expenseFormValues as never,
      }),
    ).rejects.toMatchObject({
      code: 'FORBIDDEN',
      message: expect.stringContaining('This group is closed'),
    })
    expect(
      await errorCodeOf(
        caller.expenses.update({
          groupId: 'group-1',
          expenseId: 'expense-1',
          expenseFormValues: expenseFormValues as never,
        }),
      ),
    ).toBe('FORBIDDEN')
    expect(
      await errorCodeOf(
        caller.expenses.delete({ groupId: 'group-1', expenseId: 'expense-1' }),
      ),
    ).toBe('FORBIDDEN')
  })

  it('leaves other errors unchanged (NFR-01)', async () => {
    api.deleteExpense.mockRejectedValueOnce(new Error('boom'))
    await expect(
      caller.expenses.delete({ groupId: 'group-1', expenseId: 'expense-1' }),
    ).rejects.toMatchObject({ code: 'INTERNAL_SERVER_ERROR' })
  })
})
