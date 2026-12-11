# Famous Fashion Hub — Full-Stack E-Commerce Platform

> **"Everything you love. One place."**

Famous Fashion Hub is a production-grade, multi-category full-stack e-commerce platform structured as a TypeScript monorepo with two independently deployable Next.js 15 App Router web applications sharing a single Supabase PostgreSQL backend, authentication system, and storage layer:

1. **Famous Fashion Hub Customer Website (`apps/storefront`)** — Public shopping experience (default local port `3000`, e.g. `https://famousfashionhub.com`).
2. **Famous Fashion Hub Owner Website (`apps/owner`)** — Private business, catalog, inventory, order, coupon, and store settings dashboard (default local port `3001`, e.g. `https://admin.famousfashionhub.com`).

When the owner creates, edits, or publishes a product, category, or store setting in the Owner Dashboard, it persists directly to the shared PostgreSQL database, triggers on-demand Storefront ISR cache revalidation, and immediately reflects on the Customer Website. When a customer places an order, stock is atomically decremented under PostgreSQL row-level locking, the order appears immediately in the Owner Dashboard, and every owner status update appears in the customer's live order timeline.

---

## Architecture & Monorepo Structure

```text
famous-fashion-hub/
├── apps/
│   ├── storefront/              # Customer-facing Next.js 15 App Router app (port 3000)
│   └── owner/                   # Private owner dashboard Next.js 15 App Router app (port 3001)
├── packages/
│   ├── shared/                  # Shared DB types, Zod schemas, pricing/coupon/inventory/order
│   │                            # domain logic, Razorpay HMAC helpers, notifications, Supabase clients
│   └── ui/                      # Shared minimal Famous Fashion Hub design system components & CSS tokens
├── supabase/
│   ├── config.toml              # Supabase CLI configuration
│   ├── migrations/
│   │   ├── 20261211000001_initial_schema.sql      # All 20 tables, triggers, indexes, public_products view
│   │   ├── 20261211000002_rls_and_storage.sql     # Strict RLS on all 20 tables + 4 storage buckets
│   │   └── 20261211000003_transactional_rpcs.sql  # ACID checkout, stock restoration, inventory & order RPCs
│   ├── scripts/
│   │   └── provision-owner.mjs  # Secure server CLI for initial owner provisioning
│   └── seed.sql                 # Optional development catalog seed across 5 categories
├── tests/
│   ├── unit/                    # Pricing, coupons, inventory, order state machine, Zod, Razorpay & notifications
│   ├── integration/             # SQL/RLS/secret-leak audits, concurrency/idempotency tests, live Supabase suite
│   └── e2e/                     # Playwright 7-scenario & multi-viewport responsive tests
├── .env.example
├── playwright.config.ts
├── vitest.config.ts
└── package.json
```

---

## Core Technical & Security Guarantees

- **Strict Server-Side Pricing & Inventory Consistency:** Client-submitted prices are never trusted. `place_order_transactional` fetches live product/variant prices, store shipping/tax configuration, and coupon rules directly inside PostgreSQL, locks variants in deterministic ascending UUID order (`SELECT ... FOR UPDATE`) to prevent deadlocks and overselling under concurrent last-unit checkout, creates immutable order/item/address snapshots, and enforces request idempotency via `idempotency_key`.
- **Safe Online Payment & Webhook Handling:** Razorpay orders are created server-side, payment signatures and raw webhook payloads are verified with `crypto.timingSafeEqual` HMAC-SHA256, webhook events are deduplicated in `webhook_events`, and failed/cancelled online payments invoke `mark_payment_failed_transactional` / `restore_order_stock_transactional` guarded by `stock_restored_at IS NULL` so stock can never be restored twice. Online payment is automatically hidden at checkout unless both `store_settings.payment_settings.online_enabled` and server Razorpay credentials are configured; Cash on Delivery works independently.
- **Database & Application Role Enforcement:** Row Level Security (RLS) is enabled on all 20 tables. Public signups always receive `role = 'customer'` via database trigger (`handle_new_user`), `prevent_profile_role_escalation` blocks non-owner role tampering, `public_products` and column-level grants prevent leaking private `cost_price`, `apps/owner` enforces server-side `profiles.role` checks in middleware, pages, and every API handler, and no public owner registration route exists.
- **Audited Inventory & Order Lifecycle:** Stock edits go through `adjust_inventory_transactional` (preventing negative stock and writing mandatory `inventory_adjustments` audit rows). Order statuses follow a strict state machine (`pending → confirmed → processing → packed → shipped → delivered`, with controlled `cancelled` transitions and automatic stock restoration) logging every change in `order_status_history`.

