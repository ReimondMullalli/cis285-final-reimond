/**
 * F1 – Close group (CIS 285 final project).
 *
 * A group is closed while `Group.closedAt` is set. While it is closed, its
 * expenses can't be created, edited or deleted. The rule lives here, as pure
 * functions, so that it can be unit-tested and reused by `src/lib/api.ts`; the
 * tRPC layer maps `GroupClosureError` to HTTP-level errors
 * (see `src/trpc/routers/groups/closure-errors.ts`).
 */

export type GroupClosureErrorCode =
  /** The group does not exist. */
  | 'GROUP_NOT_FOUND'
  /** The group is closed, so the expense change is not allowed. */
  | 'GROUP_CLOSED'
  /** Closing a group that is already closed. */
  | 'ALREADY_CLOSED'
  /** Reopening a group that is not closed. */
  | 'NOT_CLOSED'

const messages: Record<GroupClosureErrorCode, string> = {
  GROUP_NOT_FOUND: 'Group not found.',
  GROUP_CLOSED:
    'This group is closed. Reopen it to add, edit or delete expenses.',
  ALREADY_CLOSED: 'This group is already closed.',
  NOT_CLOSED: 'This group is not closed.',
}

export class GroupClosureError extends Error {
  readonly code: GroupClosureErrorCode

  constructor(code: GroupClosureErrorCode) {
    super(messages[code])
    this.name = 'GroupClosureError'
    this.code = code
  }
}

export function isGroupClosureError(
  error: unknown,
): error is GroupClosureError {
  return error instanceof GroupClosureError
}

type MaybeClosable = { closedAt: Date | null } | null | undefined

/** Whether the group is currently closed. A missing group is not closed. */
export function isGroupClosed(group: MaybeClosable): boolean {
  return group?.closedAt != null
}

/**
 * Throws `GroupClosureError('GROUP_CLOSED')` if the group is closed. Call it
 * before writing anything (including the activity log) for an expense change.
 */
export function assertGroupOpen(group: MaybeClosable): void {
  if (isGroupClosed(group)) throw new GroupClosureError('GROUP_CLOSED')
}
