# Simmer

Simmer is a neighbourhood kitchen almanac for rescuing time-bound surplus dishes. Its editorial menu uses a live linear-price ledger, a Three.js copper cloche stage, a database-grounded Chef's Pass concierge, five-minute stock locks, and a pinned order chit.

## Local development

Run the Node 18 Advanced I/O function tests:

```powershell
Set-Location .\functions\savebite_api
npm test
```

For Catalyst authentication, serve the app through `catalyst serve`; the Vite server by itself does not provide Catalyst's local auth middleware or SDK init route. Run the Vite frontend on its configured port (4800):

```powershell
Set-Location .\react-app
npm install
npm test
npm run dev -- --host 127.0.0.1 --port 4800
```

In another terminal, proxy the frontend through Catalyst and serve the function:

```powershell
Set-Location D:\Food_app
catalyst serve --only functions:savebite_api --http 3000 --proxy http://localhost:4800 --no-open --dc in
```

The Development API base in `.env.development` is `http://localhost:3000/server/savebite_api/execute`. For a local-only seed, set `SAVEBITE_SEED_TOKEN` before serving and use `.\functions\savebite_api\scripts\seed-local.ps1`; the seed route remains disabled when the token is unset. Seeding is idempotent by merchant name and deal title and adds six Kolkata kitchens plus fourteen time-bound deals.

## CloudScale Data Store schema

Catalyst-managed `ROWID`, `CREATORID`, `CREATEDTIME`, and `MODIFIEDTIME` columns are automatic.

- `Merchants`: `Name`, `Zone`, `Cuisine`, `Address`, `HygieneScore`, `Status`, `ClosingAt`, `Description`, **`OwnerUserId`** (text, empty until a project administrator approves a kitchen owner)
- `SurplusDeals`: `MerchantId`, `MerchantName`, `Title`, `Zone`, `Cuisine`, `Tags`, `OriginalPrice`, `StartPrice`, `FloorPrice`, `Quantity`, `AvailableStock`, `StartsAt`, `ExpiresAt`, `CO2Kg`, `HygieneScore`, `Status`
- `CartItems`: `CartId`, `DealId`, `MerchantId`, `Quantity`, `UnitPrice`, `LockExpiresAt`, `Status`
- `Orders`: `OrderCode`, `CartId`, `CustomerRef`, `Items`, `Total`, `Savings`, `Fulfillment`, `Status`
- `MerchantAccessRequests` (new): `UserId` (text), `MerchantId` (text), `Status` (text), `RequestedAt` (text)

Add the `OwnerUserId` text column to `Merchants` and create `MerchantAccessRequests` in the Development Data Store before using merchant signup, access requests, or the merchant studio. Store timestamps as ISO-8601 text. Deal tags and order items are JSON text.

## Authentication and kitchen approval

Use Native Catalyst Authentication with **Embedded Login**. Enable **Allow Public Signup** and add the deployed Slate origin under Authentication → Whitelisting → Authorized Domains with CORS enabled. Configure Development and Production separately; each environment has its own ZAID. Slate and the function use different origins, so authenticated calls send the raw token from `generateAuthToken()` in the `Authorization` header.

Signup creates a Catalyst app user by email invitation. After confirming the invitation and signing in, a partner requests access to one of the active kitchens. The request is stored as `PENDING` in `MerchantAccessRequests`. A project administrator verifies the partner, then copies the displayed Catalyst user ID into that kitchen's `Merchants.OwnerUserId` cell. The studio becomes available after that assignment. To reject a request, delete its pending row; do not assign an unverified user.

Merchant deal and order endpoints verify the signed-in Catalyst user against `OwnerUserId` on every request. Public deal browsing, concierge search, stock locking, and checkout remain available without a merchant account. The function's Security Rules must remain `authentication: optional` because the same function serves public routes; do not use function-wide required authentication. Keep API Gateway disabled unless its routes are explicitly configured.

## API

All routes are served below `/server/savebite_api/execute`:

- `GET /api/deals` returns active database deals with linear price decay from `StartPrice` to `FloorPrice`; the additive `startPrice` response field powers the ledger's floor dial.
- `GET /api/merchants` lists active kitchens.
- `POST /api/ai-concierge` ranks only active database deals and does not call an external model.
- `POST /api/cart/lock` reserves requested stock for five minutes.
- `GET /api/cart?cartId=<uuid>` returns current, unexpired locks.
- `POST /api/orders/checkout` converts the cart locks into an order.
- `GET /api/merchant/access` and `POST /api/merchant/access-request` manage authenticated partner access requests.
- `GET /api/merchant/deals?merchantId=<rowid>` and `POST /api/merchant/deals` manage deals for the verified owner.
- `GET /api/merchant/orders?merchantId=<rowid>` and `PATCH /api/merchant/orders/<rowid>` manage orders for the verified owner.

Request bodies are validated with Zod. Localhost CORS is handled by the function; production Slate origins must be allowed through Catalyst Authorized Domains to avoid duplicate CORS headers.

## Deploy

After enabling Slate, Native Catalyst Authentication, public signup, and the Slate Authorized Domain, build and deploy the API and frontend:

```powershell
Set-Location .\functions\savebite_api
npm test
Set-Location D:\Food_app
catalyst deploy --only functions:savebite_api --dc in
Set-Location .\react-app
npm test
npm run build
Set-Location D:\Food_app
catalyst deploy slate --dc in
```
