# AI Session Log — fh-backend

> Append-only history of AI sessions. Newest entry at the top.
> Each session: read `AI/CONTEXT.md` first, append an entry here, and update
> `AI/CONTEXT.md` if durable facts changed.

## Entry format

```
## YYYY-MM-DD — <short title>
- Goal:
- Findings / decisions:
- Changes (files):
- Verification run:
- Follow-ups:
```

---

## 2026-11-28 — Make build, start and lint error-free

- **Goal:** Fix all build-related errors so `npm run build`, `npm start` and `npm run lint` pass.
- **Findings:** `tsc` was already green (the ISSUE-04 TS2345s were fixed in `649733d`); the
  AI docs claiming a red build were stale. Two real failures remained:
  1. `npm start` → `MODULE_NOT_FOUND dist/server.js`. `rootDir` is `.`, so `tsc` emits
     `dist/src/server.js`, but `main`/`start` pointed at `dist/server.js`.
  2. `npm run lint` → ESLint 10 found no `eslint.config.*`.
- **Changes (files):**
  - `package.json`: `main`/`start` → `dist/src/server.js`; lint scripts quote the glob so
    ESLint (not bash) expands it. Added devDeps `typescript-eslint`, `@eslint/js`, `globals`.
  - `eslint.config.mjs` (new): flat config, `typescript-eslint` recommended, Node globals,
    ignores `dist`/`generated`, allows `_`-prefixed unused args, keeps `no-console` off.
  - Dead imports removed: `app.ts` (`Request`, `ENV`), `middlewares/auth.ts` (`User`,
    `ApiResponse`), `cuisine.controller.ts` (`ApiError`), `profile.service.ts` (`zod/v4/locales`),
    `user.controller.ts` (`urlencoded`), `user.validation.ts` (`DEFAULT_PAGE_SIZE`),
    `utils/token.ts` (`SignOptions`).
  - Unused zod `ctx` params dropped in `cuisine.validation.ts` / `provider.validation.ts`.
  - Real bugs fixed: `order.controller.placeOrder` now guards `req.user` instead of
    `req?.user?.userId!`; `order.service` drops the useless `let … = null` assignment.
  - `middlewares/auth.ts`: targeted `eslint-disable` for the Express `namespace` augmentation.
  - `AI/CONTEXT.md` rev 8 to match.
- **Verification run:** `npx tsc --noEmit` → 0; `npm run build` → 0, emits `dist/src/server.js`;
  `npm start` → boots, `GET /api/v1/health` 200 and unknown route 404; `npm run lint` → 0;
  `npm run dev` → boots, health 200.
- **Follow-ups:** ISSUE-04's runtime defects (`ORD-ORD-…` double prefix, one-shot collision
  retry) and ISSUE-01/13 authorization gaps remain.

## 2026-11-27 — Root cause of the `order.service` TS2345 errors (no code changes)

- **Question:** why do `order.service.ts` lines 139/204/286 fail to compile?
- **Root cause:** a type migration that updated the data layer but not the formatter.
  1. Migration `20260618191717_update_order_number` added
     `ALTER TABLE "orders" ADD COLUMN "orderNumber" SERIAL NOT NULL` + unique index.
  2. Migration `20260620150922_update_order_numbers` converted it:
     `SET DATA TYPE TEXT`, `DROP DEFAULT`, `DROP SEQUENCE`. Prisma now declares
     `orderNumber String @unique` (`prisma/order.prisma:21`).
  3. The new `generateOrderNumber()` (`src/utils/orderNumber.ts`) returns a string such as
     `ORD-WRE2K45L` (verified by running it).
  4. But `formatOrderIdentifier` was left with the numeric-era signature
     `(orderNumber?: number | null)` and still does `` `ORD-${String(n).padStart(6,'0')}` ``.
     Passing Prisma's `string` into a `number` parameter is the TS2345.
- **Why only 3 of 6 call sites error:** `:178`, `:245`, `:324` pass
  `(o as any).orderNumber`, casting the type away. `:139`, `:204` pass `order.orderNumber`
  and `:286` passes `updated.orderNumber`, all strongly typed `string` → 3 errors.
