# EcoRent Backend (MERN — Node.js / Express / MongoDB)

A faithful, concurrency-safe migration of the EcoRent Spring Boot REST backend (`backend/`) to Node.js, Express, and Mongoose (`backend-node/`), engineered to run seamlessly alongside both existing React applications (`frontend/` and `admin frontend/`) without modifying either frontend API contract.

> **Important Scope Notice (Local Portfolio / Prototype Status):**
> - **Payments:** `PATCH /api/transactions/:id/pay` is a **simulated payment confirmation action** for rental workflow verification. No payment gateway (Razorpay, Stripe, UPI, etc.), webhook handler, or real fund settlement is integrated.
> - **Identity Verification (Aadhaar):** `POST /profile/verify-aadhaar` performs **manual / self-attested 12-digit format validation and uniqueness checks** only. It does **not** perform UIDAI OTP or external government eKYC verification. Note that verified `userAadhaar` values are **currently stored in MongoDB without field-level encryption at rest** (application access is mitigated via `select: false` and `XXXXXXXX` + last-4 masking such as `XXXXXXXX0001` for fictional dummy `000000000001`).
> - **Pending Live Cloud Verification:** All automated and E2E tests ran locally against `MongoMemoryReplSet`, mocked Cloudinary credentials, and `localhost` HTTP. **Live MongoDB Atlas writes/index runs, real Cloudinary uploads, and public HTTPS deployment remain pending live cloud verification.**

---

## 1. EcoRent Overview & MERN Architecture

EcoRent is a peer-to-peer local item rental marketplace with an accompanying administration portal:

| Layer | Directory | Port (Local) | Tech Stack |
|---|---|---|---|
| **Customer Web App** | `../frontend` | `5173` | React + Vite + Axios + Tailwind CSS |
| **Admin Portal** | `../admin frontend` | `5174` | React + Vite + Axios |
| **MERN API Server** | `backend-node/` | `8080` | Node.js (ESM) + Express + Mongoose + JWT + bcryptjs |
| **Database** | MongoDB Replica Set | `27017` / Atlas | MongoDB with ACID multi-document transactions (`withTransaction`) |
| **Legacy Reference** | `../backend` *(untouched)* | `8080` | Original Spring Boot 3 + JPA reference implementation |

### Request Flow (`React -> Express -> MongoDB`)
1. React components call Axios clients (`frontend/src/api/axiosConfig.js` or `admin frontend/src/adminApi.js`), which automatically attach `Authorization: Bearer <jwt>`.
2. Express applies `cors()` (allow-listed via `ALLOWED_ORIGINS`), `express.json({ limit: '1mb' })`, and route-level auth middleware (`authenticateJWT`, `optionalAuth`, `requireAdmin`).
3. Controllers validate inputs with pure validators (`src/utils/validators.js`) using timezone-independent `LocalDateTime` / date-only helpers (`src/utils/dateTime.js`) and BigInt integer-paise money helpers (`src/utils/money.js`).
4. Services execute reads and ACID multi-document transactions (`session.withTransaction`) in strict global lock ordering (**Categories → Items → Users → Transactions/Reviews/Wishlist**) so concurrent requests serialize safely.
5. DTO mappers (`src/utils/dtoMapper.js`) return exact Spring Boot-compatible field names (`imageURl`, `itemStatus`, `accountStatus`, `reviewerId`, `totalCost`, etc.) while stripping secrets (`userPassword`, raw `userAadhaar`, Cloudinary `api_secret`).
6. Centralized middleware (`src/middleware/errorHandler.js`) maps `AppError`, validation `fieldErrors`, MongoDB `E11000` duplicates, and `CastError` into Spring-compatible JSON error payloads.

---

## 2. Backend Folder Structure

