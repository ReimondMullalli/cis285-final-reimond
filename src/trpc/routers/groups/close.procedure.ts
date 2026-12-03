import { closeGroup } from '@/lib/api'
import { baseProcedure } from '@/trpc/init'
import { z } from 'zod'
import { withGroupClosureErrors } from './closure-errors'

export const groupClosureInputSchema = z.object({
  groupId: z.string().trim().min(1).max(64),
  participantId: z.string().min(1).max(64).optional(),
})

export const closeGroupProcedure = baseProcedure
  .input(groupClosureInputSchema)
  .mutation(async ({ input: { groupId, participantId } }) => {
    await withGroupClosureErrors(() => closeGroup(groupId, participantId))
    return {}
  })
