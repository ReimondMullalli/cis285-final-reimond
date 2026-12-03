# Feature plan: F1 – Close group

**Author:** Reimond Mullalli (`reimond`) · **Course:** CIS 285 Final Project · **Branch:** `feature/reimond-final`

Spliit has no way to freeze a group. When a trip or a shared month is over, anyone with the link can still add, edit or delete expenses, which changes balances that were already settled. This feature adds a **Close group / Reopen group** button. While a group is closed, the **server** rejects every new, edited or deleted expense, and every group page shows a **"Closed"** banner.

---

## 1. Existing system (Part A)

### Architecture – [`design/final/architecture.puml`](../../design/final/architecture.puml)

Spliit is a single Next.js 16 application (App Router) that serves both the UI and the API, backed by PostgreSQL. In the **browser**, the pages under `src/app/groups/[groupId]/` are mostly React client components built from the shadcn/ui primitives in `src/components/ui/`. Forms use react-hook-form with the same zod schemas the server uses (`src/lib/schemas.ts`), and all data is read and written through the typed **tRPC client** (`src/trpc/client.tsx`), which caches results with TanStack Query and sends batched, superjson-encoded requests to `/api/trpc`. On the **server**, the route handler `src/app/api/trpc/[trpc]/route.ts` passes each request to `appRouter` (`src/trpc/routers/_app.ts`). That router is split into `groups` (with the sub-routers `expenses`, `balances`, `stats` and `activities`) and `categories`, and each procedure lives in its own `*.procedure.ts` file built from `baseProcedure` (`src/trpc/init.ts`). Procedures validate their input with zod and stay thin: the real work is in **`src/lib/`**, mainly `api.ts` (data access and activity logging) plus pure helpers such as `balances.ts`, `totals.ts`, `shares.ts` and `recurrence.ts`. `api.ts` talks to the database through the single `PrismaClient` in `src/lib/prisma.ts`, which uses the `pg` driver adapter and the client generated into `src/generated/prisma` from `prisma/schema.prisma`. A few things bypass tRPC: the CSV/JSON export route handlers query Prisma directly, and two server actions call OpenAI. The layers only call downward (UI → tRPC → lib → Prisma → PostgreSQL), and the schema is changed only through SQL migrations in `prisma/migrations/`, applied by `prisma migrate deploy` during `npm install`.

### Data model – [`design/final/data-model.puml`](../../design/final/data-model.puml)

A **Group** is the root aggregate. It owns its **Participants**, **Expenses** and **Activities** (1 to many, all with `onDelete: Cascade`), and carries the currency settings plus `deleteAt` for the soft-delete grace period. Groups have no accounts or owners: anyone with the group id can edit it. An **Expense** belongs to one group, is paid by exactly one participant (`paidById`), optionally has one **Category** (a seeded lookup table, default id 0 "General"), and is split through the join table **ExpensePaidFor**, whose composite key `(expenseId, participantId)` stores each person's `shares`. How `shares` is read depends on the **SplitMode** enum (EVENLY, BY_SHARES, BY_PERCENTAGE, BY_AMOUNT). Amounts are stored as integers in minor units (cents). An expense can have 0..* **ExpenseDocument** receipts (the relation is optional and not cascaded) and at most one **RecurringExpenseLink** (`currentFrameExpenseId` is unique). That link, together with the **RecurrenceRule** enum (NONE, DAILY, WEEKLY, MONTHLY, YEARLY), tells `api.ts` when to create the next copy of a repeating expense. **Activity** is an append-only audit log typed by the **ActivityType** enum. Its `participantId` and `expenseId` are plain columns with no foreign key, so log entries survive deleted expenses. `RecurringExpenseLink.groupId` is also a plain indexed column.

### Request trace – "add an expense"

