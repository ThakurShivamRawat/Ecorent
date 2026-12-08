# EcoRent Deployment & Production Readiness Guide

This guide explains how to prepare, configure, and deploy the EcoRent MERN stack (`backend-node/`, `frontend/`, `admin frontend/`) safely.

> **Verification Status Distinction:**
> - **Local Integration Verified:** Automated Vitest + Supertest suites (default, `UTC`, `Asia/Kolkata`), 122-request Newman Postman regression, and full Chromium browser E2E against `MongoMemoryReplSet` (`mongodb-memory-server`) have been executed locally.
> - **Production Build Verified:** Customer React (`tsc --noEmit` + `vite build`) and Admin React (`vite build`) compiled cleanly into temporary output directories.
> - **Pending Live Cloud Verification:** **Live MongoDB Atlas cluster writes**, **real Cloudinary image uploads**, and **public HTTPS deployment** (custom domains, TLS termination, frontend `VITE_API_BASE_URL` configuration) remain **pending live verification** until cloud credentials and hosting are provisioned.

---

## 1. MongoDB Atlas Setup

Because EcoRent relies on MongoDB multi-document ACID transactions (`session.withTransaction`), your database **must** be a Replica Set (all **MongoDB Atlas** shared `M0`+ and dedicated tiers run as replica sets out of the box).

1. **Create Database & Dedicated Application User:**
   - Target database name: `ecorent`.
   - Create a dedicated database user (e.g., `ecorent_app_user`) with **`readWrite` role restricted solely to database `ecorent`**.
   - Never share `atlasAdmin`, cluster-wide credentials, or read-only MCP inspection accounts with the runtime application.
2. **Network Access & TLS:**
   - Restrict Atlas Network Access IP rules to your backend hosting egress IPs (avoid `0.0.0.0/0` in production unless paired with VPC peering/PrivateLink).
   - Use the standard TLS SRV URI:
     ```text
     MONGODB_URI=mongodb+srv://<ecorent_app_user>:<url_encoded_password>@<cluster-host>/ecorent?retryWrites=true&w=majority
     ```
3. **Automatic Index Creation & Verification:**
   - When `src/server.js` boots, `connectDatabase()` connects via Mongoose and `ensureAndVerifyIndexes()` executes `.createIndexes()` (never destructive `syncIndexes()`) followed by `verifyRequiredIndexes()` to verify:
     - `users`: unique `phoneNumber`, partial-unique `userAadhaar` (`$type: 'string'`)
     - `categories`: case-insensitive unique `categoryName` (`locale: 'en', strength: 2`)
     - `transactions`: partial-unique `(borrower, item)` for `PENDING_APPROVAL`, `APPROVED`, `ACTIVE`, `RETURNED`
     - `reviews`: unique `(reviewer, transaction)`
     - `wishlists`: unique `(user, item)`
   - **Pre-production Atlas Check:** Ensure existing data (if migrating legacy records) contains zero duplicate values that would block unique index creation.

---

## 2. Backend Environment Configuration & Hosting

### Supported Hosts
Deploy `backend-node/` as a standard Node.js `>=20` web service on Render, Railway, Fly.io, AWS App Runner, DigitalOcean App Platform, or a containerized VM.

- **Start Command:** `npm start` (`node src/server.js`)
- **Build Step:** `npm ci --omit=dev`
- **Health Check Endpoint:** `GET /health` -> expects HTTP `200` with `{"status":"ok","service":"ecorent-backend-node"}`

### Production Environment Variables
Configure these in your host's secret manager (never commit `.env`):

Generate a cryptographically random 256-bit `JWT_SECRET` before starting (`CHANGE_ME_*` / placeholder strings fail startup validation):

```powershell
# Cross-platform Node.js (64 hex chars = 256 bits)
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
# Or OpenSSL
openssl rand -hex 32
```

```env
NODE_ENV=production
PORT=8080
APP_TIMEZONE=Asia/Kolkata
MONGODB_URI=mongodb+srv://<ecorent_app_user>:<password>@<cluster>.mongodb.net/ecorent?retryWrites=true&w=majority
JWT_SECRET=<output-of-crypto-randomBytes-32-toString-hex>
JWT_EXPIRES_IN=24h
ALLOWED_ORIGINS=https://ecorent.example.com,https://admin.ecorent.example.com
CLOUDINARY_CLOUD_NAME=<your_cloud_name>
CLOUDINARY_API_KEY=<your_api_key>
CLOUDINARY_API_SECRET=<your_api_secret>
```

