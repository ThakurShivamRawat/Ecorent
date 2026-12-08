# EcoRent MERN Stack — Fresher Interview Preparation Guide

> **Honest Representation Principle:** Always describe EcoRent accurately in interviews:
> - Payments (`PATCH /api/transactions/:id/pay`) use a **simulated confirmation action** inside a real transactional state machine—not a real payment gateway.
> - Identity verification (`POST /profile/verify-aadhaar`) is a **manual / self-attested 12-digit validation and uniqueness check**—not live UIDAI/OTP eKYC, and verified `userAadhaar` values are currently stored **without field-level encryption at rest** in MongoDB (mitigated only via `select: false` and DTO masking).
> - Focusing honestly on *what was built and why* (ACID transactions, lock ordering, BigInt money math, JWT/RBAC, DST-safe LocalDateTime) makes your explanation far stronger and completely credible to senior engineers.

---

## Part 1: Complete Architecture Walkthrough (Simple Spoken Explanation)

"EcoRent is a local peer-to-peer item rental marketplace with two React + Vite web apps—one for customers on port 5173 and one for admins on port 5174—talking to a unified Express.js and MongoDB REST backend on port 8080.

Originally the backend was written in Spring Boot with a relational database, and we migrated the entire backend cleanly to Node.js, Express, and Mongoose (`backend-node/`) while keeping every API path, status code, validation `fieldErrors` shape, and DTO property identical so neither React frontend needed a single line of change.

When a user interacts with React, Axios attaches their JWT in the `Authorization: Bearer` header. Express checks CORS allow-lists, verifies the JWT and checks in MongoDB that the account is still `ACTIVE`, validates the request body, and runs transactional business logic in Mongoose inside a MongoDB Replica Set session (`withTransaction`). Finally, DTO mappers format safe JSON responses—masking Aadhaar numbers, omitting password hashes, and hiding owner phone numbers until a rental is actually approved."

---

## Part 2: File-by-File Backend Map

- **`src/server.js`** — Bootstraps the app: loads `.env`, validates configuration (`loadAndValidateEnv`), connects to MongoDB (`connectDatabase`), builds & verifies required unique/partial indexes (`ensureAndVerifyIndexes`), starts listening on `PORT`, and handles graceful shutdown on `SIGINT`/`SIGTERM`.
- **`src/config/env.js`** — Pure environment validator enforcing fail-fast startup rules: 32+ character `JWT_SECRET`, valid `MONGODB_URI`, valid `APP_TIMEZONE`, integer `PORT`, and non-empty `ALLOWED_ORIGINS`.
- **`src/config/db.js`** — Connects Mongoose and verifies at startup that critical unique indexes (`phoneNumber`, partial `userAadhaar`, case-insensitive `categoryName`, partial in-flight `(borrower, item)` transaction, unique `(reviewer, transaction)`, unique `(user, item)` wishlist) exist.
- **`src/app.js`** — Builds the Express app: dynamic CORS allow-list checking, `express.json({ limit: '1mb' })`, `GET /health`, modular routers (`/`, `/admin/categories`, `/admin`, `/items`, `/api/images`, `/api/transactions`, `/api/reviews`, `/api/wishlist`), `404` catch-all, and centralized error middleware.
- **`src/middleware/auth.js`** — Contains `authenticateJWT` (verifies JWT signature/expiry and confirms DB user exists & is `ACTIVE`), `optionalAuth` (allows guest item viewing without throwing), and `requireAdmin` (checks `ROLE_ADMIN`).
- **`src/middleware/asyncHandler.js` & `errorHandler.js`** — `asyncHandler` forwards async promise rejections to Express `next(err)`; `errorHandler` maps `AppError`, Mongoose `ValidationError`, `CastError`, MongoDB `E11000`, and CORS errors into Spring-compatible JSON without leaking stack traces.
- **`src/models/*.js`** — Six Mongoose schemas (`User`, `Category`, `Item`, `Transaction`, `Review`, `Wishlist`) defining relationships, enum guards, safe-integer constraints, coordination counters (`bookingVersion`, `wishlistVersion`, `rentalRequestVersion`, `categoryVersion`), and indexes.
- **`src/utils/dateTime.js`** — Parses and validates `YYYY-MM-DD` dates (`userDob`) and timezone-free `YYYY-MM-DDTHH:mm:ss` (`rentTime`/`returnTime`) using `Intl.DateTimeFormat` and `Date.UTC` so behavior is identical under UTC, IST, or any OS timezone.
- **`src/utils/money.js`** — Parses decimal Rupees strings/numbers to integer paise with `BigInt` string splitting (`parseRupeesToPaise`) and computes rental totals (`days = max(1, floor(durationMs / 86_400_000))`) using `BigInt` without floating-point rounding drift.
- **`src/utils/dtoMapper.js`** — Converts Mongoose documents to exact React/Spring response shapes (`imageURl`, `itemStatus`, masked `userAadhaar`, conditional `owner.phoneNumber`, `accountStatus` for admin users list).
- **`src/services/*.js`** — Houses all business logic and ACID multi-document transactions (`transactionService.js`, `itemService.js`, `userService.js`, `adminService.js`, `wishlistService.js`, `reviewService.js`, `categoryService.js`, `imageService.js`, `authService.js`).