1. **Page:** `src/app/groups/[groupId]/expenses/create/page.tsx` (server component) loads the runtime feature flags and renders `CreateExpenseForm`.
2. **Container:** `src/app/groups/[groupId]/expenses/create-expense-form.tsx` loads the group (`trpc.groups.get`) and categories (`trpc.categories.list`), mints the new `expenseId` with `randomId()`, and renders `ExpenseForm`.
3. **Form + client validation:** `src/app/groups/[groupId]/expenses/expense-form.tsx` uses react-hook-form with `zodResolver(expenseFormSchema)` from `src/lib/schemas.ts`. On submit, `submit()` converts amounts and shares to minor units and calls `onSubmit`.
4. **tRPC call:** `create-expense-form.tsx` calls `trpc.groups.expenses.create.useMutation().mutateAsync({ groupId, expenseFormValues, participantId, expenseId })`. The client in `src/trpc/client.tsx` sends it as a batched HTTP POST to `/api/trpc/groups.expenses.create`.
5. **Routing:** `src/app/api/trpc/[trpc]/route.ts` → `fetchRequestHandler` → `appRouter` (`src/trpc/routers/_app.ts`) → `groupsRouter` (`groups/index.ts`) → `groupExpensesRouter` (`groups/expenses/index.ts`) → `createGroupExpenseProcedure`.
6. **Server validation:** `src/trpc/routers/groups/expenses/create.procedure.ts` validates the input with zod again (`expenseFormSchema`, a non-empty `groupId`, and an `expenseId` matching the 21-character nanoid pattern). Invalid input fails here with `BAD_REQUEST`.
7. **Business logic:** `createExpense()` in `src/lib/api.ts` loads the group with its participants, checks that the payer and every `paidFor` participant belong to the group, writes a `CREATE_EXPENSE` row with `logActivity()`, builds the recurring-link payload, and calls `prisma.expense.create()` with nested `paidFor.createMany` and `documents.createMany`.
8. **Database:** `src/lib/prisma.ts` (PrismaClient + `PrismaPg`) sends SQL `INSERT`s into the `Activity`, `Expense`, `ExpensePaidFor` (and possibly `ExpenseDocument` and `RecurringExpenseLink`) tables in PostgreSQL.
9. **Back in the UI:** the mutation resolves with `{ expenseId }`. `create-expense-form.tsx` invalidates `groups.expenses` and `groups.stats` and goes back to `/groups/<id>`.

---

## 2. Existing code I will change

| File | What it does today | Change |
|---|---|---|
| `prisma/schema.prisma` | Defines all models and enums. | Add `Group.closedAt DateTime?`. Add `CLOSE_GROUP` and `REOPEN_GROUP` to `ActivityType`. |
| `prisma/migrations/` | Ordered SQL migrations, applied on `npm install`. | **New** folder `20261203120000_add_group_closing/`. Old migrations are not touched. |
| `src/lib/api.ts` | Data access: `createExpense`, `updateExpense`, `deleteExpense`, `getGroup`, `logActivity`, recurring-expense generation. | Add `closeGroup` / `reopenGroup`. Call `assertGroupOpen` in the three expense writes. Skip closed groups when generating recurring expenses. |
| `src/lib/group-closure.ts` | **New.** | Pure helpers `isGroupClosed`, `assertGroupOpen` and the `GroupClosureError` class. |
| `src/trpc/routers/groups/index.ts` | Registers the group procedures. | Register `close` and `reopen`. |
| `src/trpc/routers/groups/close.procedure.ts`, `reopen.procedure.ts`, `closure-errors.ts` | **New.** | The two mutations, with zod input, and the mapping from `GroupClosureError` to `TRPCError`. |
| `src/trpc/routers/groups/expenses/{create,update,delete}.procedure.ts` | Thin wrappers around the `api.ts` expense writes. | Turn a closed-group error into a `FORBIDDEN` TRPCError. |
| `src/app/groups/[groupId]/layout.client.tsx` | Group layout: header, delete notice, page. | Render the new `ClosedGroupNotice` banner. |
| `src/app/groups/[groupId]/group-header.tsx` | Group name, tabs, Share button. | Add the `CloseGroupButton` next to Share. |
| `src/app/groups/[groupId]/closed-group-notice.tsx`, `close-group-button.tsx` | **New.** | The "Closed" banner and the Close / Reopen button with its confirmation dialog. |
| `src/app/groups/[groupId]/expenses/page.client.tsx` | Expense list page with the "+" (create) and receipt buttons. | Disable creating while the group is closed. |
| `src/app/groups/[groupId]/expenses/create-expense-form.tsx`, `edit-expense-form.tsx` | Wire `ExpenseForm` to the create/update/delete mutations. | Show a toast when the server rejects a save or delete, instead of failing silently. |
| `src/app/groups/[groupId]/activity/activity-item.tsx` | Turns an `ActivityType` into a sentence. | Add text for `CLOSE_GROUP` and `REOPEN_GROUP`. |
| `messages/en-US.json` | UI strings (other locales fall back to en-US). | New `ClosedGroup` section and two `Activity` strings. |
| `package.json`, `src/scripts/seedDemo.ts` (**new**) | npm scripts. | Add `seed:demo`, an idempotent seed for group `final-demo`. |

