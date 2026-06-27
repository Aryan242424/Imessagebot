# 06 · M3 · Food photo → calorie estimate → logged in SQL (Prisma)

> Goal: text a food photo → the coach estimates calories/macros, **writes a row to a SQL
> database via Prisma**, and confirms "logged ✅ ~620 kcal." Then "how much today?" reads real
> totals back. Built on the exact tool pattern you already know from `react-tool`.

## The shape (same as reactions, new hand)

You already have the **eyes** (vision: images flow into `generate()`) and you know **hands**
(tools trigger side effects). M3 adds a **notebook** (SQL DB) and one new hand, `logMeal`:

```
photo → model sees food → calls logMeal({ description, kcal, protein, ... })
                                  │
                                  ▼  your tool code
                          prisma.meal.create(...)  → row saved
                                  │
                                  ▼
                  model writes: "logged ✅ chicken + rice, ~620 kcal"
```

**Why a real DB and not just memory:** conversation memory is "what was *said*." Calories are
"what was *eaten*" — structured data you'll query ("today's total", "this week's protein").
You can't trust the model to *remember* numbers; it must read/write them through a tool backed
by a table. The DB is the source of truth; the model is just the interface.

---

## Why Prisma

- **Typed client** — `prisma.meal.create({ data: {...} })` is fully typed from your schema. The
  tool's insert can't drift from the table shape.
- **Migrations** — you describe the table in a schema file; Prisma generates + applies the SQL.
  No hand-written `CREATE TABLE`.
- **One-line DB swap for M5** — change `provider = "sqlite"` to `"postgresql"` + the URL, and
  the same client code works on hosted Postgres.

---

## Step 1 — install & initialize Prisma

```bash
npm install -D prisma
npm install @prisma/client
npx prisma init --datasource-provider sqlite
```

This creates `prisma/schema.prisma` and adds `DATABASE_URL` to `.env`. We're sharing **one
file** with Mastra's memory (`memory.db`) — your `Meal` table and Mastra's memory tables live
side by side. They never collide (different table names), so a single file is fine.

```bash
# .env
DATABASE_URL="file:../memory.db"
```

> **⚠️ The relative-path gotcha — read this.** Prisma resolves `file:` URLs **relative to the
> `prisma/` folder** (where `schema.prisma` lives), but Mastra resolves `file:memory.db`
> **relative to the project root** (cwd). So to point at the *same* root `memory.db`, Prisma
> needs `file:../memory.db` (the `../` climbs out of `prisma/`). If you wrote `file:./memory.db`
> you'd silently get a *second* file at `prisma/memory.db` — two databases, very confusing.
> Confirm both point at the same physical file before migrating.

> **One-file caveat:** because Prisma and Mastra share `memory.db`, **never run
> `prisma migrate reset` or `db push --force-reset`** — those wipe the *entire* file, including
> Mastra's conversation memory. Use only targeted `prisma migrate dev --name ...` migrations.
> (Add `memory.db` + `memory.db-*` to `.gitignore` if not already.)

## YOUR TURN ① — design the `meals` table

Open `prisma/schema.prisma` and define the model. **The fields you choose = what your coach can
track.** Here's the skeleton with the decisions called out:

```prisma
// prisma/schema.prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "sqlite"
  url      = env("DATABASE_URL")
}

model Meal {
  id          Int      @id @default(autoincrement())
  user        String                       // phone number (who ate it)
  description String                       // "grilled chicken + rice"
  kcal        Int
  // TODO(you): add the macro fields you care about. Consider:
  //   protein Int / carbs Int / fat Int     -> macros
  //   confidence String?                     -> "low" | "med" | "high" (vision is fuzzy!)
  //   photoUrl String?                       -> keep the original image link
  //   loggedAt DateTime @default(now())      -> for "today" / "this week" queries
  @@index([user, /* loggedAt */])           // fast per-user, per-day lookups
}
```

**Why these decisions matter:**
- **`user` on every row** — meals are per-person. Without it, "my total" is impossible. Index
  it for fast lookups.
- **`confidence`** — vision estimates are guesses. Storing a confidence lets the coach say
  "~600 kcal (rough guess)" instead of fake precision. Decide if you want it.
- **`loggedAt` with a default** — required for any time-based query ("today", "this week"). Pick
  `DateTime @default(now())` so you never forget to set it.

Then create the table:

```bash
npx prisma migrate dev --name init_meals
```

This generates the SQL, adds the `Meal` table to the shared `memory.db`, and regenerates the typed client. Re-run
it whenever you change the schema.

---

## Step 2 — a single Prisma client (`src/db.ts`)

```ts
// src/db.ts
import { PrismaClient } from "@prisma/client";

export const prisma = new PrismaClient();
```

