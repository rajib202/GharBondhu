# GharSathi — Property Management & Home Services Platform

> **Your Property. Our Responsibility.**  
> Built for homeowners, landlords, outstation/NRI families, and verified service partners in **Dibrugarh, Assam, India**.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Lucide Icons, PWA (`vite-plugin-pwa`)
- **Backend:** Node.js + Express (`server.ts`, modular routes/middleware)
- **Database:** MySQL 8.0+ using `mysql2/promise` with parameterized queries
- **Authentication:** `bcryptjs` password hashing + HTTP-only cookie sessions + rate limiting + RBAC
- **Payments:** Manual verification workflow for UPI (UTR reference) and Cash — no paid payment gateways required
- **No Firebase, Supabase, PostgreSQL, or MongoDB**

---

## Database & Preview Mode Honesty

- When `MYSQL_HOST`, `MYSQL_USER`, and `MYSQL_DATABASE` are **configured** in `.env`, GharSathi connects to your **live MySQL database** (`server/db/mysqlPool.ts`).
- When MySQL environment variables are **not set** (such as inside a preview sandbox), the server runs in a clearly labeled **Preview Demo Mode** backed by an in-memory store (`server/db/demoStore.ts`) seeded with realistic Dibrugarh sample records. A yellow banner always distinguishes demo data from live MySQL data.

---

## Local Setup

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Create your `.env` file**
   ```bash
   cp .env.example .env
   ```
   Fill in your MySQL credentials, `SESSION_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `VITE_WHATSAPP_NUMBER`, and `UPI_ID`.

3. **Create the MySQL schema & seed initial services/plans**
   ```bash
   # Option A: Automated migration runner (recommended)
   npm run db:migrate

   # Verify connection & table count
   npm run db:check

   # Option B: Direct SQL import (works in phpMyAdmin or MySQL CLI)
   mysql -u YOUR_USER -p YOUR_DATABASE < database/migrations/001_initial_schema.sql
   mysql -u YOUR_USER -p YOUR_DATABASE < database/migrations/002_seed_catalog.sql
   ```
   Tables created (20 total, including all 18 required domain tables + `schema_migrations`):
   `users`, `sessions`, `customer_profiles`, `partner_profiles`, `properties`, `services`, `subscription_plans`, `bookings`, `booking_status_history`, `booking_assignments`, `subscriptions`, `inspection_reports`, `inspection_photos`, `invoices`, `payments`, `partner_commissions`, `notifications`, `reviews`, `complaints`, `admin_activity_logs`.

4. **Start the development server**
   ```bash
   npm run dev
   ```
   Opens on `http://localhost:3000`. In development (`NODE_ENV !== production`), if MySQL variables are unset, the server starts in clearly-labeled **Preview Demo Mode**. In production (`NODE_ENV=production`), real MySQL connectivity and `SESSION_SECRET` are **strictly enforced** and startup aborts if missing.

---

## Admin Account Setup (No Public Admin Registration)

- **Recommended (Production):** Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `.env`. The server automatically creates the admin account on first boot if it does not exist.
- **First-Run Fallback:** If `ADMIN_PASSWORD` is left blank and no admin exists yet in the database, the Sign In page shows a one-time **Admin Setup** tab. Creating the first administrator uses a database transaction with row locking and permanently locks that setup endpoint.

---

## Deploying to Hostinger Node.js Web Hosting

1. **Create a MySQL Database in Hostinger hPanel**
   - Go to **Websites → Manage → Databases → MySQL Databases**.
   - Create a database name, username, and strong password. Note these values.
   - Open **phpMyAdmin** and import `database/migrations/001_initial_schema.sql`, then `database/migrations/002_seed_catalog.sql` (or run `npm run db:migrate` via SSH).

2. **Upload & Build the App**
   - Upload the project folder (excluding `node_modules/` and `.env`).
   - In hPanel **Node.js** settings (Node 20+ or 22+):
     - **Install command:** `npm install`
     - **Build command:** `npm run build`
     - **Startup file / command:** `dist/server.js` (or `npm start`)

3. **Configure Environment Variables in hPanel**

   | Variable | Required in Prod | Description |
   | --- | --- | --- |
   | `NODE_ENV` | Yes | Set to `production` (disables Demo Mode, requires live MySQL) |
   | `PORT` | Yes | Hostinger assigned port (defaults to `3000`) |
   | `APP_URL` | Yes | Your full HTTPS domain (e.g., `https://gharsathi.in`) |
   | `SESSION_SECRET` | Yes | Long random string (min 16 chars; 64-char hex recommended) |
   | `COOKIE_SAME_SITE` | Yes | `lax` for same-origin production |
   | `COOKIE_SECURE` | Yes | `true` (requires SSL/HTTPS) |
   | `MYSQL_HOST` | Yes | Hostinger MySQL host (`127.0.0.1` or `localhost` / assigned host) |
   | `MYSQL_PORT` | Yes | Usually `3306` |
   | `MYSQL_DATABASE` | Yes | Full Hostinger DB name (e.g., `u123456789_gharsathi`) |
   | `MYSQL_USER` | Yes | Full Hostinger DB username (e.g., `u123456789_admin`) |
   | `MYSQL_PASSWORD` | Yes | Strong MySQL database password |
   | `MYSQL_SSL` | Optional | Set `true` only if your MySQL provider mandates TLS |
   | `ADMIN_EMAIL` | Recommended | Initial administrator email |
   | `ADMIN_PASSWORD` | Recommended | Initial administrator password |
   | `ADMIN_NAME` | Optional | Admin display name (defaults to `GharSathi Administrator`) |
   | `VITE_WHATSAPP_NUMBER` | Optional | Support WhatsApp number with country code (digits only) |
   | `UPI_ID` | Optional | UPI address displayed for manual payment verification |
   | `UPI_MERCHANT_NAME` | Optional | Merchant display name for UPI |

4. **Verify Uploads Directory**
   - Ensure the Node process has write permissions to `./uploads` (created automatically on startup). Uploaded photos are validated (JPG/PNG/WebP, max 5 MB) and served through the authenticated `/api/uploads/:filename` route.

5. **SSL & PWA**
   - Enable Free SSL (HTTPS) in Hostinger hPanel so secure cookies and PWA phone installation work smoothly.

---

## Security Highlights

- Passwords hashed with `bcryptjs` on the server (never returned in API responses).
- All SQL queries use `mysql2` parameterized placeholders (`?`).
- Role-based access control (`customer`, `partner`, `admin`) enforced on every backend route.
- Ownership checks prevent customers from reading other customers' properties, bookings, inspections, or invoices.
- Rate limiting enabled on authentication endpoints (`/api/auth/login`, `/register`, `/partner-register`, `/setup-admin`).
- Strict file-upload type/size checks and normalized path-traversal protection for `/api/uploads/:filename`.