- **Git archaeology:** all of this (helper, generator, column, migrations) landed together in
  commit `51bb465`, authored 2026-11-27 02:52 +0600. The working tree was committed mid-review;
  `git status` is now clean and HEAD is 16 commits (was 15). So the failure is on `main`, and
  `git stash`/`checkout` will NOT make the build green.
- **Runtime impact today:** `npm run dev` is
  `ts-node-dev --respawn --transpile-only`, which strips types without checking them, so the
  app boots and returns `orderId: "ORD-ORD-ABC123XY"` for every order (double prefix,
  demonstrated from the real generator output). Only `npm run build` (`tsc`) fails.
- **Secondary defects in the same helper:** prefixing twice; `padStart` meaningless for
  strings; the uniqueness guard is `findFirst` then `create` with one retry, so concurrent
  inserts can still hit the unique index (P2002 → 500 via ISSUE-02).
- **Verification:** `npx tsc --noEmit` → exit 2, exactly those three errors, now on a clean tree.
- **No code changed** (awaiting permission). Docs updated: `AI/CONTEXT.md` rev 7.
- **Recommended fix when allowed:** change the parameter to `string | null`, return the value
  unchanged (drop the `ORD-` prefix and `padStart`), delete the three `as any` casts, and
  generate/rely on the DB unique constraint with a retry loop instead of check-then-create.

## 2026-11-27 — Review of the ISSUE-03 fix (runtime-verified)

- **Question:** does the `mealCategoryId` fix actually work, on both paths?
- **Chain re-checked (route → controller → schema → service):**
  - Routes: meal router is mounted at `/` in `src/routes/index.ts`, so the real URLs are
    `GET /api/v1/restaurants/:providerId/meals` (public) and `GET /api/v1/admin/meals`
    (admin, `authenticate` + `requireRole('ADMIN')`). `providerRoutes` (`/restaurants`) only
    defines `GET /:id`, which cannot swallow the extra `/meals` segment — no shadowing.
    **Correction:** an earlier note guessed `/api/v1/meals/admin/all`; that is wrong.
  - Both controllers forward `req.query.mealCategoryId`; the schema validates it as `z.uuid()`.
- **Runtime proof (new, no DB):** temporary script stubbed `prisma.meal.findMany`/`count` and
  captured the generated `where`, then removed the file.
  - public: `{providerId, status:'AVAILABLE', mealCategoryId}` — same object for `findMany`
    and `count`, so totals/pagination stay consistent.
  - admin: `{status:'AVAILABLE', mealCategoryId}` with `skip/take` 10/10 for page 2.
  - Omitting the filter produces no `mealCategoryId` key at all (no accidental `undefined`).
- **Verdict:** the filter works on both paths.
- **Gap found:** `globalErrorHandler` uses `err.statusCode || 500` and `ZodError` has no
  `statusCode`, so `?mealCategoryId=garbage` (or empty) returns **500** instead of 400. Before
  the fix that input was silently ignored (200, unfiltered). Correct fix is ISSUE-02
  (map ZodError → 400); not changed here because it is a global behaviour change.
- **Still unverified:** no live Postgres request. `npx tsc --noEmit` remains red only on the
  three pre-existing `order.service.ts` TS2345s.

## 2026-11-27 — Apply `mealCategoryId` filter to the admin meals list

- **Goal:** Finish ISSUE-03 by wiring the same category filter into `GET /admin/meals`.
- **Changes:** `findAllMealsForAdmin` in `src/modules/meal/meal.service.ts` now destructures
  `mealCategoryId` and spreads `...(mealCategoryId && { mealCategoryId })` into its
  `Prisma.MealWhereInput`. No schema/controller change was needed: `MealQuerySchema.filter`
  already validates it and `getAllMealsForAdmin` already forwards `req.query.mealCategoryId`.
- **Guard against collateral edits:** `findMealsByProvider` has an identical destructuring line
  at line ~218, so the edit was anchored on the `findAllMealsForAdmin` signature. The
  provider-owned list still does not filter by category (its controller sends no such param).
- **Verification run:** `npx tsc --noEmit` → exit 2 with only the same three pre-existing
  `order.service.ts` TS2345s; no new errors. Behaviour of the earlier `MealQuerySchema` parse
  check (valid UUID kept, bad UUID rejected) still covers this path, since the schema is shared.
