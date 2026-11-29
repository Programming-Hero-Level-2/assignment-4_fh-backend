# AGENTS.md

## Overview
FoodHub backend (`fh-backend`): REST API for a multi-vendor food-ordering platform — auth & roles (CUSTOMER/PROVIDER/ADMIN), restaurant/provider profiles, meals + meal categories, cuisines, order lifecycle (COD), reviews & ratings, customer/provider profiles. API-only; separate frontend consumes it.

Stack: **Node.js + TypeScript (strict, CommonJS, target ES2021)**, **Express 5**, **Prisma 7.4** ORM → **PostgreSQL**, driver adapter `@prisma/adapter-pg` + `pg`, **Zod v4** validation, `jsonwebtoken` (HS256) + `bcrypt`, `cors`/`morgan`/`cookie-parser`/`dotenv`. `http-status` is a dependency but currently unused. Package manager: **npm** (`package-lock.json`); no `engines`/`.nvmrc`. No test framework; **no tests exist**; no CI (`.github/workflows` absent). Read `AI/CONTEXT.md` first (living doc; its snapshot section can be stale — current code wins); append sessions to `AI/SESSIONS.md`. `.freebuff/` is local tooling, not app code.

## Commands
```bash
npm install                                  # install deps
npm run dev                                  # ts-node-dev --respawn --transpile-only src/server.ts
npm run build                                # tsc -> dist/ (emits dist/src/server.js)
npm start                                    # node dist/src/server.js
npm run lint                                 # eslint "src/**/*.ts"
npm run lint:fix                             # eslint ... --fix
npm run format                               # prettier --write .   (no prettier config; defaults)
npx tsc --noEmit                             # typecheck (no `typecheck` script; `build` = tsc)
npx prisma migrate dev                       # create/apply migrations (needs DATABASE_URL)
npx prisma generate                          # regenerate committed client -> generated/prisma
# seeds (tsx; need DATABASE_URL + relevant env; seed:provider-data targets a fully commented-out file)
npm run seed:admin | seed:users | seed:cuisine | seed:meal-categories | seed:meals | seed:provider-data
npm run seed:all                             # admin -> users -> cuisine -> meal-categories -> meals
```
No `test`/`typecheck` scripts; verification = `npm run lint` + `npx tsc --noEmit` + `npm run build`. On this Windows PowerShell host use `npm.cmd`/`npx.cmd` (`npm.ps1`/`npx.ps1` blocked by execution policy). Dev port default `4000` (`PORT`); `GET /api/v1/health`; API base `/api/v1`. **No `npm test`.**

## Architecture & Directory Map
Layered modular monolith. Layer flow: **route (thin) -> controller (Zod-parse `req`, call service, wrap in `ApiResponse`) -> service (Prisma + business rules + `ApiError`) -> validation (Zod schemas + inferred types)**. No repository layer; shared `prisma` singleton. `main` = `dist/src/server.js`; `tsconfig` `rootDir="."`, `outDir="./dist"`, `include src/**/*`, excludes `node_modules`,`dist`,`generated/prisma`. Build emits `dist/src/server.js` because generated client lives outside `src/`.