```text
backend-node/
├── .env.example              # Safe environment variable template (no real secrets)
├── .gitignore                # Ignores node_modules/, .env*, coverage/, *.log
├── package.json              # Scripts (start, dev, test, test:utc, test:ist) & dependencies
├── vitest.config.js          # Vitest configuration (sequential replica-set isolation)
├── docs/
│   ├── DEPLOYMENT.md         # Production readiness & hosting guide
│   └── INTERVIEW_PREP.md     # Architecture guide + 45 fresher interview Q&As
├── src/
│   ├── app.js                # Express app factory, CORS, JSON parser, route mounting
│   ├── server.js             # Entry point: env validation, DB connect, index verify, HTTP listen
│   ├── config/
│   │   ├── env.js            # Pure env loader & strict validator
│   │   └── db.js             # Mongoose connection & startup unique/partial index verification
│   ├── controllers/          # HTTP request parsing, validation dispatch & status codes
│   ├── errors/AppError.js    # Domain error hierarchy (400, 401, 403, 404, 409)
│   ├── middleware/
│   │   ├── asyncHandler.js   # Async controller wrapper forwarding rejections to Express
│   │   ├── auth.js           # JWT verification, active-account guard, optionalAuth, requireAdmin
│   │   └── errorHandler.js   # Centralized JSON error formatter & 404 handler
│   ├── models/               # Mongoose schemas & MongoDB indexes (User, Category, Item, Transaction, Review, Wishlist)
│   ├── routes/               # Express routers mapped 1:1 to Spring Boot controllers
│   ├── services/             # Transactional business logic, lock ordering & concurrency guards
│   └── utils/
│       ├── dateTime.js       # Timezone-independent LocalDateTime & YYYY-MM-DD utilities
│       ├── dtoMapper.js      # Safe DTO mappers preserving Spring/React contract fields
│       ├── jwt.js            # JWT signing & verification (HMAC SHA-256)
│       ├── money.js          # Integer-paise BigInt parsing & rental cost math
│       └── validators.js     # Input payload & query validation returning fieldErrors
└── tests/                    # Vitest + Supertest integration & barrier concurrency test suites
```

---

## 3. Prerequisites & Installation

- **Node.js** `>= 20.x` (tested on Node v20+ ESM) & **npm**
- **MongoDB** replica set (`>= 5.0` / `>= 6.0` locally with `--replSet rs0` or **MongoDB Atlas** cluster) for multi-document ACID transactions (`withTransaction` requires a replica set; standalone `mongod` cannot run multi-document transactions).

Install dependencies for all three components cleanly:

```powershell
# 1. Backend
cd backend-node
npm install

# 2. Customer React frontend
cd ..\frontend
npm install

# 3. Admin React frontend
cd "..\admin frontend"
npm install
```

---

## 4. Environment Variable Guide (`backend-node/.env`)