- **Not verified:** no DB-backed request executed — the Prisma `where` application is
  confirmed by inspection only (no test harness in this repo).
- **Docs:** `AI/CONTEXT.md` rev 5, ISSUE-03 marked fixed on both paths.

## 2026-11-27 — Fix ISSUE-03: public meals `mealCategoryId` filter

- **Goal:** Make `GET /api/v1/restaurants/:providerId/meals?mealCategoryId=<uuid>`
  actually filter by category.
- **Findings / decisions:**
  - Root cause had two halves: `MealQuerySchema.filter` had no `mealCategoryId` key, so Zod
    stripped it during `.parse`; and even if kept, `findPublicMealsByProvider` only
    destructured `name/isVegan/isBestSeller`.
  - Fixed both: added `mealCategoryId: z.uuid()` to the filter schema (so bad IDs are a 400
    rather than a silent ignore) and spread `...(mealCategoryId && { mealCategoryId })`
    into the `Prisma.MealWhereInput` alongside `providerId` + `status: AVAILABLE`.
  - Kept scope to the public path. The admin meals list (`/admin/meals`) still passes
    `mealCategoryId` in the controller while `findAllMealsForAdmin` ignores it; the schema
    now validates the value there but does not filter on it.
- **Changes (files):** `src/modules/meal/meal.validation.ts` (+1 line),
  `src/modules/meal/meal.service.ts` (+2/-1), `AI/CONTEXT.md`, `AI/SESSIONS.md`.
- **Verification run:**
  - `npx tsc --noEmit` → exit 2 with only the three pre-existing `order.service.ts` TS2345s;
    no new errors from this change (build was already red, ISSUE-04).
  - `npx tsx` one-off parse check against `MealQuerySchema`: valid UUID is now retained in
    the parsed filter (was stripped before); `not-a-uuid` is rejected with `Invalid UUID`.
  - **Not verified:** no DB-level/end-to-end query run (no test harness, needs a live
    Postgres), so the Prisma `where` clause was confirmed by inspection only.
- **Follow-ups:** optionally apply the same filter in `findAllMealsForAdmin`; ISSUE-04
  (red build) and ISSUE-23 (cross-tenant reads) still open.

## 2026-11-27 — Context reload and full app re-read (no code changes)

- **Goal:** Re-read `AI/CONTEXT.md` plus the whole application to restore session state
  and confirm nothing drifted since 2026-11-26.
- **Findings / decisions:**
  - `git status` / `git log` unchanged: same 15 commits, same modified/untracked set; no new
    source files. `generateOrderNumber` order-number work and `src/modules/profile/` still
    uncommitted.
  - Re-read `app.ts`, `server.ts`, `routes/index.ts`, `middlewares/auth.ts`, both configs,
    `lib/prisma`, all eight modules, shared schemas, utils, and all seven Prisma files.
  - Re-ran `npx tsc --noEmit`: still **red**, same three TS2345s at
    `order.service.ts:139, 204, 286`. Build is still broken.
  - Confirmed ISSUE-03 is still live: `findPublicMealsByProvider` destructures only
    `name/isVegan/isBestSeller`, so `mealCategoryId` is dropped after parsing.
  - **New finding (ISSUE-23):** `findMealById` and `findMealCategoryById` filter by `id`
    only, while the `GET /provider/meals/:id` and `GET /meal-categories/:id` controllers
    are provider-scoped → cross-tenant read of another provider's record. Writes are safe
    (they pass `providerId`).
  - **New finding (ISSUE-24):** checkout parses
    `{ ...req.body, providerId: req.body.restaurantId }`, so `restaurantId` is the real
    required key while `CreateOrderSchema` documents `providerId`; a wrong key currently
    fails as a 500.
  - Minor: `profileService.updateMyProfile` returns `updateAt` (typo) and `createProfile`
    omits the `orders`/`reviews` counts present in `getMyProfile`.
- **Changes (files):** `AI/CONTEXT.md` (rev 3, ISSUE-23/24, checkout body note, snapshot
  re-check), `AI/SESSIONS.md` (this entry). No application code touched.