---

## Environment Variables

Copy `.env.example` to `.env.local` (or configure each variable in the appropriate Vercel project). **Never commit `.env.local` or secrets to Git.**

| Variable | Visibility | Storefront | Owner | Purpose |
| :--- | :--- | :---: | :---: | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Public | Required | Required | Shared Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public | Required | Required | Shared Supabase publishable/anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | **Server-only** | Required (webhooks/RPCs) | Required (admin ops) | Supabase service-role key — **never** expose to client code |
| `NEXT_PUBLIC_STORE_URL` | Public | Required | Required | Public storefront URL (e.g. `https://famousfashionhub.com`) |
| `NEXT_PUBLIC_OWNER_URL` | Public | Optional | Required | Owner dashboard URL (e.g. `https://admin.famousfashionhub.com`) |
| `REVALIDATION_SECRET` | **Server-only** | Recommended | Recommended | Shared secret allowing Owner mutations to revalidate Storefront ISR pages |
| `RAZORPAY_KEY_ID` | Server → Verified Checkout | Optional | Read-only status | Razorpay Key ID (omit to keep online payment disabled) |
| `RAZORPAY_KEY_SECRET` | **Server-only** | Optional | Read-only status | Razorpay Key Secret for order creation & HMAC signature verification |
| `RAZORPAY_WEBHOOK_SECRET` | **Server-only** | Optional | Read-only status | Secret for verifying `/api/webhooks/razorpay` events |
| `NEXT_PUBLIC_ENABLE_GOOGLE_OAUTH` | Public | Optional | — | Set `true` only after enabling Google provider in Supabase Auth |
| `EMAIL_PROVIDER` | **Server-only** | Optional | Optional | Email provider identifier (`resend`) |
| `EMAIL_PROVIDER_API_KEY` | **Server-only** | Optional | Optional | Provider API key; if unset, notifications transparently report not sent |
| `EMAIL_FROM_ADDRESS` | **Server-only** | Optional | Optional | Verified sender address (e.g. `orders@famousfashionhub.com`) |
| `OWNER_ALERT_EMAIL` | **Server-only** | Optional | Optional | Recipient for low-stock owner notifications |

---

## Local Development Setup