> **Why one shared instance:** each `new PrismaClient()` opens its own connection pool. Make one
> and import it everywhere. Spawning a client per message would leak connections fast.

---

## Step 3 — the `logMeal` tool (`src/mastra/agent.ts`)

Same `createTool` shape as `react-tool`. The **`inputSchema` is the contract** that tells the
model what to extract from the photo.

### YOUR TURN ② — implement the tool

```ts
import { prisma } from "../db.js";

const logMealTool = createTool({
  id: "log-meal",
  description: "Log a meal the user ate, with estimated calories and macros, to the database.",
  inputSchema: z.object({
    description: z.string().describe("short name of the food, e.g. 'grilled chicken + rice'"),
    kcal: z.number().describe("estimated total calories"),
    // TODO(you): mirror the fields you put in the Prisma model
    //   protein, carbs, fat, confidence ...
    // .describe(...) on each field guides the model's estimate — use it well.
  }),
  execute: async ({ description, kcal /*, ... */ }, context) => {
    // TODO(you):
    //  1. get the user's phone number from requestContext (same trick as react — see Step 4)
    //  2. prisma.meal.create({ data: { user, description, kcal, ... } })
    //  3. RETURN the saved row (id + numbers) so the model can confirm specifics.
    //     Returning a real result (not void) is what stops the re-call loop you hit before.
    throw new Error("TODO: implement logMeal insert");
  },
});
```

**Why return the saved row:** you learned this the hard way with `react-tool` — a tool that
returns `void` makes the model unsure it worked, so it re-calls. Return `{ id, kcal, ... }` so
the model confirms with real numbers ("logged ✅ #42, ~620 kcal") and moves on.

**Why `.describe()` on every field:** those descriptions are injected into the model's tool
spec. "estimated total calories" vs a bare `z.number()` measurably improves the estimate. The
schema is half prompt, half validation.

Register it on the agent alongside the react tool:
```ts
tools: { reactTool, logMealTool },
```

---

## Step 4 — pass the user id (same `requestContext` trick)

### YOUR TURN ③ — wire identity + decide confirm-vs-log

The tool needs to know **whose** meal this is. Reuse the pattern from reactions: stash `sender`
in `requestContext` per message, read it inside the tool.

```ts
// index.ts — in onMessage, alongside the react closure
requestContext.set("userId", msg.from);
```
```ts
// the logMeal tool's execute
const user = context.requestContext?.get("userId") as string | undefined;
if (!user) throw new Error("no user in context");
```

(Extend the `RequestContext` generic so it's typed:
`new RequestContext<{ reactTool: ReactFn; userId: string }>()`.)

**The decision that's yours — confirm before logging, or log then allow edits?**
- *Log immediately + allow "fix it":* fast, frictionless, but wrong rows land in your data.
- *Confirm first ("log this? ~620 kcal"):* accurate, but a tap slower every meal.

Encode your choice in the **prompt**, e.g.:
```
When the user sends a food photo: estimate calories/macros, then call log-meal to save it,
then confirm what you logged with the numbers. If you are very unsure, ask before logging.
```

> Bump `maxSteps` a little — a photo turn may be react (1) → logMeal (2) → text (3). `maxSteps: 5`
> gives room.

---

## Verify

1. Text a food photo. Terminal: you see the `log-meal` tool fire, then a text confirmation.
2. Check the DB directly:
   ```bash
   npx prisma studio        # opens a GUI to browse the meals table
   ```
   A new `Meal` row with your `user`, description, kcal. **That's the win.**
3. Ask "how many calories today?" — the coach should (via a read tool you'll add, or by you
   extending logMeal into a `getMeals` tool) sum today's rows. Numbers should match the table,
   not be made up.
4. Send a second photo → second row. Totals add up.

> **Next read-side tool:** to answer "today's total", add a `getTodaysMeals` tool that does
> `prisma.meal.findMany({ where: { user, loggedAt: { gte: startOfToday } } })`. Same pattern,
> read instead of write. The coach now *grounds* its numbers in the DB.

---

## What you built & the M5 seam

- A real SQL table of meals, written through a typed `logMeal` tool.
- Per-user data keyed by phone number, ready for totals/trends.
- **M5 (hosting):** switch `provider = "postgresql"` + a Postgres `DATABASE_URL`, run
  `prisma migrate deploy`. Same tool code, hosted DB. Prisma earns its keep right here.

> **Vision model note:** food estimation is hard for smaller models. If estimates feel off,
> route photo turns to a stronger model (`anthropic/claude-opus-4-8`) — either a second agent
> or a per-call model override — while keeping the cheaper model for plain chat. That's the
> per-feature routing from the overview.