```
src/server.ts            bootstrap; app.listen(config.port); `PORT || 6000` log fallback
src/app.ts               Express pipeline: cors(http://localhost:3000, credentials) -> json 16kb
                         -> urlencoded -> cookieParser -> morgan -> GET /api/v1/health
                         -> /api/v1 router -> 404 ApiError -> globalErrorHandler
src/routes/index.ts      mounts /api/v1: auth, users(/users), cuisines, restaurants(/restaurants),
                         profile, / (meals), / (orders), reviews(/reviews)
src/config/env.ts        dotenv/config + Zod-validated process.env -> ENV; invalid => exit(1)
src/config/index.ts      default { port: ENV.PORT, database_url: ENV.DATABASE_URL }
src/lib/prisma.ts        PrismaClient + PrismaPg adapter; reads process.env.DATABASE_URL
src/constants.ts         DEFAULT_PAGE_SIZE=10, MAX_PAGE_SIZE=100
src/middlewares/auth.ts  authenticate (Bearer JWT only; verifies HS256 ACCESS_TOKEN_SECRET;
                         loads user; requires ACTIVE; sets req.user={userId,role});
                         requireRole(...roles); attachProviderId (sets req.providerId);
                         global Express.Request augmentation
src/modules/<feature>/   feature modules; naming <feature>.route|controller|service|validation|constant[.interface].ts
  auth      POST /auth/login,/auth/register,/auth/provider-signup (public); bcrypt; JWT {userId,role}
            login 1h; sets access_token httpOnly cookie (nothing reads it); provider-signup => PROVIDER
  user      /users CRUD; authenticate + requireRole('ADMIN')
  provider  /restaurants; public GET /,/featured,/:id; admin /admin* (ADMIN);
            POST /provider (auth+PROVIDER); GET /provider (auth+attachProviderId);
            PATCH /provider/:id  *** no auth/role/ownership check ***
  cuisine   /cuisines; public GET; writes authenticate + requireRole('ADMIN')
  meal      mounted at /; public GET /restaurants/:providerId/meals; provider /meal-categories + /provider/meals
            (auth+PROVIDER+attachProviderId); admin /admin/meal-categories*,/admin/meals* (ADMIN)
  order     mounted at /; POST /checkout (CUSTOMER/PROVIDER/ADMIN); GET /orders,/orders/:id;
            GET /provider/orders + PATCH /:id/status (PROVIDER+attachProviderId); GET /admin/all (ADMIN)
  review    /reviews; POST / + GET /my (auth+CUSTOMER)
  profile   /profile POST/GET/PATCH + PATCH /password (auth + any role)
src/shared/schemas/      id.schema(z.uuid), pagination.schema, sort.schema (SORT_BY/SORT_TYPE)
src/utils/               ApiError, ApiResponse, asyncHandler, globalErrorHandler, hashing(bcrypt),
                         token(generateToken/verifyToken/decodeToken HS256), slug(generateSlug),
                         orderNumber(generateOrderNumber ORD-<base36x8>), generatePageLink
src/seed/                seedAdmin,seedUsers,seedCuisine,seedMealCategory,seedMeal,seedMealsForCategories,
                         seedProviderData(commented out); seedMealsForCategories has no npm script
prisma/                  schema.prisma (generator prisma-client -> ../generated/prisma; datasource postgresql;
                         url in prisma.config.ts) + split users/cusine/meal/order/profile/review .prisma
                         + migrations/ (chronological SQL) ; note typo filename `cusine.prisma`
prisma.config.ts         defineConfig; schema "prisma/", migrations "prisma/migrations", DATABASE_URL; dotenv
generated/prisma/        generated Prisma client; COMMITTED to git; do not hand-edit; regenerate after schema change
dist/ node_modules/      build output / deps; gitignored
AI/                      CONTEXT.md (durable) + SESSIONS.md (append-only); read first; never write secrets
```

## Coding Conventions & Patterns
- TS strict; no `any` ban (`@typescript-eslint/no-explicit-any` off; `as unknown as X` used in services);
  no-console off (console logging throughout; nothing redacts secrets); unused args prefixed `_`.
- Naming: camelCase fns/vars, PascalCase types/classes, UPPER_SNAKE constants; files `<feature>.<layer>.ts`;
  `Role`/`UserStatus`/`OrderStatus`/`MealStatus`/`CategoryStatus`/`DiscountType`/`PaymentMethod`/`PaymentStatus`
  are `as const` objects mirroring Prisma enums (duplicated); types via `z.infer`. ESM-style named exports;
  relative imports; no path aliases; generated client `generated/prisma/client`.
- Controllers: `asyncHandler(async (req,res)=>{...})`, `X.parse(req.body)`, `X.parse(req.query...)`;
  no try/catch (asyncHandler -> next); `req.user` guarded; `ApiResponse(code,msg,data)`.
- Query shape `{ filter, pagination, sort }`; pagination `page>=1`, `pageSize 1..100` default 10;
  `pageSize` clamped `Math.min(Math.max(p,1),MAX_PAGE_SIZE)`; `PaginationMeta{totalItems,totalPages,currentPage,next,prev}`;
  `links.{self,next,prev}` via `generatePageLink` (regex `page=\d+`, null when no page; broken if `page` absent).
  `GET /users` uses raw `pageSize`. Sorting `sortBy`/`sortType` `asc|desc`; shared `SORT_BY` not per-module-whitelisted.
- Services: async, `prisma`, `Promise.all`, spread `...(cond && {...})`, throw `new ApiError(status,msg)`
  (404/403/400/409...); pre-checks + unique slug (`generateSlug`, 409); `Prisma.Decimal` money
  (Decimal(10,2)); `orderNumber=ORD-<rand>`; status graph `PROVIDER_STATUS_TRANSITIONS`.