---

## Part 3: Deep-Dive Engineering Concepts in EcoRent

1. **Database Relationships:** `User` owns multiple `Item`s (`Item.owner -> User._id`) with an embedded `ownerSnapshot` for fast filtered search. `Item.categorySet` is an array of `Category` ObjectIds. `Transaction` references `item`, `borrower`, and `owner`. `Review` links `transaction`, `reviewer`, and `item`. `Wishlist` links `user` and `item`.
2. **Global Lock Ordering & Deadlock Prevention:** Whenever multiple collections are touched inside `session.withTransaction()`, EcoRent locks/writes documents in strict global order: **Categories (sorted ObjectId) → Items (sorted ObjectId) → Users (sorted ObjectId) → Transactions / Reviews / Wishlist**. For example, `initiateRental`, `deleteItem`, `approveRental`, `finalizeReturn`, `deactivateUserAccount`, and `toggleWishlistItem` all acquire their coordination write on `Item` (`bookingVersion` or `wishlistVersion`) and `User` (`rentalRequestVersion`) *before* touching `Transaction` or `Wishlist`, preventing lock-order inversion deadlocks and write skew.
3. **Rental State Machine & Inventory Invariant:** `PENDING_APPROVAL` does **not** deduct stock. Stock moves (`itemQuantity -= q`, `outstandingQuantity += q`) atomically when the owner approves (`APPROVED`). Unpaid cancellations return stock cleanly. Paying (`UNPAID -> PAID`) is simulated and blocks cancellation. Activating moves to `ACTIVE`; marking returned moves to `RETURNED`; finalizing moves to `CLOSED (COMPLETED)`, subtracts `outstandingQuantity`, and restores `itemQuantity` only when `isDamaged=false`. Across every operation: `itemQuantity >= 0`, `outstandingQuantity >= 0`, and `itemQuantity + outstandingQuantity <= 10,000`.
4. **Cloudinary Signed Uploads:** Instead of routing heavy image files through Express or exposing the Cloudinary `API_SECRET` in React, the browser requests a short-lived SHA-1 signature from `GET /api/images/signature` and uploads directly to Cloudinary HTTPS, then sends only the resulting URL back to Express.

---

## Part 4: 45 Interview Questions & Natural Spoken Answers

### Category A — MERN & Architecture Basics

**1. Why did you migrate EcoRent from Spring Boot to Node.js/Express + MongoDB, and how did you ensure the React frontends didn't break?**
"We migrated the backend to unify the stack in JavaScript (MERN) while treating both existing React apps (`frontend/` and `admin frontend/`) as untouched black-box clients. To ensure zero breakage, we mapped every HTTP route, status code, validation `fieldErrors` format, and legacy DTO field name—like `imageURl` with capital `UR`, `itemStatus` on item display vs `status` on search results, and numeric Rupee prices."

**2. How does a request flow from the React UI to MongoDB and back?**
"React sends a request via Axios with the JWT attached in the `Authorization: Bearer` header. Express runs CORS and `express.json`, passes through `authenticateJWT` and optional `requireAdmin`, hits the controller which runs pure validators, calls the service layer to query or execute a Mongoose transaction on MongoDB, maps the result through a DTO mapper, and returns JSON—or passes any error into `errorHandler`."

**3. Why does EcoRent require MongoDB to run as a Replica Set rather than a standalone server?**
"MongoDB only supports multi-document ACID transactions (`session.withTransaction`) on replica sets (including MongoDB Atlas clusters) because it uses the replication oplog for snapshot isolation and atomic commit/rollback. For local tests without a manual cluster, we use `MongoMemoryReplSet` from `mongodb-memory-server`."

