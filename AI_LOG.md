# AI log – CIS 285 Final Project (F1 Close group)

**Student:** Reimond Mullalli (`reimond`)
**AI tool:** Claude (Anthropic, Claude Opus 5.5) in claude.ai, as an agentic coding assistant with a shell, a Node.js/PostgreSQL workspace, git and a headless browser.
**How it was used:** the same way as in Labs 6–9, where I used Spec Kit and Claude Code for requirements and architecture. I gave the assignment page and the course context, and the AI read the code, produced the diagrams, the plan, the implementation, the tests and the docs, ran the checks, and reported back. I chose the feature, reviewed the output, and ran the final checks in a fresh Codespace and the demo myself.

The prompts below are the key ones, shortened where they were long.

---

## 1. Understanding the existing system (Step 2 Part A)

**Prompt:**
> Read `prisma/schema.prisma` and write a PlantUML class diagram of all models, enums and relationships, with field types and multiplicities, to `design/final/data-model.puml`.

**AI produced:** `design/final/data-model.puml` with all 8 models, the 3 enums and 9 relationships with multiplicities. It also pointed out details that are easy to miss: `ExpenseDocument.expenseId` is optional and not cascaded, `RecurringExpenseLink.currentFrameExpenseId` is unique (so 0..1), and `Activity.participantId`/`expenseId` and `RecurringExpenseLink.groupId` are plain columns without foreign keys. These became notes in the diagram.

**Prompt:**
> Read `src/app`, `src/components`, `src/trpc` and `src/lib` and write a PlantUML component diagram of the existing architecture: browser, Next.js pages and components, the tRPC layer, `src/lib`, Prisma and PostgreSQL, with arrows showing which layer calls which. Save it as `design/final/architecture.puml`.

**AI produced:** `design/final/architecture.puml`. It also found the paths that bypass tRPC (the CSV/JSON export route handlers call Prisma directly, and the server actions call OpenAI) and added them to the diagram.

**Prompt:**
> Trace one "add an expense" request from the React form, through the tRPC procedure and validation, to the database, naming the actual files. Then explain each diagram in one paragraph.

**AI produced:** Section 1 of `docs/final/feature-plan.md`: a 9-step trace from `expenses/create/page.tsx` → `create-expense-form.tsx` → `expense-form.tsx` (zodResolver) → `src/trpc/client.tsx` → `api/trpc/[trpc]/route.ts` → `_app.ts` → `groups/expenses/create.procedure.ts` (zod) → `lib/api.ts#createExpense` → `lib/prisma.ts` → PostgreSQL.

**My check:** I compared the diagrams against `schema.prisma` and the router files. Rendering is checked with the PlantUML extension in the Codespace (the extension is preinstalled by `.devcontainer`).

## 2. Choosing the feature and writing the plan (Step 2 Part B)

**Prompt:**
> Which of F1–F4 fits Spliit's code best and is easiest to test and demo well? Then write `docs/final/feature-plan.md` with the required outline: files to change, 3–5 FRs with Given/When/Then, one NFR, out of scope, and a design (DB, API, UI, sequence diagram in `design/final/sequence.puml`).

**AI produced:** It recommended **F1 Close group**. Spliit already has a very similar pattern (group deletion with `deleteAt`, `scheduleGroupDeletion` and `restoreGroup` with a conditional `updateMany`, and a `DeleteGroupNotice` banner), so the feature can follow existing code closely. Also, "the server rejects changes" is easy to test with unit tests and easy to show in the video. It then wrote the plan with FR-01 to FR-05, NFR-01, the design and `sequence.puml`.

### Plan review

**Prompt (separate review pass, before any code):**
> Review this feature plan as a strict TA, against the actual code in `src/lib/api.ts` and the tRPC routers. List anything missing, wrong or untestable.

**Review findings, and what I changed:**
1. `createExpense` and `updateExpense` call `logActivity()` before writing the expense, so a rejected request would still leave an "Expense created" entry if the check came later. **Applied:** the check runs first, FR-02 says the Activity table stays unchanged, and a unit test checks it.
2. `getGroupExpenses()` creates the next copies of recurring expenses whenever it runs, which would add expenses to a closed group. **Applied:** recurring generation skips closed groups.
3. Use one conditional `updateMany` for close/reopen, like `scheduleGroupDeletion`, so a double click can't succeed twice. **Applied** (FR-05).
4. The race between a save that already passed the check and a concurrent close was left unstated. **Applied:** listed under Out of scope.
5. Does closing block group deletion? **Decision:** no. That is a settings action, which is out of scope, and it can be undone.

## 3. Implementation (Step 3)

