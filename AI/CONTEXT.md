# AI Context — fh-backend (food ordering backend)

> Living document. Read this first in every session. Update it whenever architecture,
> schema, routes, conventions, or known issues change, then bump **Last updated**.
> Do not write secrets, tokens, passwords, or `.env` values here.
> Per-session work goes in `AI/SESSIONS.md`; this file holds durable knowledge only.

- **Last updated:** 2026-11-27 (rev 7 — ISSUE-04 root cause traced to the SERIAL→TEXT column change in 51bb465)
- **Maintained by:** AI agent + user
- **Project root:** repository root (`fh-backend`)

---

## 1. What this project is

Backend for a food ordering platform (restaurants/providers, meals, meal categories,
cuisines, orders, reviews, customer & provider profiles). API-only; consumed by a
separate frontend (CORS is currently hard-coded to `http://localhost:3000`).

Node + TypeScript + Express 5 + Prisma 7 + PostgreSQL.

## 2. Stack and important dependencies

| Concern | Choice |
|---|---|
| Runtime | Node.js, TypeScript strict, CommonJS |
| HTTP | Express 5 |
| ORM | Prisma 7, `prisma-client` generator → `generated/prisma` |
| DB driver | `@prisma/adapter-pg` + `pg` (driver adapter, not the default engine) |
| Validation | Zod v4 |
| Auth | `jsonwebtoken` (HS256 access token), `bcrypt` |
| Misc | `cors`, `morgan`, `cookie-parser`, `dotenv` |
| Tooling | `ts-node-dev` (dev), `tsc` (build), `tsx` (seeds), Prettier (no ESLint config present) |

No test framework and no test files exist.

## 3. Commands

```bash
npm run dev        # ts-node-dev --respawn --transpile-only src/server.ts
npm run build      # tsc → dist/
npm start          # node dist/server.js
npm run seed:admin # also: seed:users, seed:cuisine, seed:meal-categories, seed:meals
npm run seed:all   # admin → users → cuisine → meal categories → meals
```

Note: `lint` / `lint:fix` reference ESLint but no config is committed.
`seed:provider-data` points at `src/seed/seedProviderData.ts`, which is fully commented out.

## 4. Environment (`src/config/env.ts`, validated with Zod)

Required/allowed keys: `NODE_ENV`, `PORT`, `DATABASE_URL`, `ACCESS_TOKEN_SECRET`,
`TOKEN_EXPIRES_IN`, `CORS_ORIGIN`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME`.
Invalid env exits the process with code 1.

- `.env` is gitignored. Never read or copy its values into docs.
- `PORT` env default is `4000`; `src/server.ts` fallback is `6000` (inconsistent).
- `CORS_ORIGIN` is parsed but **unused** — `src/app.ts` hard-codes localhost:3000.
- Prisma datasource URL comes from `prisma.config.ts` (`process.env.DATABASE_URL`),
  not from `schema.prisma`.

## 5. Directory map

```
src/
  server.ts, app.ts              bootstrap, express pipeline, /api/v1/health
  routes/index.ts                mounts feature routers
  config/env.ts                  zod-validated env, exports ENV
  config/index.ts                dotenv + { port, database_url }
  lib/prisma.ts                  PrismaClient + PrismaPg adapter
  constants.ts                   DEFAULT_PAGE_SIZE=10, MAX_PAGE_SIZE=100
  middlewares/auth.ts            authenticate, requireRole, attachProviderId
  modules/<feature>/             *.route.ts, *.controller.ts, *.service.ts, *.validation.ts, *.constant.ts
  shared/schemas/                id.schema, pagination.schema, sort.schema
  utils/                         ApiError, ApiResponse, asyncHandler, globalErrorHandler,
                                 hashing, token, slug, orderNumber, generatePageLink
  seed/                          seedAdmin, seedUsers, seedCuisine, seedMealCategory,
                                 seedMeal, seedMealsForCategories, seedProviderData (disabled)
prisma/                          schema.prisma (generator/datasource only) + split model files
                                 + 15 migrations