- **Verification run:** `npx tsc --noEmit` → exit 2, three TS2345s in `order.service.ts`.
- **Follow-ups:** unchanged priority order — fix the order-number type errors first to get a
  green build, then authz/ownership (now including ISSUE-23), then role escalation.

## 2026-11-26 — Per-improvement rationale and impact (no code changes)

- **Goal:** Explain, for each of the 10 priorities, why it is needed and what observable
  impact the fix will have, before any implementation.
- **Findings / decisions:**
  - Re-verified the exact call sites: unprotected user/cuisine/provider routes, role
    fields in user schemas, `MealQuerySchema` stripping `mealCategoryId`, global
    `SORT_BY`, `generatePageLink` regex behavior, login/logging behavior.
  - Ran read-only `npx tsc --noEmit`: **build is red** with TS2345 at
    `order.service.ts:139, 204, 286` (`string` orderNumber passed to a `number` param).
    `npm run build` therefore fails today.
  - Confirmed `orderId` is `ORD-ORD-…` because `formatOrderIdentifier` adds a prefix to
    the already-prefixed string; also confirmed `PaginationQuerySchema` caps pageSize at
    100, so the raw-`pageSize` issue is consistency-only.
  - Added ISSUE-21 (global sort whitelist) and ISSUE-22 (broken page links); corrected
    ISSUE-04/05 wording; added §15 why/impact table and execution order.
  - No source, schema, migration, or config files were modified.
- **Changes (files):** `AI/CONTEXT.md`, `AI/SESSIONS.md`.
- **Verification run:** `npx tsc --noEmit` (read-only, exits 2 with the three TS2345s).
- **Follow-ups:** fix the three order-number type errors first to restore a green build;
  then authz/role escalation; then error mapping; introduce tests before refactors.

## 2026-11-26 — Senior architecture review (no code changes)

- **Goal:** Produce a full architectural assessment (patterns, structure, lifecycle, schema,
  auth, errors/validation, testing, security/debt, improvements) with a prioritized top 10.
- **Findings / decisions:**
  - Reviewed all source, schema, migrations, config, seeds, and repo tooling. Confirmed there
    are **no tests, no CI, and no ESLint config**; `tsc` is the only automated gate.
  - Layered modular monolith confirmed. Critical risk identified: unauthenticated
    `POST/PATCH /users` accepts `role: ADMIN`, and provider onboarding has no role check
    (ISSUE-01/13) → privilege escalation / admin takeover.
  - Added ISSUE-13…ISSUE-20 (privilege escalation, sensitive logs, user enumeration, seed
    passwords, Float/Decimal money, races, route shadowing, tooling gaps).
  - Adopted a prioritized 10-item improvement plan, authz first.
  - No source, schema, migration, or config files were modified.
- **Changes (files):** `AI/CONTEXT.md` (issues 13–20, section 14 review, snapshot note),
  `AI/SESSIONS.md` (this entry).
- **Verification run:** none needed (documentation only); confirmed no test/CI/lint configs.
- **Follow-ups:** start with authz enforcement + role-assignment fix; then error mapping;
  then order-number fix; then tests/CI.

## 2026-11-26 — Initial codebase analysis (no code changes)

- **Goal:** Learn the codebase end-to-end before any implementation. User explicitly
  asked for analysis only, then for an `AI/` context folder.
- **Findings / decisions:**
  - Full read of `src/` (all 8 feature modules, middlewares, utils, seeds), the split
    Prisma schema files, all 15 migrations, config files, and `package.json`.
  - Captured stack, data model, pipeline, API surface, business rules, conventions, and
    12 known issues (ISSUE-01…ISSUE-12) in `AI/CONTEXT.md`.
  - Noted uncommitted work in progress: customer profile module, random order numbers,
    order/review model changes, new migrations, regenerated Prisma client.
  - No application code, schema, migration, or config was modified. No builds/tests run.
- **Changes (files):** created `AI/CONTEXT.md`, `AI/SESSIONS.md`.
- **Verification run:** none needed (documentation only). Files confirmed on disk.
- **Follow-ups:**
  - Await user's choice of first task (likely auth/ownership hardening or validation
    error mapping).
  - When code work starts, begin every session by reading `AI/CONTEXT.md`.