Copy `.env.example` to `.env` inside `backend-node/` (never commit `.env`), then generate a cryptographically random 256-bit `JWT_SECRET` (`.env.example`'s `CHANGE_ME_JWT_SECRET` placeholder is rejected on startup):

```powershell
# Generate a 64-character hex (256-bit) random JWT secret using Node.js:
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
# Or with OpenSSL:
openssl rand -hex 32
```

| Variable | Required | Default | Description |
|---|---|---|---|
| `PORT` | Yes | `8080` | HTTP port Express binds (`1`–`65535`). Both React frontends target `http://localhost:8080`. |
| `NODE_ENV` | Yes | `development` | `development`, `test`, or `production`. |
| `APP_TIMEZONE` | Yes | `Asia/Kolkata` | Valid IANA timezone used for `userDob` "today" checks and `transactionTime` wall-clock generation independent of server OS `TZ`. |
| `MONGODB_URI` | Yes | — | MongoDB replica set / Atlas SRV URI starting with `mongodb://` or `mongodb+srv://`. Use a dedicated `ecorent`-scoped `readWrite` user in production. |
| `JWT_SECRET` | Yes | — | Cryptographically random signing secret with **minimum 32 characters (256 bits)**. Startup fails fast on empty, short, low-entropy, or known placeholder/default secrets. |
| `JWT_EXPIRES_IN` | Yes | `24h` | `jsonwebtoken` expiration window (`15m`, `24h`, `7d`, etc.). |
| `ALLOWED_ORIGINS` | Yes | `http://localhost:5173,http://localhost:5174,http://localhost:3000,http://localhost:3001` | Comma-separated CORS origins allowed by Express. |
| `CLOUDINARY_CLOUD_NAME` | Optional* | `""` | Cloudinary cloud name (`GET /api/images/signature` returns `500 Configuration Error` if unset). |
| `CLOUDINARY_API_KEY` | Optional* | `""` | Public Cloudinary API key returned alongside upload signature. |
| `CLOUDINARY_API_SECRET` | Optional* | `""` | Secret key used server-side for SHA-1 signing only; **never** returned to clients. |

---

## 5. MongoDB Setup (Atlas / Local Replica Set)

### Option A: Dedicated MongoDB Atlas User (Recommended for Cloud/Production)
1. Create a Cluster in MongoDB Atlas and add database `ecorent`.
2. In **Database Access**, create a **dedicated application user** (e.g., `ecorent_app_user`) with custom/built-in role **`readWrite` scoped strictly to the `ecorent` database** (do **not** reuse a read-only MCP inspection user or cluster-wide `atlasAdmin` credentials).
3. Configure **Network Access** IP allowlist (your workstation IP for dev, or hosting egress IPs for production).
4. Set `MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/ecorent?retryWrites=true&w=majority` in `backend-node/.env`.
5. On startup (`src/server.js`), `ensureAndVerifyIndexes()` creates and verifies all required unique & partial-unique indexes before traffic is accepted.

### Option B: Local MongoDB Replica Set
```bash
mongod --replSet rs0 --dbpath /path/to/data --port 27017
# In mongosh (one time):
rs.initiate()
```
Then set `MONGODB_URI=mongodb://127.0.0.1:27017/ecorent?replicaSet=rs0`.

### Option C: Zero-Setup Automated Testing (`MongoMemoryReplSet`)
All tests under `tests/` automatically spin up an isolated single-node `mongodb-memory-server` replica set (`MongoMemoryReplSet`) via `tests/setup/testDb.js`, requiring zero external MongoDB process.

---

## 6. Cloudinary Setup

Both frontends upload item images (`ecorent_items`) and category images (`ecorent_categories`) directly from the browser to Cloudinary using short-lived server-signed parameters (`GET /api/images/signature?folder=...`):
1. Sign up for a free Cloudinary account and copy your `Cloud Name`, `API Key`, and `API Secret`.
2. Set `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` in `backend-node/.env`.
3. Only `ROLE_ADMIN` users may request signatures for `ecorent_categories`; any authenticated active user may request signatures for `ecorent_items`. Leaving image upload blank in the UI sends `""` and works cleanly when Cloudinary is unconfigured.

---

## 7. Startup Instructions

1. **Start Express Backend (`:8080`)**:
   ```powershell
   cd backend-node
   npm run dev   # or: npm start
   ```
   Verify health at `http://localhost:8080/health` (`{"status":"ok","service":"ecorent-backend-node"}`).

2. **Start Customer Frontend (`:5173`)**:
   ```powershell
   cd frontend
   npm run dev
   ```
   Open `http://localhost:5173`. Note: registration/profile PIN lookup queries `https://api.postalpincode.in/pincode/{pin}` directly from the browser.

3. **Start Admin Frontend (`:5174`)**:
   ```powershell
   cd "admin frontend"
   npm run dev
   ```
   Open `http://localhost:5174`. Sign in using an admin account (`User` with `role: 'ROLE_ADMIN'` in MongoDB; accepts either MongoDB ObjectId or `phoneNumber` in `adminId`).

4. **Run Automated Tests (Default, UTC, IST)**:
   ```powershell
   cd backend-node
   npm test
   npm run test:utc
   npm run test:ist
   ```

---

## 8. Database Models & Relationships

| Model | Collection | Key Fields | Critical Indexes & Invariants |
|---|---|---|---|
| **User** | `users` | `userFullName`, `phoneNumber`, `userPassword` (`select: false`), `userDob` (`YYYY-MM-DD`), `userCity`, `userState`, `userPincode`, `userAadhaar` (`select: false`), `verificationStatus` (`VERIFIED`/`NOT_VERIFIED`), `role` (`ROLE_USER`/`ROLE_ADMIN`), `accountStatus` (`ACTIVE`/`DELETED`), `rentalRequestVersion` | Unique `{ phoneNumber: 1 }`; partial unique `{ userAadhaar: 1 }` where `$type: 'string'`; `{ userPincode: 1, accountStatus: 1 }` |
| **Category** | `categories` | `categoryName`, `categoryImageUrl`, `categoryVersion` | Case-insensitive unique `{ categoryName: 1 }` (`collation: { locale: 'en', strength: 2 }`) |
| **Item** | `items` | `itemName`, `itemDescription`, `imageURl`, `owner` (`ref: User`), `ownerSnapshot`, `status` (`AVAILABLE`/`NOTAVAILABLE`/`DELETED`), `categorySet` (`[ref: Category]`), `itemQuantity`, `outstandingQuantity`, `pricePerDayPaise`, `securityDepositPaise`, `bookingVersion`, `wishlistVersion` | `{ status: 1, itemQuantity: 1, 'ownerSnapshot.accountStatus': 1, 'ownerSnapshot.userPincode': 1 }`; `{ owner: 1, status: 1 }`; `{ categorySet: 1 }`. Invariant: `0 <= itemQuantity + outstandingQuantity <= 10,000` |
| **Transaction** | `transactions` | `paymentStatus` (`UNPAID`/`PAID`), `rentalStatus` (`PENDING_APPROVAL`/`APPROVED`/`REJECTED`/`ACTIVE`/`RETURNED`/`CLOSED`), `cancellationReason`, `item` (`ref: Item`), `borrower` (`ref: User`), `owner` (`ref: User`), `rentTime`, `rentTimeMs`, `returnTime`, `returnTimeMs`, `transactionTime`, `transactionTimeMs`, `totalCostPaise`, `securityDepositSnapshotPaise`, `isDamaged`, `damagedQuantity`, `quantity` | Partial unique `{ borrower: 1, item: 1 }` for in-flight statuses `PENDING_APPROVAL`, `APPROVED`, `ACTIVE`, `RETURNED`; `{ owner: 1, transactionTimeMs: -1 }`; `{ borrower: 1, transactionTimeMs: -1 }`; `{ item: 1, rentalStatus: 1 }` |
| **Review** | `reviews` | `transaction` (`ref: Transaction`), `reviewer` (`ref: User`), `item` (`ref: Item`), `rating` (`1..5`), `comment` | Unique `{ reviewer: 1, transaction: 1 }` (1 review per party per transaction); `{ item: 1, createdAt: -1 }`; `{ transaction: 1 }` |
| **Wishlist** | `wishlists` | `user` (`ref: User`), `item` (`ref: Item`) | Unique `{ user: 1, item: 1 }`; `{ user: 1, createdAt: -1 }` |

---

## 9. Complete API Endpoint Reference

### System
- `GET /health` *(Public)* — Returns service health (`200`).

### Authentication & Profile
- `POST /register` *(Public)* — Creates `ROLE_USER` account (`201`, password excluded).
- `POST /login` *(Public)* — Phone + password authentication returning `{ status, message, token }` (`200`).
- `POST /admin/login` *(Public)* — ObjectId or phone + password authentication restricted to active `ROLE_ADMIN` (`200`, `403` for non-admin).
- `GET /profile` *(Auth)* — Returns `ProfileInfoDTO` with masked `userAadhaar` (`XXXXXXXX0001` for fictional `000000000001`, or `null`).
- `PUT /profile/update` *(Auth)* — Whitelisted personal field updates; syncs `ownerSnapshot` on owned items in transaction (`200`).
- `POST /profile/verify-aadhaar` *(Auth)* — Manual self-attested 12-digit uniqueness & format check (`200`).
- `DELETE /profile/deactivate` *(Auth)* — Atomic deactivation if no `APPROVED`/`ACTIVE`/`RETURNED` rentals; soft-deletes owned items and rejects `PENDING_APPROVAL` requests (`204`).

### Categories
- `GET /admin/categories/list` *(Public)* — Lists all categories sorted alphabetically (`200`).
- `POST /admin/categories/add` *(Admin)* — Creates category with case-insensitive uniqueness (`201`).
- `PUT /admin/categories/update/:id` *(Admin)* — Updates `categoryImageUrl` while blocking category renames (`409` on rename).
- `DELETE /admin/categories/delete/:id` *(Admin)* — Deletes category atomically if no non-deleted items reference it (`204`).

### Customer Items
- `GET /items/search?query=&categoryId=&pincode=` *(Public)* — Filters `AVAILABLE` items with `itemQuantity > 0` and active owner (`200`).
- `GET /items/display` *(Auth)* — Lists authenticated owner's non-deleted items (`200`).
- `GET /items/display/:itemId` *(Optional Auth)* — Public/borrower item detail; exposes `owner.phoneNumber` **only** to the owner or an `APPROVED`/`ACTIVE`/`RETURNED` borrower (`200`, `404` if `DELETED`/deactivated owner).
- `POST /items/add` *(Auth + Verified Aadhaar)* — Creates item in transaction locking `Categories -> User` (`201`).
- `PUT /items/update/:itemId` *(Owner Auth)* — Updates details & adjusts `itemQuantity` without violating `itemQuantity + outstandingQuantity <= 10,000` (`200`).
- `DELETE /items/delete/:itemId` *(Owner Auth)* — Soft-deletes item and rejects pending requests unless `APPROVED`/`ACTIVE`/`RETURNED` exist (`204`).

### Cloudinary Signed Uploads
- `GET /api/images/signature?folder=ecorent_items|ecorent_categories` *(Auth / Admin for categories)* — Returns `{ signature, timestamp, api_key, cloud_name, folder }` (`200`).

### Transactions & Rentals
- `POST /api/transactions/rent` *(Verified Auth)* — Initiates `PENDING_APPROVAL` request without deducting inventory (`201`).
- `GET /api/transactions/history` *(Auth)* — Borrower's rental history (`200`).
- `GET /api/transactions/owner-requests` *(Auth)* — Owner's incoming rental requests (`200`).
- `PATCH /api/transactions/:id/approve` *(Owner Auth)* — Deducts `itemQuantity`, increments `outstandingQuantity`, sets `APPROVED` (`200`).
- `PATCH /api/transactions/:id/reject` *(Owner Auth)* — Rejects `PENDING_APPROVAL` request (`200`).
- `PATCH /api/transactions/:id/pay` *(Borrower Auth)* — Simulated payment transition `UNPAID -> PAID` while `APPROVED` (`200`).
- `PATCH /api/transactions/:id/activate` *(Borrower Auth)* — Requires `APPROVED` + `PAID`; moves to `ACTIVE` (`200`).
- `PATCH /api/transactions/:id/cancel` *(Owner Auth)* — Cancels `APPROVED` + `UNPAID` rental and restocks `itemQuantity` (`200`).
- `PATCH /api/transactions/:id/cancel-borrower` *(Borrower Auth)* — Cancels `PENDING_APPROVAL` or `APPROVED` + `UNPAID` rental and restocks if approved (`200`).
- `PATCH /api/transactions/:id/return` *(Owner Auth)* — Marks `ACTIVE` rental as `RETURNED` (`200`).
- `PATCH /api/transactions/:id/finalize?isDamaged=true|false` *(Owner Auth)* — Closes `RETURNED` rental (`CLOSED`, `COMPLETED`), decrements `outstandingQuantity`, and restocks `itemQuantity` when undamaged (`200`).

### Reviews & Wishlist
- `POST /api/reviews/add` *(Auth)* — Allows borrower or owner to review once after `RETURNED` or `CLOSED` (`COMPLETED`) (`201`).
- `GET /api/reviews/item/:itemId` *(Public)* — Returns non-owner reviews for active items (`200`, `404` on missing/`DELETED` item).
- `DELETE /api/reviews/delete/:reviewId` *(Author Auth)* — Deletes own review (`204`).
- `POST /api/wishlist/toggle/:itemId` *(Auth)* — Concurrency-safe atomic toggle (`200`); blocks adding own or `DELETED` items (`409`), permits removing previously saved `DELETED` items.
- `GET /api/wishlist` *(Auth)* — Lists saved active items with owner phone masked (`200`).

### Admin Portal
- `GET /admin/stats` *(Admin)* — `{ totalUsers, totalItems, totalTransactions }` (`200`).
- `GET /admin/users` *(Admin)* — All users including `accountStatus` and masked Aadhaar (`200`).
- `DELETE /admin/users/:userId` *(Admin)* — Deactivates non-admin user under same active-rental safety rules (`204`, blocks self/admin deactivation with `409`).
- `GET /admin/items` *(Admin)* — All items including `DELETED` (`200`).
- `DELETE /admin/items/:itemId` *(Admin)* — Soft-deletes item if no blocking rentals (`204`).
- `GET /admin/transactions` *(Admin)* — All transactions sorted newest first (`200`).
- `GET /admin/reviews` *(Admin)* — All reviews including owner reviews (`200`).
- `DELETE /admin/reviews/:reviewId` *(Admin)* — Hard-deletes moderated review (`204`).

---

## 10. Rental Lifecycle & Inventory Management

```text
PENDING_APPROVAL ──(Owner Approve: itemQty -= q, outstanding += q)──▶ APPROVED (UNPAID)
       │                                                                    │
       ├─(Owner Reject / Item Delete / Account Deact.)─▶ REJECTED           ├─(Cancel Unpaid: restock)──▶ REJECTED/CLOSED
       └─(Borrower Cancel)─────────────────────────────▶ CLOSED             │
                                                                            ▼ (Borrower Simulated Pay)
                                                                     APPROVED (PAID)
                                                                            │ (Borrower Activate)
                                                                            ▼
                                                                         ACTIVE
                                                                            │ (Owner Mark Returned)
                                                                            ▼
                                                                        RETURNED
                                                                            │ (Owner Finalize: outstanding -= q;
                                                                            ▼  restock itemQty += q if !isDamaged)
                                                                         CLOSED (COMPLETED)
```

Every transition involving both inventory and rental records enforces strict global lock order (**Category → Item → User → Transaction/Review/Wishlist**) inside MongoDB `withTransaction` sessions, preventing deadlocks and maintaining:
- `itemQuantity >= 0`
- `outstandingQuantity >= 0`
- `itemQuantity + outstandingQuantity <= 10,000`
- `outstandingQuantity === SUM(quantity across APPROVED, ACTIVE, and RETURNED transactions)`

---

## 11. Known Limitations & Future Improvements

### Known Limitations
1. **Simulated Payment Flow:** No third-party payment gateway integration, escrow hold, refund automation, or cryptographic webhook signature verification exists yet.
2. **Manual Self-Attested Aadhaar (Unencrypted at Rest):** `POST /profile/verify-aadhaar` validates 12-digit numeric format and database uniqueness only—not government identity proof. Currently, `userAadhaar` is **stored in MongoDB without field-level encryption at rest** (aside from underlying database storage encryption); application code limits exposure using `select: false` and `XXXXXXXX` + last-4 masking.
3. **Live Cloud Verification Pending:** Live **MongoDB Atlas cluster writes**, **real Cloudinary browser uploads**, and **public HTTPS deployment** have not yet been executed against provisioned cloud resources.
4. **No Stateless Token Blacklist / Refresh Rotation:** JWTs expire after `JWT_EXPIRES_IN` (`24h` default). Account deactivation is enforced immediately via DB lookup on every authenticated request, but explicit logout in the React UI only clears `localStorage` client-side.
5. **External Browser Dependency for PIN Lookup:** The untouched React UIs fetch `https://api.postalpincode.in/pincode/:pin` directly during registration/profile updates.

### Future Improvements
1. Integrate a real payment gateway (Razorpay/Stripe) with signed webhooks and refundable security-deposit pre-authorizations.
2. Replace manual Aadhaar entry with DigiLocker / UIDAI-compliant eKYC verification + MongoDB Client-Side Field Level Encryption (CSFLE) or keyed HMAC tokenization for field-level Aadhaar confidentiality at rest.
3. Add Express rate limiting (`express-rate-limit`), Helmet security headers, structured JSON logging (`pino`), and pagination (`?page=&limit=`) on public search and admin list endpoints as catalog volume grows.
4. Seed/automate first-admin bootstrapping CLI scripts and scheduled overdue-rental notification jobs.