generated/prisma/                generated Prisma client (tracked in git)
dist/                            compiled output (ignored)
```

Feature modules: `auth`, `user`, `profile`, `provider`, `cuisine`, `meal`
(meals **and** meal categories), `order`, `review`.

## 6. Data model (Prisma, multi-file schema)

Enums: `Role` (CUSTOMER/PROVIDER/ADMIN), `UserStatus` (ACTIVE/INACTIVE/SUSPENDED),
`CategoryStatus` (ACTIVE/INACTIVE), `MealStatus` (AVAILABLE/UNAVAILABLE),
`DiscountType` (PERCENTAGE/FIXED), `OrderStatus` (PLACED/PREPARING/READY/DELIVERED/CANCELLED),
`PaymentMethod` (COD), `PaymentStatus` (UNPAID/PAID).

| Model | Table | Key points |
|---|---|---|
| User | `users` | uuid, unique email, bcrypt password, role, status; optional 1:1 ProviderProfile / CustomerProfile |
| ProviderProfile | `provider_profiles` | restaurant data, unique slug, unique `ownerId`→User (cascade), hours, isOpen, isFeatured, delivery fee/time, min order; M:N Cuisine; 1:N meals/categories/orders/reviews |
| CustomerProfile | `customer_profiles` | avatar/phone/address, unique `userId`; **name/email live on User** (migration dropped `name`) |
| Cuisine | `cuisines` | unique name + slug, status, M:N providers |
| MealCategory | `meal_categories` | belongs to provider, unique `(name, providerId)`, unique slug |
| Meal | `meals` | Decimal(10,2) price, optional discount + discountType, isVegan, isBestSeller, preparationTime, status, provider, optional category (onDelete SetNull) |
| Order | `orders` | unique **String** `orderNumber`, Decimal totals, status, COD/UNPAID defaults, embedded customerName/deliveryAddress/phone/note, user + provider + optional customerProfile |
| OrderItem | `order_items` | quantity + Decimal price **snapshot**, order (cascade), meal (cascade) |
| Review | `reviews` | rating 1–5, comment, **unique `orderId`** (one review per order), user + provider + optional customerProfile |

Migrations are in `prisma/migrations/` (chronological). Latest two: orderNumber `SERIAL`
→ `TEXT`; earlier: CustomerProfile added, `name` dropped from customer_profiles,
order `customerName`/`note` added.

## 7. HTTP pipeline

`src/app.ts`: cors → json (16kb) → urlencoded → cookieParser → morgan →
`GET /api/v1/health` → router → 404 → `globalErrorHandler`.

- Success: `new ApiResponse(code, message, data)` → `{ code, message, data, success }`.
- Error: `new ApiError(statusCode, message, data?, errors?)`; handler emits
  `{ code, success: false, message }`.
- `asyncHandler` only forwards thrown errors to `next` (no formatting).
- **Raw ZodErrors are not special-cased** → they surface as HTTP 500 (see ISSUE-02).

Auth middleware (`src/middlewares/auth.ts`):
- `authenticate` reads **`Authorization: Bearer <jwt>` only**. Login also sets an
  `access_token` httpOnly cookie, but **nothing reads the cookie**.
- Verifies HS256 with `ACCESS_TOKEN_SECRET`, loads user, requires `status === 'ACTIVE'`,
  sets `req.user = { userId, role }`.
- `requireRole(...roles)` gates by role.
- `attachProviderId` looks up ProviderProfile by `ownerId` and sets `req.providerId`.

## 8. API surface (all under `/api/v1`)

| Area | Endpoint | Protection |
|---|---|---|
| Auth | POST `/auth/login`, `/auth/register`, `/auth/provider-signup` | public |
| Users | `GET/POST /users`, `GET/PATCH/DELETE /users/:id` | **none** (ISSUE-01) |
| Cuisines | `GET/POST /cuisines`, `GET /cuisines/:id`, `PATCH /:id`, `PATCH /:id/status`, `DELETE /:id` | **none** |
| Providers (`/restaurants`) | GET `/` list, `/featured`, `/:id` | public |
| | GET `/admin`, `/admin/:id` | **none** |
| | POST `/provider`, GET `/provider` | authenticate (+ attachProviderId on GET) |
| | PATCH `/provider/:id` | **none** |
| Profile (`/profile`) | POST/GET/PATCH `/`, PATCH `/password` | authenticate + any role |
| Meals (mounted at `/`) | GET `/restaurants/:providerId/meals` | public |
| | `/meal-categories` CRUD | auth + PROVIDER + attachProviderId |
| | `/provider/meals` CRUD | auth + PROVIDER + attachProviderId (**single-item GET has no ownership filter — ISSUE-23**) |
| | GET `/admin/meal-categories`, `/admin/meal-categories/:id`, `/admin/meals`, `/admin/meals/:id` | auth + ADMIN |
| Orders (mounted at `/`) | POST `/checkout` | auth + CUSTOMER/PROVIDER/ADMIN |
| | GET `/orders`, GET `/orders/:id` | auth; `/orders/:id` CUSTOMER only |
| | GET `/provider/orders`, PATCH `/:id/status` | auth + PROVIDER + attachProviderId |
| | GET `/admin/all` | auth + ADMIN |
| | GET `/:id` | auth + CUSTOMER/ADMIN |
| Reviews (`/reviews`) | POST `/`, GET `/my` | auth + CUSTOMER |

Router mount order in `src/routes/index.ts`: auth, users, cuisines, restaurants,
profile, `/` (meals), `/` (orders), reviews. Be careful adding single-segment routes
at `/` — `orderRoutes` defines `GET /:id`, which can shadow new single-segment paths.

## 9. Business rules worth remembering

- **Checkout request body:** the controller parses `{ ...req.body, providerId: req.body.restaurantId }`,
  so the client **must send `restaurantId`**, not `providerId`. Sending `providerId` is
  overwritten with `undefined` and fails the UUID check (currently a 500, see ISSUE-02/24).
- **Checkout** (`order.service`): provider must exist and `isOpen`; every meal must
  exist, belong to that provider, and be AVAILABLE; price is computed **server-side**
  applying PERCENTAGE/FIXED discounts; line price snapshot stored in `OrderItem`;
  subtotal + `deliveryFee` = `totalAmount`; enforces `minimumOrderAmount`;
  `orderNumber` = `ORD-` + random base36 (collision retried once only).
- **Order status**: enforced graph in `order.constant.ts`
  (PLACED→PREPARING|CANCELLED, PREPARING→READY|CANCELLED, READY→DELIVERED, terminal after).
  Providers may only transition their own orders.
- **Reviews**: only the order owner, only when `status === DELIVERED`, one per order
  (DB unique on `orderId`).
- **Public provider filters**: name, isOpen, multi-cuisine AND, vegan, min rating
  (via `review.groupBy` avg pre-query), maxDeliveryTime, price tier (budget ≤300,
  mid 301–700, premium >700 on `minimumOrderAmount`), std pagination/sort.
- **Pagination**: repeated `filter/pagination/sort` pattern; `pageSize` clamped 1–100
  in most services; response meta `{ totalItems, totalPages, currentPage, next, prev }`
  plus `links.{self,next,prev}` via `generatePageLink`.
- **Slugs**: auto-generated from name via `generateSlug` when absent; services usually
  pre-check uniqueness and throw `ApiError(409, ...)`.
- **Roles are self-service at signup**: `/auth/provider-signup` creates a PROVIDER user;
  a provider profile must then be created via `POST /restaurants/provider`.
- **Admin seeding**: `npm run seed:admin` uses `ADMIN_*` env vars, idempotent by email.

## 10. Conventions

- Layer flow: route (thin) → controller (parse with zod, call service, wrap response)
  → service (Prisma queries, business rules, `ApiError`) → validation (zod schemas,
  inferred types, `as const` enum mirrors).
- Domain enums are duplicated: `as const` objects in `*.validation.ts` **and** Prisma enums.
- Types are hand-written from zod, so services occasionally use `as unknown as X`.
- No repository layer; services use the shared `prisma` singleton.
- Every new module should follow the existing folder/file naming and pagination shape.
- Controllers parse `req.query` manually into `{ filter, pagination, sort }`.

## 11. Known issues / tech debt (reference by ID in sessions)

- **ISSUE-01 — Missing authorization.** `/users/*` (all), all cuisine writes,
  `/restaurants/admin*`, and `PATCH /restaurants/provider/:id` have no auth, role, or
  ownership checks. `providerService.update` does not verify ownership.
- **ISSUE-02 — Zod errors become 500s.** No mapping in `asyncHandler`/global handler;
  validation failures should be 400/422.
- **ISSUE-03 — `mealCategoryId` filter ignored.** ✅ **Fixed 2026-11-27.** `MealQuerySchema
  .filter` now accepts an optional `z.uuid()` `mealCategoryId`, and it is applied in **both**
  `findPublicMealsByProvider` and `findAllMealsForAdmin`. The provider's own list
  (`findMealsByProvider`) has no `mealCategoryId` param and its controller does not send one.
  Routes: public `GET /api/v1/restaurants/:providerId/meals`, admin `GET /api/v1/admin/meals`
  (meal router is mounted at `/`). Verified 2026-11-27 by stubbing Prisma: the field lands in
  both `findMany` and `count` `where`, and is absent when omitted. **Caveat:** a malformed or
  empty `?mealCategoryId=` is now rejected by Zod and therefore returns **500**, not 400
  (`globalErrorHandler` has no ZodError mapping — ISSUE-02).
- **ISSUE-04 — orderId/orderNumber mismatch + red build.** Root cause (confirmed
  2026-11-27): the column's type changed while the formatter's signature did not.
  `orderNumber` was added as `SERIAL` (Int) in migration `20260618191717_update_order_number`,
  then converted to `TEXT` in `20260620150922_update_order_numbers`; the Prisma field is now
  `orderNumber String @unique` and `generateOrderNumber()` returns `ORD-XXXXXXXX`. But
  `formatOrderIdentifier(orderNumber?: number | null)` still declares `number`, so the three
  uncast call sites (`order.service.ts:139, 204, 286`) fail TS2345 under `tsc`. The other
  three (`:178, :245, :324`) are silenced with `(o as any).orderNumber`, which is why only
  three errors surface. All of this arrived in commit `51bb465` (2026-11-27 02:52 +0600), so
  **the break is committed, not local**. `npm run dev` uses `ts-node-dev --transpile-only`,
  so dev runs fine and silently produces the double prefix `orderId: "ORD-ORD-XXXXXXXX"`
  (verified at runtime: generator emits `ORD-WRE2K45L`, helper re-prefixes); only
  `npm run build` (`tsc`) fails. Secondary: `padStart(6, '0')` is meaningless for strings, and
  the uniqueness guard is check-then-create with a single retry (still P2002-racy).
- **ISSUE-05 — Pagination inconsistency.** `userService.getAllUsers` uses raw `pageSize`
  for `take`/`totalPages` instead of `sanitizedPageSize`. `PaginationQuerySchema` already
  caps `pageSize` at 100, so there is no practical overflow today; it is a drift risk.
- **ISSUE-21 — Global sort whitelist.** `SORT_BY` (`shared/schemas/sort.schema.ts`)
  allows `name`/`email` for every module; e.g. `GET /orders?sortBy=email` or
  `GET /restaurants?sortBy=name` passes Zod and then fails in Prisma → 500.
- **ISSUE-22 — Broken pagination links.** `generatePageLink` regex-replaces `page=\d+`;
  when the original URL has no `page` param, `next`/`prev` return the unchanged URL.
- **ISSUE-06 — Profile email collisions.** Profile create/update write `user.email`
  without a uniqueness pre-check → Prisma P2002 surfaces as 500. `createProfile` also
  requires name/email even though they belong to User.
- **ISSUE-07 — Meal category slug drift.** Create appends `-${providerId.slice(0,5)}`;
  update regenerates the bare slug → unique-constraint risk.
- **ISSUE-08 — Config drift.** `CORS_ORIGIN` unused; PORT default 4000 vs 6000;
  dotenv loaded twice (`env.ts` and `config/index.ts`).
- **ISSUE-09 — Housekeeping.** Unused imports (`zod/v4/locales` in profile.service,
  `urlencoded` in user.controller), many `console.log`s, commented-out
  `seedProviderData.ts` still wired in `package.json`.
- **ISSUE-10 — Generated client tracked.** `generated/prisma` is committed; after any
  schema change it must be regenerated (`npx prisma generate`) or it drifts.
- **ISSUE-11 — Cookie unused.** Login sets an httpOnly cookie, but auth only accepts Bearer.
- **ISSUE-12 — No tests.** Any change is currently verified only by `tsc`/manual calls.
- **ISSUE-13 — Privilege escalation via onboarding.** `/auth/provider-signup` freely creates
  PROVIDER users, `POST /restaurants/provider` only requires `authenticate` (no role check),
  and `PATCH /users/:id` / `POST /users` accept `role: ADMIN` while unprotected → anyone can
  create an ADMIN account or become a provider.
- **ISSUE-14 — Sensitive logging.** `authenticate` logs the raw access token;
  `authService.registerUser` logs the existing user (includes password hash); many
  `console.log`s dump user/order payloads.
- **ISSUE-15 — User enumeration.** Login returns 404 “User not found” vs 401 “Invalid
  credentials”, revealing which emails are registered.
- **ISSUE-16 — Seed credentials.** `seedUsers.ts` gives every seeded user the password
  `password123` and prints it; `seed:admin` relies on env credentials.
- **ISSUE-17 — Money type inconsistency.** `Meal.price/discount`, `Order.totalAmount`,
  `OrderItem.price` are `Decimal`, but `ProviderProfile.deliveryFee` and
  `minimumOrderAmount` are `Float`; checkout converts at runtime with
  `new Prisma.Decimal(provider.deliveryFee)`.
- **ISSUE-18 — Race conditions.** Order-number collisions are retried once, outside a
  transaction; duplicate review submissions rely on the DB unique and surface as 500
  (P2002 is unmapped).
- **ISSUE-19 — Route shadowing hazard.** `orderRoutes` defines `GET /:id` mounted at `/`,
  so later single-segment routes at `/` are shadowed (e.g. `GET /reviews` hits ID parsing).
- **ISSUE-20 — Tooling gaps.** No CI, no ESLint config, no OpenAPI/schema docs;
  `tsc` is the only automated gate.
- **ISSUE-23 — Provider-scoped reads leak across tenants.** `mealService.findMealById`
  and `findMealCategoryById` query by `id` only (no `providerId` filter), and the
  controllers `getMeal` / `getMealCategory` back the PROVIDER+attachProviderId routes
  `GET /provider/meals/:id` and `GET /meal-categories/:id`. Any authenticated provider
  can read another provider's meal/category by UUID. Update/delete paths do pass
  `providerId`, so only the single-item reads are affected.
- **ISSUE-24 — Undocumented checkout body key.** `placeOrder` overwrites
  `providerId` with `req.body.restaurantId`; `CreateOrderSchema` requires `providerId`.
  The contract is invisible in the schema and a wrong key surfaces as a 500.
- **Minor — profile response typo.** `profileService.updateMyProfile` returns
  `updateAt` (not `updatedAt`), and `createProfile` omits `orders`/`reviews` counts that
  `getMyProfile` returns, so the profile shape differs between endpoints.

## 12. Current working-tree snapshot (re-checked 2026-11-27, late session)

Branch `main`, **16 commits, working tree clean**. Commit `51bb465` ("fixed authorization
and refactor code", 2026-11-27 02:52 +0600) absorbed everything that had been uncommitted:
the profile module, the order-number work (`src/utils/orderNumber.ts`, `orderNumber`
`SERIAL`→`TEXT` migrations), the order/review changes, the regenerated Prisma client, the
meal `mealCategoryId` edits, and these AI docs. **The red build is therefore committed** —
`npm run build` fails on `main` itself.

Earlier snapshots in this file ("15 commits, dirty tree") are historical. Treat this section
as a snapshot; re-run `git log --oneline -1` and `git status` before relying on it.

## 14. Architecture review (2026-11-26, docs-only session)

**Verdict:** a clean, understandable layered-modular monolith with a coherent response
envelope and consistent feature folders. The main gaps are authorization, error taxonomy,
and verification — not structural.

**Strengths**
- Feature modules (`src/modules/*`) with route → controller → service → validation layers.
- Centralized `prisma` singleton, `ApiError`/`ApiResponse`, `asyncHandler`,
  `globalErrorHandler`, shared pagination/sort schemas.
- Server-side price computation and snapshotting in `order.service.placeOrder`.
- Explicit order-status graph (`PROVIDER_STATUS_TRANSITIONS` in `order.constant.ts`).
- Env validated at boot (`src/config/env.ts`), API versioned under `/api/v1`.

**Weaknesses**
- Critical authz holes, including unauthenticated role assignment (ISSUE-01/13).
- Validation and Prisma errors degrade to 500 (ISSUE-02).
- Repeated pagination/query code across 8 services; services up to ~600 lines
  (`meal.service.ts`, `provider.service.ts`).
- Hand-written Zod types plus `as unknown as X` casts weaken the type model.
- Domain enums duplicated between Zod consts and Prisma; no test/CI safety net.

## 15. Why each improvement matters (2026-11-26)

| # | Improvement | Why it is needed (verified) | Impact once done |
|---|---|---|---|
| 1 | Authz + ownership | `/users/*`, cuisine writes, `/restaurants/admin*`, `PATCH /restaurants/provider/:id` have no guard; `providerService.update` has no ownership check | 401/403 matrix; no anonymous admin/PII access; cross-provider writes blocked |
| 2 | Stop role escalation | `CreateUserSchema`/`UpdateUserSchema` accept `role`; provider profile creation needs only `authenticate`; `isFeatured` is client-settable | No self-assigned ADMIN; provider privileges gated; self-promotion removed |
| 3 | Error mapping | `globalErrorHandler` uses `err.statusCode || 500`; Zod/Prisma errors have none | 400/409/404 instead of 500; field-level `errors`; meaningful 5xx metrics |
| 4 | Logging + enumeration | Bearer token and password-hash logs; 404 vs 401 on login | No secrets/PII in logs; generic login error; request IDs |
| 5 | Order identity | Build fails (TS2345 ×3); `orderId` is `ORD-ORD-…`; one-shot collision retry | Green build; one canonical order number; collision-safe create |
| 6 | Auth/config hardening | Hard-coded CORS, unused `CORS_ORIGIN`, `secure:false` cookie, hard-coded 1h token, no rate limit/helmet | Deployable to real origins; brute-force throttling; secure headers; env parity |
| 7 | Query/pagination | Three copies in `order.controller`; ~~`MealQuerySchema` strips `mealCategoryId`~~ (fixed 2026-11-27, public + admin); global `SORT_BY`; broken next/prev links | Category filter works ✅; bad sort → 400; correct pagination links |
| 8 | Service boundaries/DTOs | `meal.service` ~600 lines, `provider.service` ~450; `as unknown as` casts; duplicated enums | No immediate behavior change; lower regression risk, faster features |
| 9 | Data/concurrency | `Float` fees vs `Decimal` totals (JSON number vs string); no rating CHECK; P2002 race; no idempotency | Consistent money contract; DB-valid ratings; no duplicate orders/reviews |
| 10 | Tests/CI | No test script, deps, CI, or ESLint config; only `tsc`, which is red | CI catches type/authz/pricing regressions; safe refactors; release gate |

**Suggested execution order:** 5 (unblock build) → 1 → 2 → 3 → 4 → 6 → 7 → 10 →
8 → 9, because refactors in 8/9 need the test net from 10.

**Top 10 prioritized improvements (also in the 2026-11-26 session log)**
1. Lock down all routes and add ownership checks (ISSUE-01/13).
2. Prevent role escalation: remove `role` from public user create/update, gate provider
   onboarding, require authz on `PATCH /restaurants/provider/:id`.
3. Map ZodError → 400 and Prisma P2002/P2025 → 409/404 (ISSUE-02/18).
4. Remove sensitive `console.log`s (ISSUE-14).
5. Fix orderNumber/orderId semantics and generate collision-safely (ISSUE-04/18).
6. Harden auth/config: env CORS + PORT alignment, secure cookie flags, use or drop cookie,
   rate limiting, generic login error (ISSUE-08/11/15).
7. Centralize pagination/query parsing; fix user pagination and mealCategoryId filter
   (ISSUE-03/05).
8. Split oversized services and add explicit response DTO mappers (remove casts).
9. Security hardening: helmet, seed credentials, Float→Decimal money, idempotent checkout.
10. Add Vitest/Jest + Supertest tests and CI, starting with pricing, status transitions,
    and authz matrix (ISSUE-12/20).

## 13. Open questions / decisions to confirm with the user

- Which issues to fix first, and whether existing behavior (e.g. self-service PROVIDER
  signup, current route shapes) must stay backward compatible.
- Cookie vs Bearer auth: keep both, or standardize on one.
- Whether admin/cuisine/provider routes should be locked down to ADMIN roles.
- Whether to add tests/CI as part of upcoming work.
