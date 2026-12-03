import { reopenGroup } from '@/lib/api'
import { baseProcedure } from '@/trpc/init'
import { groupClosureInputSchema } from './close.procedure'
import { withGroupClosureErrors } from './closure-errors'

export const reopenGroupProcedure = baseProcedure
  .input(groupClosureInputSchema)
  .mutation(async ({ input: { groupId, participantId } }) => {
    await withGroupClosureErrors(() => reopenGroup(groupId, participantId))
    return {}
  })