### Prerequisites
- Node.js `>= 20.0.0` and npm `>= 10`
- A Supabase project (hosted on [supabase.com](https://supabase.com) or local via Supabase CLI + Docker)

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Supabase Database, RLS & Storage
Link your Supabase project (or apply the 3 SQL files in `supabase/migrations/` in chronological order in the Supabase SQL Editor):

```bash
supabase login
supabase link --project-ref <your-project-ref>
supabase db push
```

The migrations automatically create:
- All 20 PostgreSQL tables, triggers, indexes, and the `public_products` view
- Strict RLS policies across `anon`, `customer`, `staff`, and `owner` roles
- Storage buckets (`product-images`, `category-images`, `store-assets`, `avatars`) with access policies
- All transactional checkout, inventory, payment, cart, and order RPC functions

*(Optional — Development/Staging Only)* Seed sample multi-category data (5 categories, 10 products, 32 variants, 2 coupons, and default `store_settings`):
```bash
# Run supabase/seed.sql in the Supabase SQL Editor or via psql against your dev database.
# Do NOT seed fake products into a live production store unless desired.
```

### 3. Configure Environment Files
Copy `.env.example` into `apps/storefront/.env.local` and `apps/owner/.env.local` (and root `.env.local` for CLI scripts) with your Supabase values.

### 4. Provision the Initial Owner Account
Owner accounts cannot be created via public signup. Provision the initial owner securely using the service-role CLI:

```powershell
# PowerShell
$env:NEXT_PUBLIC_SUPABASE_URL="https://your-project-ref.supabase.co"
$env:SUPABASE_SERVICE_ROLE_KEY="your-service-role-key"
$env:OWNER_EMAIL="owner@famousfashionhub.com"
$env:OWNER_PASSWORD="UseAStrongPassword!123"
$env:OWNER_NAME="Famous Fashion Hub Owner"
npm run provision:owner
```

### 5. Run Both Applications Locally
```bash
# Run both apps concurrently (Storefront on :3000, Owner on :3001)
npm run dev

# Or run individually:
npm run dev:storefront
npm run dev:owner
```

- Customer Website: `http://localhost:3000`
- Owner Website: `http://localhost:3001`

---

## Verification & Testing

```bash
# Typecheck all 4 workspace packages
npm run typecheck

# Lint both Next.js applications
npm run lint

# Run unit, security/RLS audit, and concurrency test suites (Vitest)
npm test

# Production builds for both apps
npm run build
```

### Live Supabase Integration Tests
To run `tests/integration/live-supabase.test.ts` against a real test Supabase project (verifies live Auth, RLS isolation, product publish sync, concurrent final-unit checkout, and failed-payment stock restoration):
```powershell
$env:RUN_LIVE_SUPABASE_TESTS="true"
$env:NEXT_PUBLIC_SUPABASE_URL="https://your-test-project.supabase.co"
$env:NEXT_PUBLIC_SUPABASE_ANON_KEY="..."
$env:SUPABASE_SERVICE_ROLE_KEY="..."
npm test
```

### End-to-End Playwright Suite
Install Playwright (`npm i -D @playwright/test && npx playwright install`) and run against running Storefront (`:3000`) and Owner (`:3001`) instances:
```bash
npm run test:e2e
```

---

## Production Deployment (Vercel + Supabase)

Deploy `apps/storefront` and `apps/owner` as **two independent Vercel projects** connected to the same Git repository and the same Supabase project.

### 1. Supabase Production Setup
1. Run `supabase db push` (or execute the 3 SQL migrations in `supabase/migrations/` in order).
2. Verify all 4 storage buckets (`product-images`, `category-images`, `store-assets`, `avatars`) exist and RLS policies are active in **Storage → Policies** and **Authentication → Policies**.
3. In **Authentication → URL Configuration**:
   - Set **Site URL** to `https://famousfashionhub.com`.
   - Add **Redirect URLs**:
     - `https://famousfashionhub.com/auth/callback`
     - `https://famousfashionhub.com/reset-password`
     - `https://admin.famousfashionhub.com/reset-password`
4. Run `npm run provision:owner` once from a trusted local machine against production credentials to create the initial owner account.

### 2. Deploy Famous Fashion Hub Customer Website on Vercel
1. Create a new Vercel project from this repository.
2. Set **Root Directory** to `apps/storefront`.
3. Configure **Environment Variables**: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_STORE_URL` (`https://famousfashionhub.com`), `NEXT_PUBLIC_OWNER_URL` (`https://admin.famousfashionhub.com`), `REVALIDATION_SECRET`, plus optional Razorpay and Email variables.
4. Connect custom domain `famousfashionhub.com`.

### 3. Deploy Famous Fashion Hub Owner Website on Vercel
1. Create a second Vercel project from the same repository.
2. Set **Root Directory** to `apps/owner`.
3. Configure **Environment Variables**: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_STORE_URL` (`https://famousfashionhub.com`), `NEXT_PUBLIC_OWNER_URL` (`https://admin.famousfashionhub.com`), `REVALIDATION_SECRET` (must match Storefront), plus optional Razorpay status & Email variables.
4. Connect custom subdomain `admin.famousfashionhub.com`.

### 4. Configure Razorpay Webhook (If Online Payments Are Enabled)
1. In the Razorpay Dashboard (**Developers → Webhooks**), add endpoint:
   `https://famousfashionhub.com/api/webhooks/razorpay`
2. Subscribe to events: `payment.captured`, `payment.failed`.
3. Copy the webhook signing secret into `RAZORPAY_WEBHOOK_SECRET` on the Storefront Vercel project and redeploy.
4. Enable Online Payments in **Owner Dashboard → Settings → Payment Settings**.

> **Note:** Production deployment to Vercel and live Supabase provisioning require your actual Supabase project and Vercel account credentials and have not been executed automatically.