**4. Why do you validate environment variables with a pure function on startup?**
"In `src/config/env.js`, `loadAndValidateEnv()` checks that `JWT_SECRET` is at least 32 characters, `MONGODB_URI` is valid, `APP_TIMEZONE` is a real IANA timezone, and `ALLOWED_ORIGINS` is non-empty before the server listens. Failing fast prevents subtle runtime security bugs like an empty JWT secret, and keeping it pure lets unit tests verify every rule without mutating `process.env`."

**5. Why did you use `createIndexes()` at startup instead of `syncIndexes()`?**
"`syncIndexes()` drops any index in MongoDB that isn't currently declared on that Mongoose schema, which is risky during rolling deployments or if custom DBA indexes exist. Calling `createIndexes()` followed by `verifyRequiredIndexes()` safely guarantees all required unique and partial-unique constraints are present without dropping anything destructively."

**6. How does Mongoose handle validation vs MongoDB unique indexes?**
"Mongoose schema validators run in Node memory before sending a document to MongoDB (good for format/enum/range checks), whereas unique indexes (`phoneNumber`, `userAadhaar`, `categoryName`) are enforced atomically inside MongoDB so two concurrent requests can't both pass an application check and insert duplicates. When MongoDB throws `E11000`, our `errorHandler` maps it cleanly to HTTP `409 Conflict`."

**7. Explain the difference between `app.js` and `server.js`.**
"`app.js` creates and configures the Express application purely (middleware + routes + error handler) without binding a port or connecting a database, while `server.js` handles environment loading, MongoDB connection, index verification, and `app.listen()`. Separating them lets Supertest import `createApp(env)` directly in automated tests without port conflicts."

**8. How does centralized error handling work in Express?**
"Every async route handler is wrapped in `asyncHandler`, which catches rejected promises and forwards them to `next(err)`. At the bottom of `app.js`, our 4-argument `errorHandler(err, req, res, next)` translates `AppError` subclasses (`400`, `401`, `403`, `404`, `409`), JSON `SyntaxError`, Mongoose `ValidationError`/`CastError`, `E11000` duplicates, and CORS blocks into one consistent JSON structure."

**9. Why do you return `fieldErrors` on HTTP `400` validation errors?**
"The customer React frontend's Axios interceptor specifically inspects `error.response.data.fieldErrors` to surface the first field validation message in a toast notification. Returning `{ status: 400, error: 'Validation Error', message, fieldErrors }` keeps full UI compatibility and gives callers exact per-field failure reasons."

**10. What happens if someone sends malformed JSON or an invalid MongoDB ObjectId in a URL parameter?**
"Malformed JSON raises an Express body-parser `SyntaxError` (`status: 400`), which `errorHandler` turns into HTTP `400 Bad Request` (`Malformed JSON request body`). Invalid ObjectIds are caught by explicit `mongoose.Types.ObjectId.isValid` guards (or Mongoose `CastError`) and return HTTP `400 Invalid Parameter Type`, never crashing with `500`."

---

### Category B — Authentication, Security & Privacy

**11. How do JWT authentication and password hashing work in EcoRent?**
"Passwords are never stored in plain text or returned in any response; registration hashes passwords using `bcryptjs` with 10 salt rounds, and the `userPassword` schema field uses `select: false`. On login, `bcrypt.compare` verifies the password, and `jsonwebtoken` signs a token with `sub` (user ID) and `role` (`ROLE_USER` or `ROLE_ADMIN`), expiring in `24h`."

**12. If an admin deactivates a user, can that user still use their existing JWT until it expires?**
"No! In `authenticateJWT`, after verifying the JWT signature, the middleware queries `User.findById(decoded.sub)` in MongoDB and checks `user.accountStatus === 'DELETED'`. As soon as a user is deactivated, their very next API call is rejected immediately with `403 Account is deactivated`."

**13. How do you enforce Role-Based Access Control (RBAC) cleanly?**
"Customer routes use `authenticateJWT`, while all `/admin/*` routes and admin-only `/admin/categories` mutations chain `authenticateJWT` followed by `requireAdmin`, which checks `req.user.role === 'ROLE_ADMIN'` and returns `403 Access Denied` for regular customers. On `/admin/login`, `loginAdmin` also rejects active non-admin accounts with `403`."