**Prompt (the Step 3 prompt from the assignment, adapted):**
> You are working on my copy of Spliit (Next.js, TypeScript, tRPC, Prisma, PostgreSQL), on the branch `feature/reimond-final`. Read `docs/final/feature-plan.md`, then inspect the files it lists. Implement the feature exactly as planned. Follow existing patterns: tRPC procedures in `src/trpc/routers`, zod validation, shadcn/ui components, UI text in `messages/en-US.json`. Update `prisma/schema.prisma` and add a new migration, and never edit old migrations. Validate input on the server. Do not modify `.devcontainer/`. Write at least 3 Jest unit tests next to the code, and add an idempotent `seed:demo` script that creates group `final-demo` with 3 participants and a few expenses that show the feature. Then run `npm test` and `npm run check-types`, fix any problems you caused, and report what you changed and the test results. Do not claim a test passed unless you ran it.

**AI produced:**
- Migration `prisma/migrations/20261203120000_add_group_closing/migration.sql`, written in the same format as the earlier `add_group_deletion` migration. The Prisma migrate engine couldn't be downloaded in the AI's workspace, so it applied all migrations to a fresh PostgreSQL with `psql` and checked the schema there. In the Codespace, `npm install` runs `prisma migrate deploy` as usual.
- `src/lib/group-closure.ts` (the rule), `closeGroup` / `reopenGroup` and the guards in `src/lib/api.ts`.
- `groups.close` / `groups.reopen` procedures, and `closure-errors.ts` to map errors to `FORBIDDEN` / `CONFLICT` / `NOT_FOUND`.
- UI: `close-group-button.tsx`, `closed-group-notice.tsx`, the disabled "+" button, the rejection toast (`use-expense-error-toast.ts`), activity strings.
- `src/scripts/seedDemo.ts` + `npm run seed:demo`.
- 14 new Jest tests in `src/lib/group-closure.test.ts` and `src/trpc/routers/groups/close.procedure.test.ts`.

**Problems the AI hit and fixed:**
- In the tRPC tests, `jest.mock('@/lib/api')` failed because Jest doesn't resolve the `@/` alias inside `jest.mock`. It switched to relative paths.
- `superjson` and `nanoid` are ESM-only, and Jest can only `require` them on Node ≥ 24.9. The tests stub them (as the existing `api.test.ts` already does for `nanoid`), so they pass on any Node version.
- The first test input for `groups.expenses.create` was rejected by zod (`BAD_REQUEST`) before reaching the closed check. It rewrote the input to a valid form, so the test really checks the `FORBIDDEN` path.
- `next dev` generated `AGENTS.md` / `CLAUDE.md` files, which were deleted and not committed.
- **Caught by GitHub CI after the first merge:** `close.procedure.test.ts` imported the whole `groups` router, which loads `src/lib/env.ts`, and that file requires the database env vars. It passed locally and in the Codespace (both have a `.env`), but failed on the CI runner, which has none (`ZodError: POSTGRES_PRISMA_URL … received undefined`). Fix (PR #2): the test builds a small router from only `close`, `reopen` and `expenses`. Re-checked with `.env` removed and the variables unset: 538/538 pass.

## 4. Testing (Step 4)

**Prompt:**
> Run the full test suite, type check and prettier. Then start the app against PostgreSQL and test every FR for real: call the tRPC endpoints over HTTP (including invalid input) and click through the UI in a browser. Take screenshots. Add a Test results table to the plan.

**AI produced / ran:**
- `npm test`: 538/538 passing. `npm run check-types`: no errors. Prettier: clean.
- HTTP checks against the running app: create/delete in a closed group → 403 FORBIDDEN, close twice → 409, empty id → 400, unknown group → 404, reopen → create succeeds.
- Headless browser: screenshots in `docs/final/screenshots/` (banner, confirmation dialog, rejection toast, mobile layout).
- **Mutation check:** it temporarily removed the guard from `createExpense` and confirmed that 2 tests fail, to make sure the tests really catch the bug.
- The Test results table is in section 5 of `docs/final/feature-plan.md`.

## 5. Delivery

**Prompt:**
> Push the feature branch, open a PR into main with a short description and the test results, merge it, and add the "CIS 285 Final Project" section at the top of README.md.

**AI produced:** the PR and the README section. **Done by me:** a fresh Codespace on `main` (the app starts, `/groups/final-demo` shows the feature), the demo video, and the Canvas submission.

## Reflection

The AI was most useful for reading a large unfamiliar codebase quickly and for following its existing patterns (the group-deletion feature was a near-perfect template). The review pass caught a real bug in the first plan: the activity log was written before the check. It still needed checking. In its first tRPC test the input was invalid, so zod rejected the request before the feature code even ran. A looser assertion ("it throws") would have passed for the wrong reason. Checking the exact error code showed the problem. Running the mutation check, where the guard was removed on purpose, was the quickest way to trust the tests.