---

## 3. Requirements

**FR-01 – Close a group.** Any visitor of an open group can close it with a "Close group" button, after confirming in a dialog. The server stores the closing time and logs a `CLOSE_GROUP` activity.
- *Given* an open group, *when* the user clicks "Close group" and confirms, *then* `groups.close` sets `Group.closedAt`, an activity "Group closed by …" appears, and the button changes to "Reopen group".

**FR-02 – Server rejects expense changes while closed.** While `closedAt` is set, `groups.expenses.create`, `update` and `delete` are rejected on the server with `FORBIDDEN`, and nothing is written, including new copies of recurring expenses.
- *Given* a closed group, *when* any client calls create, update or delete for one of its expenses (through the UI, a stale tab or a direct API call), *then* the response is a `FORBIDDEN` error "This group is closed…", the `Expense`, `ExpensePaidFor` and `Activity` tables are unchanged, and the UI shows a "The group is closed" toast.

**FR-03 – "Closed" banner.** Every page of a closed group shows a "Closed" banner with the closing date. In the expense list, the "+" button is disabled.
- *Given* a closed group, *when* the user opens any `/groups/<id>/…` page, *then* a banner titled "Closed" is shown, and the create-expense button is disabled with the tooltip "This group is closed".

**FR-04 – Reopen a group.** A closed group can be reopened with "Reopen group". This clears `closedAt`, logs `REOPEN_GROUP`, and makes expenses editable again.
- *Given* a closed group, *when* the user clicks "Reopen group", *then* `closedAt` is `null`, the banner disappears, and creating an expense succeeds again.

**FR-05 – Input validation and state conflicts.** `groups.close` and `groups.reopen` validate their input with zod, and reject impossible state changes.
- *Given* an empty or over-long `groupId`, *then* the server answers `BAD_REQUEST`. *Given* an unknown group, *then* `NOT_FOUND`. *Given* closing an already-closed group (or reopening an open one), *then* `CONFLICT` and no new activity row. The update is a single conditional `updateMany`, so two concurrent clicks cannot both succeed.

**NFR-01 – No regressions.** All existing behavior of open groups is unchanged: the existing Jest suite and `npm run check-types` still pass, existing groups start out open (`closedAt` defaults to `NULL`, so no data migration is needed), and old migrations are not modified.

**Out of scope:** permissions or an "owner" who alone may close (Spliit has no user accounts), blocking edits to group settings or participants while closed, automatic closing after settlement, translations into languages other than English (other locales fall back to en-US), and preventing the rare race where an expense save that already passed the closed check finishes just after another tab closes the group.

---

## 4. Design

### Database
- `Group.closedAt DateTime?`: `NULL` means open, and a timestamp means closed since then. A nullable timestamp says *when* the group was closed for the banner, and it needs no default or backfill.
- `ActivityType` += `CLOSE_GROUP`, `REOPEN_GROUP`.
- Migration **`20261203120000_add_group_closing`**:
  ```sql
  ALTER TYPE "ActivityType" ADD VALUE 'CLOSE_GROUP';
  ALTER TYPE "ActivityType" ADD VALUE 'REOPEN_GROUP';
  ALTER TABLE "Group" ADD COLUMN "closedAt" TIMESTAMP(3);
  ```