**14. How did you protect EcoRent against IDOR (Insecure Direct Object Reference) vulnerabilities?**
"On user-scoped actions (`PUT /items/update/:itemId`, `DELETE /items/delete/:itemId`, transaction `approve`/`reject`/`return`/`finalize`, `pay`/`activate`/`cancel-borrower`, `DELETE /api/reviews/delete/:reviewId`), the service always compares the target entity's `owner`, `borrower`, or `reviewer` ObjectId against `req.user._id` from the verified JWT—never trusting a `userId` sent in the request body—and throws `403 Forbidden` on mismatch."

**15. How do you prevent Mass Assignment attacks (for example, someone sending `{ role: 'ROLE_ADMIN' }` on registration or profile update)?**
"Both our validators (`validateRegisterPayload`, `validateProfileUpdatePayload`) and our services explicitly whitelist allowed fields. For instance, `PUT /profile/update` only `$set`s `userFullName`, `userCity`, `userState`, `userPincode`, and `userDob`, completely ignoring `role`, `userPassword`, `accountStatus`, `userAadhaar`, or `verificationStatus` if injected into JSON."

**16. How is Aadhaar privacy handled, and what are its current limitations in this project?**
"Honesty first: `POST /profile/verify-aadhaar` is a manual / self-attested check—it validates a 12-digit numeric string (`^[0-9]{12}$`) and enforces database uniqueness via a partial unique index, without UIDAI OTP or government eKYC. At the API layer, `userAadhaar` uses `select: false` so ordinary queries exclude it, and DTO mappers always mask it to `XXXXXXXX` plus the last 4 digits (e.g., `XXXXXXXX0001` for fictional dummy `000000000001`). However, **at rest in MongoDB it is currently stored unencrypted without field-level encryption**, so adding field-level encryption (like MongoDB CSFLE or keyed HMAC indexing) plus real eKYC is an important prerequisite before production."

**17. How did you protect owner phone-number privacy on public item pages?**
"Public search (`GET /items/search`) and wishlist (`GET /api/wishlist`) omit phone numbers completely (`null`). On `GET /items/display/:itemId` (`optionalAuth`), `displayItem` sets `ownerPhoneNumber` only if the caller is the item owner OR has an `APPROVED`, `ACTIVE`, or `RETURNED` transaction for that item—so random browsers or pending/cancelled requesters never see the owner's phone number."

**18. How is CORS configured and why does Express allow requests without an `Origin` header?**
"`cors()` checks every browser `Origin` against the comma-separated `ALLOWED_ORIGINS` list and rejects unknown origins with `403`. Non-browser clients like Postman, Newman, curl, and Supertest omit the `Origin` header, so `!origin` is allowed for server-to-server / API tooling while browsers remain strictly origin-restricted."

**19. How does EcoRent defend against MongoDB NoSQL query injection (e.g. `?pincode[$ne]=0`)?**
"In Express, query parameters like `?pincode[$ne]=0` parse as objects rather than strings. In `searchItems` (`itemService.js`), we explicitly check `typeof pincode === 'string'`, escape regex special characters (`escapeRegex`) on `query`, and validate `categoryId` with `ObjectId.isValid`. Mongoose `strictQuery: true` and strict payload validators prevent `$gt`/`$ne` operator injection in filters and updates."

**20. Why was `POST /profile/verify-aadhaar` given a partial unique index instead of a simple sparse unique index?**
"In MongoDB, an unverified user initially has no `userAadhaar` field (or it's unset). A partial unique index with `partialFilterExpression: { userAadhaar: { $type: 'string' } }` indexes only documents that actually have a string Aadhaar value, preventing duplicate 12-digit numbers while allowing any number of unverified users without collision."

---

### Category C — Financial Precision & Timezone Consistency

**21. Why did you store prices in integer paise (`pricePerDayPaise`, `totalCostPaise`) and calculate costs with `BigInt` instead of JavaScript `Number`?**
"JavaScript floating-point numbers suffer binary rounding errors like `0.1 + 0.2 !== 0.3` or `19.99 * 100 = 1998.9999999999998`. Instead, `parseRupeesToPaise` splits decimal strings into whole and fractional parts using `BigInt` (`BigInt(whole) * 100n + BigInt(frac.padEnd(2, '0'))`), computes `totalCostPaise = pricePerDayPaise * days * quantity` in exact integer paise, validates safe integer bounds, and divides by `100` only when mapping DTOs for React."

