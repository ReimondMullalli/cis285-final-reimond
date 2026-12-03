import { deleteExpense } from '@/lib/api'
import { baseProcedure } from '@/trpc/init'
import { withGroupClosureErrors } from '@/trpc/routers/groups/closure-errors'
import { z } from 'zod'

export const deleteGroupExpenseProcedure = baseProcedure
  .input(
    z.object({
      expenseId: z.string().min(1),
      groupId: z.string().min(1),
      participantId: z.string().optional(),
    }),
  )
  .mutation(async ({ input: { expenseId, groupId, participantId } }) => {
    await withGroupClosureErrors(() =>
      deleteExpense(groupId, expenseId, participantId),
    )
    return {}
  })