### API (tRPC)
| Procedure | Input (zod) | Behavior / errors |
|---|---|---|
| `groups.close` (mutation, new) | `{ groupId: string 1..64, participantId?: string }` | `closeGroup()` → `updateMany({ where: { id, closedAt: null }, data: { closedAt: now } })`. If nothing was updated: `NOT_FOUND` (no group) or `CONFLICT` (already closed). Logs `CLOSE_GROUP`. |
| `groups.reopen` (mutation, new) | same | Mirror image of `close`, with `where closedAt: { not: null }`. Logs `REOPEN_GROUP`. |
| `groups.expenses.create` / `update` / `delete` (changed) | unchanged | `api.ts` calls `assertGroupOpen(group)` before writing anything, and the procedure turns `GroupClosureError` into `TRPCError FORBIDDEN`. |
| `groups.get` (unchanged) | – | Already returns the whole `Group` row, so the UI gets `closedAt` for free. |

The closed check lives in `src/lib/api.ts`, not only in the UI, so it protects every caller of these functions. The rule itself (`isGroupClosed` / `assertGroupOpen`) is a pure function in `src/lib/group-closure.ts`, so it is easy to unit-test.

### UI
Screenshots of the implemented UI: [closed banner](screenshots/closed-banner.png), [close confirmation](screenshots/close-confirm.png), [rejected save](screenshots/rejected-toast.png).

- **Group header** (`group-header.tsx`): a new `CloseGroupButton` next to Share. It shows a lock icon and "Close group" when open, which opens a confirmation dialog, and an unlocked icon and "Reopen group" when closed. After success it invalidates `groups.*`, and it shows an error toast if the server rejects the change.
- **Banner** (`closed-group-notice.tsx`, rendered in `layout.client.tsx` under the header like the existing delete notice): an amber alert with a lock icon, titled **"Closed"**: *"This group was closed on Dec 3, 2026. Expenses can't be added, edited or deleted until it is reopened."*
- **Expenses tab:** the "+" button is disabled with the tooltip "This group is closed".
- **Expense forms:** if the server rejects the save or delete, a destructive toast says "The group is closed – reopen it to add, edit or delete expenses."

```
┌──────────────────────────────────────────────────────────┐
│ CIS 285 Demo – Weekend Trip                              │
│ [Expenses][Balances][Information][Stats][Activity]…      │
│                             [🔓 Reopen group] [Share]    │
├──────────────────────────────────────────────────────────┤
│ 🔒 Closed                                                │
│ This group was closed on Dec 3, 2026. Expenses can't be  │
│ added, edited or deleted until it is reopened.           │
├──────────────────────────────────────────────────────────┤
│ Expenses                                   [⇩] [+ (off)] │
│  …                                                       │
└──────────────────────────────────────────────────────────┘
```

### Sequence diagram – [`design/final/sequence.puml`](../../design/final/sequence.puml)
It shows closing a group (UI → `groups.close` → zod → `closeGroup` → conditional `updateMany` → activity log → cache invalidation → banner), followed by a rejected `groups.expenses.create` (zod → `createExpense` → `assertGroupOpen` throws → `FORBIDDEN` → toast).

### Demo data
`npm run seed:demo` (in `src/scripts/seedDemo.ts`) upserts group `final-demo` with three participants (Alice, Bob, Chris) and three expenses, and creates it closed so the banner is visible right away. It uses fixed ids and `upsert`, so running it again changes nothing.

### Test plan
Jest unit tests next to the code: `src/lib/group-closure.test.ts` (pure rule plus `closeGroup` / `reopenGroup` / expense writes against a mocked Prisma) and `src/trpc/routers/groups/close.procedure.test.ts` (the tRPC procedures through `createCaller`: zod `BAD_REQUEST`, `CONFLICT`, `NOT_FOUND`, `FORBIDDEN`). Manual checks in the Codespace for the UI parts (FR-01, FR-03, FR-04).

### AI review
Before any code was written, the draft plan went through a separate review prompt ("review this plan against the code as a strict TA; list gaps"). The prompt and the full answer are in `AI_LOG.md` under "Plan review". These findings were applied:
1. `createExpense` and `updateExpense` call `logActivity()` *before* writing the expense, so the closed check must come before the activity log, or a rejected request would still leave an "Expense created" entry. FR-02 now says the `Activity` table must stay unchanged, and a unit test checks this.
2. `getGroupExpenses()` creates the next copies of recurring expenses whenever the list is read, which would quietly add expenses to a closed group. FR-02 now covers recurring expenses too.
3. Close and reopen should be a single conditional `updateMany`, as the existing `scheduleGroupDeletion` already does, so that a double click cannot log two activities (FR-05).
4. The rare race between a save that already passed the check and a concurrent close is now listed under *Out of scope* instead of being left unstated.
5. Scheduling a closed group for deletion is still allowed: that is a group-settings action, which is out of scope, and it is reversible.

