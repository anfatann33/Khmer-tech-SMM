# Khmer Tech SMM

A complete, mobile-friendly SMM reseller web application built with **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, **PostgreSQL**, **Prisma**, and **Auth.js (NextAuth v5)**, integrated with **SMMGen** (`https://my.smmgen.com/api/v2`) for new orders while preserving legacy **SMMFollows** history.

- **Editable Brand Name**: Defaults to **Khmer Tech SMM** (editable in Admin → Settings).
- **Bilingual UI**: English (`EN`) and Khmer (`ខ្មែរ`) with a language switcher and Google Fonts **Noto Sans Khmer** + **Plus Jakarta Sans**.
- **Cambodia Timezone**: All displayed dates and times use `Asia/Phnom_Penh` (UTC+7).
- **Safe Demo Mode by Default**: Starts in **Demo Mode** (`SMM_MODE="demo"`) with sample services and simulated fulfillment until you configure `SMMGEN_API_KEY`, test the connection, review imported services, and activate SMMGen.

---

## 1. Prerequisites

- **Node.js 20+** (LTS recommended)
- **PostgreSQL 15+** — OR use the included local PostgreSQL helper (`npm run db:local`) or `docker compose up -d`

---

## 2. Installation & Local Setup

```bash
npm install
cp .env.example .env
```

Start PostgreSQL (built-in local server):

```bash
npm run db:local
```

Apply migrations, seed demo catalog, and create the first Admin:

```bash
npx prisma migrate deploy
npm run db:seed
npm run admin:bootstrap
```

Start locally:

```bash
npm run dev
# or production mode:
npm run build
npm run start
```

Open **http://localhost:3000**.

---

## 3. Connect SMMGen (`SMMGEN_API_KEY`) & Activate for New Orders

Your SMMGen API key is **server-only** and is never exposed to client code, Git, logs, or error messages.

### Step 1: Add your SMMGen API key
Add `SMMGEN_API_KEY` to `.env.local` (for local development — ignored by Git) or your hosting platform's secret environment variables:

```env
SMMGEN_API_KEY="paste-your-real-smmgen-api-key-here"
SMMGEN_API_URL="https://my.smmgen.com/api/v2"
```

Keep `SMM_MODE="demo"` while testing and reviewing imported services.

### Step 2: Restart the app
```bash
npm run build && npm run start
```

### Step 3: Test the SMMGen connection (no paid order placed)
1. Sign in as Admin and open **http://localhost:3000/admin**.
2. Click **Test API Connection** (header or **Settings & API** tab).
   - Sends a read-only server-side form-encoded `POST` to `https://my.smmgen.com/api/v2` with `action=balance`.
   - Displays your live SMMGen balance and currency.

### Step 4: Import & review SMMGen services
1. Click **Import SMMGen Services** (`action=services`).
2. All newly imported SMMGen services start **unpublished** (`Published` unchecked) so you can inspect wholesale rates, min/max quantity limits, and set retail prices or custom names before making them live.
3. Check **Published** and click **Save Changes** on the SMMGen services you want to sell.

### Step 5: Activate SMMGen & enable live ordering
1. Click **Activate SMMGen** in the Admin Console.
   - Switches active checkout to **SMMGen**.
   - Removes legacy **SMMFollows** services from new checkout.
   - Flags any pending, unsubmitted legacy SMMFollows orders for admin review (they are never auto-sent to SMMGen).
   - Preserves all existing customer accounts, payments, prices charged, and submitted SMMFollows order history (if `SMMFOLLOWS_API_KEY` is still set, submitted legacy orders continue checking SMMFollows; otherwise the last saved status is displayed).
2. When ready to place real paid orders on SMMGen, set `SMM_MODE="live"` in `.env.local` (or your hosting dashboard) and restart the app.

---

## 4. Automated Tests

```bash
npm test
```

Includes mocked HTTP tests for SMMGen (`https://my.smmgen.com/api/v2`), shared numeric service ID isolation across SMMGen and SMMFollows, unpublished catalog import, SMMGen activation, legacy order preservation, concurrent atomic claims, and provider timeout review.