**22. Explain the exact rental duration and billing rule preserved from Spring Boot.**
"Duration is computed in milliseconds from the `rentTime` and `returnTime` timestamps. The number of billed days is `Math.max(1, Math.floor(durationMs / 86_400_000))`—meaning partial days are floored rather than rounded up, with a minimum charge of 1 day. Importantly, `totalCost` covers daily rent × days × quantity, while `securityDepositSnapshot` is stored separately and excluded from `totalCost`."

**23. Why do you store `rentTime` and `returnTime` as timezone-free `YYYY-MM-DDTHH:mm:ss` strings instead of ISO UTC `Date` objects, and avoid `new Date(str)`?**
"Both React `<input type='datetime-local'>` and the original Java `LocalDateTime` work in timezone-free wall-clock values. In JavaScript, `new Date('2026-12-10T10:00:00')` depends on the server OS `TZ` environment variable! Instead, `parseLocalDateTime` parses the regex components directly using `Date.UTC` solely for duration arithmetic and stores both the exact normalized string (`2026-12-10T10:00:00`) and safe-integer `ms`. That's why our entire Vitest suite passes identically under both `UTC` and `Asia/Kolkata`."

**24. How do you validate `userDob` without UTC timezone shifting the day?**
"In `parseDateOnly`, `userDob` is validated strictly as a `YYYY-MM-DD` string, verified for real calendar validity via `Date.UTC` (rejecting impossible dates like `Feb 30`), bounded between `1900` and the current year, and compared lexicographically against `getTodayDateOnlyString(APP_TIMEZONE)` to reject future birthdates consistently."

---

### Category D — Concurrency, Transactions & Business Logic

**25. Walk through the EcoRent rental state machine from start to finish.**
"A verified borrower requests an item (`PENDING_APPROVAL`, `UNPAID`) with zero inventory deduction. The owner can `reject` (`REJECTED`) or `approve` (`APPROVED`, deducting `itemQuantity` and increasing `outstandingQuantity`). While `APPROVED` and `UNPAID`, either party can cancel (restoring stock), or the borrower can run the simulated `pay` action (`PAID`). Once `PAID`, cancellation is blocked and the borrower `activate`s (`ACTIVE`). After return, the owner marks `RETURNED`, then `finalize`s (`CLOSED`, `COMPLETED`) with `isDamaged=false` (restocking `itemQuantity`) or `isDamaged=true` (retiring damaged units from `itemQuantity` while decrementing `outstandingQuantity`)."

**26. What are the four inventory invariants you verify, and how do you enforce them?**
"We enforce: (1) `itemQuantity >= 0`, (2) `outstandingQuantity >= 0`, (3) `itemQuantity + outstandingQuantity <= 10,000` (so adding stock via `PUT /items/update` checks `outstandingQuantity + newQty <= 10,000`), and (4) `outstandingQuantity` equals the sum of quantities across all `APPROVED`, `ACTIVE`, and `RETURNED` transactions. Every inventory mutation runs atomically inside `session.withTransaction`."

**27. Why doesn't `initiateRental` deduct `itemQuantity` immediately?**
"Preserving Spring Boot's workflow, `PENDING_APPROVAL` is just a request—not a guaranteed reservation—so multiple borrowers can request an item without locking up stock before the owner approves. However, `initiateRental` still acquires a coordination write (`$inc: { bookingVersion: 1 }`) on `Item` inside a transaction so it serializes cleanly against item deletion or owner account deactivation."

**28. How do you prevent a borrower from spamming duplicate pending/active requests for the same item?**
"We enforce two layers inside `initiateRental`: an explicit `Transaction.findOne({ borrower, item, rentalStatus: { $in: IN_FLIGHT_RENTAL_STATUSES } })` check inside the ACID transaction, backed by a MongoDB partial unique index on `{ borrower: 1, item: 1 }` filtered to `PENDING_APPROVAL`, `APPROVED`, `ACTIVE`, and `RETURNED`—while still allowing a borrower to rent the same item again later once prior transactions reach `REJECTED` or `CLOSED`."

**29. Why did you introduce coordination counters like `bookingVersion`, `wishlistVersion`, `rentalRequestVersion`, and `categoryVersion`?**
"MongoDB uses snapshot isolation inside transactions, which means read-only checks (`find` / `findById`) do not acquire write locks and can allow write skew between two concurrent transactions reading the same baseline snapshot. Incrementing a tiny coordination counter via `findOneAndUpdate` forces WiredTiger write-conflict detection on that document so conflicting operations retry and execute strictly in serial order."