---

## 5. Test results

Commands run on the feature branch:

| Check | Result |
|---|---|
| `npm test` (whole suite, run once per Jest timezone project) | **PASS**: 46 suites, 538 tests (510 existing + 28 new: 14 tests × 2 timezones) |
| `npm run check-types` | **PASS**: no errors |
| `npx prettier -c src e2e perf playwright.config.ts` | **PASS** |
| `npm run seed:demo`, run twice | **PASS**: the second run reports "already exists – left unchanged", and still 4 expenses / 11 `ExpensePaidFor` rows |

| Req. | How it was tested | Test(s) | Result |
|---|---|---|---|
| FR-01 Close | Unit | `group-closure.test.ts` › "closes an open group with one conditional update and logs CLOSE_GROUP" | PASS |
| | Manual (running app + PostgreSQL) | Clicked "Close group" → confirmation dialog → banner appears, button becomes "Reopen group", Activity shows "Group closed by …" | PASS |
| FR-02 Server rejects expense changes | Unit | `group-closure.test.ts` › "createExpense is rejected and writes nothing, not even the activity log"; "updateExpense and deleteExpense are rejected and write nothing" | PASS |
| | Unit (tRPC caller) | `close.procedure.test.ts` › "answers FORBIDDEN with a readable message for create, update and delete" | PASS |
| | Manual (HTTP) | `POST /api/trpc/groups.expenses.create` and `.delete` on the closed `final-demo` → `403 FORBIDDEN` "This group is closed…". Expense count unchanged. Saving from an edit form → "The group is closed" toast | PASS |
| FR-03 Banner | Manual | Every `/groups/final-demo/*` tab shows the amber "Closed" banner with the date, and "+" is disabled with the tooltip "This group is closed" (desktop and 390 px mobile) | PASS |
| FR-04 Reopen | Unit | `group-closure.test.ts` › "reopens a closed group and logs REOPEN_GROUP" | PASS |
| | Manual | "Reopen group" → banner disappears. Creating an expense over HTTP then succeeds | PASS |
| FR-05 Validation & conflicts | Unit (tRPC caller) | `close.procedure.test.ts` › "rejects invalid input with BAD_REQUEST…" (empty, blank, 65-character and non-string `groupId`), "maps closure errors to CONFLICT and NOT_FOUND" | PASS |
| | Unit | `group-closure.test.ts` › "rejects closing an already closed group, without logging anything"; "rejects reopening an open group, and closing an unknown group" | PASS |
| | Manual (HTTP) | `groups.close {groupId:""}` → 400, unknown group → 404, close twice → 409 | PASS |
| NFR-01 No regressions | Unit | Whole existing suite still passes. "createExpense still works once the group is open"; "leaves other errors unchanged" | PASS |

Mutation check: with the `assertGroupOpen` call temporarily removed from `createExpense`, 2 of the new tests fail as expected, and they pass again once it is restored.

**Files to commit:** `prisma/schema.prisma`, `prisma/migrations/20261203120000_add_group_closing/migration.sql`, `src/lib/group-closure.ts`, `src/lib/group-closure.test.ts`, `src/lib/api.ts`, `src/trpc/routers/groups/{index,close.procedure,reopen.procedure,closure-errors,close.procedure.test}.ts`, `src/trpc/routers/groups/expenses/{create,update,delete}.procedure.ts`, `src/app/groups/[groupId]/{layout.client,group-header,close-group-button,closed-group-notice}.tsx`, `src/app/groups/[groupId]/expenses/{page.client,create-expense-form,edit-expense-form}.tsx`, `src/app/groups/[groupId]/expenses/use-expense-error-toast.ts`, `src/app/groups/[groupId]/activity/activity-item.tsx`, `messages/en-US.json`, `package.json`, `src/scripts/seedDemo.ts`, plus the docs and diagrams.