- Errors: `ApiError(statusCode,message,data?,errors?)`; `globalErrorHandler` `{code,success:false,message}`,
  `err.statusCode||500`; `asyncHandler` no formatting; **raw ZodError not mapped -> HTTP 500**;
  401/403/404/409 from services; `next(new ApiError(404,...))` 404; env failure `process.exit(1)`.
- Success envelope `{code,message,data,success}` `success=code<400`.
- IDs `String @id @default(uuid())`, `z.uuid()`, `IDSchema`; `@@map` snake_case tables; timestamps
  `@default(now())`/`@updatedAt`; `createdAt`/`updatedAt`.
- Checkout: controller `CreateOrderSchema.parse({...req.body, providerId: req.body.restaurantId})`;
  **client must send `restaurantId`**, `providerId` in body is overwritten; server-computed pricing +
  discounts; `minimumOrderAmount`; `OrderItem.price` snapshot; COD/UNPAID; totals Decimal; customer snapshot
  fields; review only after `status===DELIVERED`, one per order (`orderId` unique).
- `orderId` output `formatOrderIdentifier` prepends `ORD-` again -> `ORD-ORD-...` (current bug); `orderNumber`
  itself already `ORD-...`; `orderNumber` uniqueness check-then-create, one retry.
- Prettier defaults; no config; ESLint flat `eslint.config.mjs` (typescript-eslint recommended + js recommended;
  Node globals; ignore dist/generated/node_modules; `_`-unused-args); lint only `src/**/*.ts`.
- Env (`src/config/env.ts`, `dotenv/config`, loaded once; `prisma.config.ts` dotenv too):
  **required** `DATABASE_URL`, `ACCESS_TOKEN_SECRET`, `CORS_ORIGIN`, `ADMIN_EMAIL`(email), `ADMIN_PASSWORD`(>=6),
  `ADMIN_NAME`; defaults `NODE_ENV=development`, `PORT=4000`, `TOKEN_EXPIRES_IN=7d`;
  `CORS_ORIGIN` comma-split->array but **not applied** (app hard-codes `http://localhost:3000`);
  `TOKEN_EXPIRES_IN` **unused** (login `expiresIn=3600`, `generateToken` default 7d); `ADMIN_*` used by seed:admin.

## Rules & Constraints
- Never edit `generated/prisma/**` by hand; run `npx prisma generate` after any `prisma/*.prisma` change;
  `generated/prisma` is **tracked in git** (not gitignored); add a migration (`npx prisma migrate dev`) and
  commit it. Don't commit `dist/`, `node_modules/`, `.env`, `*.tsbuildinfo`.
- `.env` is gitignored; a `.env` exists locally; **never read, print, copy, or commit secrets**; document only
  variable names. Don't add secrets to `AI/`. No `.env` template is tracked.
- No tests exist; don't claim tests pass. Before finishing a task run **`npm run lint`, `npx tsc --noEmit`,
  `npm run build`** (all currently green; verified); `npm run format`. Prisma schema changes additionally need
  `npx prisma generate` + `npx prisma migrate dev`. Stop at `dist/src/server.js`.
- No CI; no `.cursorrules`/`CLAUDE.md`. Follow `AI/CONTEXT.md`; if you change architecture/schema/routes/
  conventions update it and append an entry to `AI/SESSIONS.md`.
- Match existing layered module shape for new features (`<feature>.{route,controller,service,validation,constant}.ts`
  + shared pagination/sort + `ApiError`/`ApiResponse` + `asyncHandler`). Don't invent new patterns, routes, or
  response envelopes. Mind order-route mounting at `/`: `/provider/orders` & `/admin/all` registered before
  dynamic segments (per code comments); `GET /orders/:id` CUSTOMER-only is registered first and shadows the
  later CUSTOMER+ADMIN `/orders/:id`; `PATCH /:id/status` is at root, not `/orders/...`;
  `PATCH /restaurants/provider/:id` currently unprotected;
  `role`/`status` accepted by user create/update; seeds use dummy credentials (`password123`) — don't commit DBs.
- Don't run destructive commands (`git reset --hard`, force-push, migrate reset) or edit `.env`/secrets; re-run
  lint+typecheck+build after edits. `dist/` and `generated/` outputs regenerated, not hand-maintained.