**30. Explain your global document lock ordering and why it prevents deadlocks.**
"Whenever a transaction locks multiple documents, it locks them in fixed global hierarchy: **Categories (sorted ObjectId) → Items (sorted ObjectId) → Users (sorted ObjectId) → Transactions / Reviews / Wishlist**. Because no transaction ever acquires an `Item` lock *after* locking a `User` or `Transaction` (e.g., `approveRental` and `finalizeReturn` read `Transaction` without locking first, update `Item` first, then do the guarded `Transaction` update), circular wait (lock-order inversion deadlocks) becomes impossible."

**31. What happens in `addItem` since the new `Item` doesn't exist yet?**
"`addItem` is an explicit documented exception: since the `Item` doesn't exist before insertion, `addItem` locks Categories in sorted order, locks the active verified `User` (`$inc: { rentalRequestVersion: 1 }`), and then inserts the `Item`. Meanwhile, `updateUserProfile` and `deactivateUserAccount` fetch owned item IDs *inside every retryable `withTransaction` callback* and update `Item` before `User`—so if `addItem` commits concurrently, `withTransaction` retries and sees the newly inserted `Item`."

**32. How did you make wishlist toggling concurrency-safe if a user double-clicks the heart button (`2 concurrent toggles`)?**
"A unique `(user, item)` index alone stops duplicate inserts, but two concurrent `toggleWishlistItem` calls both reading `'not saved'` can collide with `E11000` (which `withTransaction` doesn't always auto-retry) instead of executing `NOT SAVED -> SAVED -> NOT SAVED`. By locking `Item` first via `$inc: { wishlistVersion: 1 }` then active `User` before touching `Wishlist`, two parallel toggles serialize cleanly so `NOT SAVED + 2 = NOT SAVED` and `SAVED + 2 = SAVED`."

**33. What edge case did you preserve when deleting an item that's in a user's wishlist?**
"Users can never *add* a `DELETED` item to their wishlist (`409 Conflict`), and `GET /api/wishlist` filters out `DELETED` items or deactivated owners so ghost items don't show in the UI. However, if a user saved an item *before* it was deleted, `toggleWishlistItem` still allows removing that existing entry cleanly."

**34. Can a user or admin deactivate an account whenever they want?**
"No. Both `DELETE /profile/deactivate` and `DELETE /admin/users/:userId` run in a transaction that rejects with `409 Conflict` if the user has any `APPROVED`, `ACTIVE`, or `RETURNED` rentals (as owner *or* borrower) or any owned item with `outstandingQuantity > 0`. Otherwise, it marks the user `DELETED`, soft-deletes all owned items, and rejects all `PENDING_APPROVAL` requests involving them (`ACCOUNT_DEACTIVATED`). Admins are also blocked from deactivating themselves or other admins."

**35. Why did you keep `GET /api/reviews/item/:itemId` returning `404` on `DELETED` items while `POST /api/reviews/add` allows reviewing them?**
"In Spring Boot, neither blocked `DELETED` items. For `POST /api/reviews/add`, blocking completed-rental reviews on deleted items would create a moderation loophole where an owner deletes an item right after return to hide a 1-star review, so we preserved `201` review submission on completed rentals. For public `GET /api/reviews/item/:itemId`, returning `404` matches `GET /items/display/:itemId` so deleted listings stay hidden publicly while admins still see all reviews in `/admin/reviews`."

---

### Category E — Features, Integrations & Testing Scenarios

**36. How do Cloudinary uploads work without exposing your API Secret to the browser?**
"Express holds `CLOUDINARY_API_SECRET` strictly in server env vars. When a user selects an image, React calls `GET /api/images/signature?folder=ecorent_items` (or `ecorent_categories` for admins only). Express computes a SHA-1 digest over sorted parameters (`folder=...&timestamp=...` + secret) and returns only `{ signature, timestamp, api_key, cloud_name, folder }`. React posts the binary file directly to Cloudinary and sends only the returned `secure_url` to `/items/add` or `/admin/categories/add`."

