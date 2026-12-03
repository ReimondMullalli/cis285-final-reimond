import { GroupClosureErrorCode, isGroupClosureError } from '@/lib/group-closure'
import { TRPCError } from '@trpc/server'

const trpcCodes: Record<GroupClosureErrorCode, TRPCError['code']> = {
  GROUP_NOT_FOUND: 'NOT_FOUND',
  GROUP_CLOSED: 'FORBIDDEN',
  ALREADY_CLOSED: 'CONFLICT',
  NOT_CLOSED: 'CONFLICT',
}

/**
 * Runs `fn`, turning a `GroupClosureError` from `src/lib` into the matching
 * `TRPCError`, so the client gets a proper error code and a readable message
 * instead of an INTERNAL_SERVER_ERROR. Other errors are rethrown unchanged.
 */
export async function withGroupClosureErrors<T>(
  fn: () => Promise<T>,
): Promise<T> {
  try {
    return await fn()
  } catch (error) {
    if (isGroupClosureError(error)) {
      throw new TRPCError({
        code: trpcCodes[error.code],
        message: error.message,
        cause: error,
      })
    }
    throw error
  }
}