> **Startup Fail-Fast Guard (`src/config/env.js`):** The server refuses to start if `JWT_SECRET` is empty, under 32 characters, low-entropy, or matches a known default/placeholder (`.env.example` fails validation intentionally), or if `MONGODB_URI`, `APP_TIMEZONE`, or `ALLOWED_ORIGINS` is invalid.

> **Aadhaar At-Rest Storage Notice:** `userAadhaar` values are currently stored in MongoDB **without field-level encryption at rest** (`select: false` and `XXXXXXXX` + last-4 masking only prevent accidental API leaks). Implement field-level encryption (e.g., MongoDB CSFLE or envelope encryption + keyed HMAC uniqueness token) and official eKYC before storing real citizen Aadhaar numbers in production.

---

## 3. CORS Configuration

- Express configures `cors()` dynamically using `ALLOWED_ORIGINS`.
- Add the exact HTTPS origins of both deployed React apps (`https://your-customer-domain.com,https://your-admin-domain.com`) with **no trailing slashes**.
- Requests from unlisted browser origins are rejected with HTTP `403 {"error":"Forbidden","message":"CORS origin not allowed"}`.

---

## 4. Customer Frontend & Admin Frontend Deployment

> **Frontend API Base URL Note:** In the untouched React source repositories, `frontend/src/api/axiosConfig.js` and `admin frontend/src/adminApi.js` currently hardcode `http://localhost:8080`. Before deploying to a remote public backend domain (once frontend edits are authorized), update `API_BASE_URL` / `API_BASE` to read `import.meta.env.VITE_API_BASE_URL || 'http://localhost:8080'`.

### Production Build Commands
- **Customer Frontend (`frontend/`):**
  ```powershell
  cd frontend
  npm ci
  npm run build    # runs: tsc && vite build -> outputs static bundle to frontend/dist/
  ```
- **Admin Frontend (`admin frontend/`):**
  ```powershell
  cd "admin frontend"
  npm ci
  npm run build    # runs: vite build -> outputs static bundle to admin frontend/dist/
  ```

### Static Hosting & SPA Routing
Deploy both `dist/` directories to Vercel, Netlify, Cloudflare Pages, or Nginx/S3+CloudFront.
- Configure SPA fallback rewrites (`/* -> /index.html` with `200`) on your CDN so deep links (`/item/:id`, `/dashboard`, `/transactions`) work on hard browser refresh.
- Serve the Admin Portal on a separate origin/subdomain (`admin.ecorent.example.com`) and include both origins in backend `ALLOWED_ORIGINS`.

---

## 5. Health Checks, Logging & Error Monitoring

1. **Startup & Liveness Probes:** Configure platform health checks against `GET /health` with a 10–15s grace period to allow Atlas connection and index verification to complete.
2. **Error Responses (`src/middleware/errorHandler.js`):**
   - Expected domain/validation errors (`AppError`, Mongoose `ValidationError`, `CastError`, MongoDB `E11000`) return structured Spring-compatible JSON (`{ timestamp, status, error, message, path, fieldErrors? }`) without stack traces.
   - Unexpected `500` errors log a concise message via `console.error('Unhandled server error:', ...)` while hiding internal error objects and credentials from HTTP clients.
3. **Recommended Production Hardening (Before Public Launch):**
   - Put a reverse proxy / WAF (Cloudflare or managed load balancer) in front of Express for TLS termination and DDoS rate limiting.
   - Add structured JSON logging (`pino`) + log aggregation (Datadog, Better Stack, or cloud provider logs) with PII redaction (`userPassword`, `userAadhaar`, `Authorization` headers, `CLOUDINARY_API_SECRET`).
   - Add `express-rate-limit` on `/login`, `/admin/login`, and `/register`.
   - Seed initial `ROLE_ADMIN` account cleanly via a one-off DB script with a rotated password rather than open registration.

---

## 6. Post-Deployment Smoke Verification Checklist

Once you deploy to Atlas and cloud hosting:
1. Hit `GET https://<api-host>/health` -> `200 OK`.
2. Inspect Atlas `ecorent` collections (`users`, `categories`, `items`, `transactions`, `reviews`, `wishlists`) to verify all indexes exist.
3. Sign in to the Admin Portal, create a category, verify Cloudinary image upload (`ecorent_categories`), and confirm `/admin/stats` returns HTTP `200`.
4. Register two test customers, verify manual Aadhaar, list an item (`ecorent_items`), complete a rental lifecycle, submit a review, and verify CORS headers permit only your intended domains.