**37. Why does `categoryName` disallow renaming via `PUT /admin/categories/update/:id`, and how is uniqueness checked?**
"Category names enforce case-insensitive uniqueness via MongoDB collation (`{ locale: 'en', strength: 2 }`), so `'Cameras'` and `'cameras'` collide with `409`. On update, if the submitted `categoryName` differs case-insensitively from the existing record, the service blocks it with `409 Conflict` to preserve marketplace categorization stability while allowing `categoryImageUrl` updates."

**38. What happens if an admin tries to delete a category while a customer concurrently creates an item in that category?**
"`deleteCategory` runs in a transaction deleting the `Category` document first (`findOneAndDelete`) and then counting non-deleted `Item`s referencing it (`status: { $ne: 'DELETED' }`). Meanwhile, `addItem` and `updateItem` acquire `$inc: { categoryVersion: 1 }` on each referenced `Category` first. Because both write to the same `Category` document inside ACID transactions, one commits and either deletion aborts or item creation fails with `404 Category not found`."

**39. Why does `itemService` store `ownerSnapshot` on `Item` when `Item.owner` already references `User`?**
"MongoDB doesn't perform SQL-style indexed `JOIN` filtering inside `find()`. Filtering `/items/search?pincode=452010` on `owner.userPincode` cleanly and with an index requires denormalizing `ownerSnapshot` (`ownerName`, `userCity`, `userState`, `userPincode`, `accountStatus`) onto `Item`, synced atomically inside `updateUserProfile`, `deactivateUserAccount`, and `adminDeactivateUser`."

**40. Suppose a user updates their profile name or pincode at the exact same moment they submit a new item (`addItem`). How do you avoid stale `ownerSnapshot`?**
"`updateUserProfile` queries owned item IDs inside its retryable `withTransaction` callback, updates all owned items' `ownerSnapshot` in sorted ObjectId order, and then locks & updates `User`. `addItem` locks active `User` (`$inc: { rentalRequestVersion: 1 }`) before reading `lockedOwner` profile fields to build `ownerSnapshot`. If both collide, MongoDB aborts/retries the losing transaction so the new item always ends up with the latest profile snapshot."

**41. What happens in `finalizeReturn` if `isDamaged=true` vs `isDamaged=false`?**
"In both cases `rentalStatus` becomes `CLOSED`, `cancellationReason` becomes `COMPLETED`, and `outstandingQuantity` decreases by `tx.quantity`. If `isDamaged=false`, `itemQuantity` increases by `tx.quantity` and `status` becomes `AVAILABLE`. If `isDamaged=true`, `tx.isDamaged` and `tx.damagedQuantity` are recorded, damaged units are **not** returned to `itemQuantity`, and if `itemQuantity` remains `0`, `status` stays `NOTAVAILABLE`."

**42. Why do both `GET /items/display` and `GET /items/display/:itemId` exist in that exact route order?**
"Express evaluates routes top-to-bottom. Mounting `GET /items/display` (authenticated owner's items) *before* `GET /items/display/:itemId` (`optionalAuth` public detail) ensures requests to `/items/display` are always protected by `authenticateJWT` rather than being captured by `:itemId` and failing with `CastError` / `400`."

**43. Why are `GET /api/reviews/item/:itemId` and `GET /admin/reviews` implemented differently?**
"Customer item pages show peer/borrower reviews, so `getItemReviews` filters out reviews written by the item's own owner (`reviewer != item.owner`) and returns `404` if the item is missing or `DELETED`. By contrast, `GET /admin/reviews` is a moderation endpoint returning every review—including owner reviews and reviews for deleted items—so admins have complete audit visibility."

**44. How did you verify concurrency correctness beyond normal CRUD unit tests?**
"Instead of relying on flaky `Promise.all` timing luck, we added deterministic barrier hooks (like `beforeFirstCoordinationWrite`) in service methods for test suites. Tests pause Transaction A right before its first write lock, commit Transaction B completely, then release Transaction A and assert both commit orderings—verifying rollback, retry capture, and zero broken inventory invariants."

**45. What production hardening steps would you prioritize first before launching EcoRent to real users?**
"Four concrete items: (1) integrate a real payment gateway (Razorpay/Stripe) with server-verified webhooks for rent and deposit escrow, (2) replace manual Aadhaar entry with government eKYC/DigiLocker OTP plus field encryption/tokenization, (3) add `express-rate-limit` on auth endpoints, `helmet` security headers, structured logging, and pagination on `/items/search` and `/admin/*`, and (4) read `VITE_API_BASE_URL` from env in both React frontends instead of `http://localhost:8080`."
