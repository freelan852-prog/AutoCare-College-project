# AutoCare – MERN Vehicle Service & Repair Tracker

AutoCare is a college-project MVP for customer registration, vehicle management, service booking, repair tracking and Stripe Checkout test payments.

## Stack

- React 19 + Vite
- Node.js + Express
- MongoDB + Mongoose
- JWT authentication + bcryptjs
- Stripe Checkout (server-side) + signed webhooks
- Socket.IO service progress updates

## 1. Install and configure

Use Node.js LTS. Open two terminals.

### Backend

```bash
cd server
npm install
```

Copy `server/.env.example` to `server/.env` and set your own values:

```env
PORT=5000
CLIENT_URL=http://localhost:5173
# Multiple allowed frontend origins can be comma-separated.
MONGO_URI=mongodb://127.0.0.1:27017/autocare
JWT_SECRET=use_a_long_random_secret
JWT_EXPIRES_IN=1d
STRIPE_SECRET_KEY=sk_test_your_test_secret_key
STRIPE_WEBHOOK_SECRET=whsec_your_webhook_signing_secret
```

Start MongoDB, then run:

```bash
npm run dev
```

API health check: `http://localhost:5000/api/health`

### Frontend

```bash
cd client
npm install
npm run dev
```

Open the Vite URL (normally `http://localhost:5173`).

Copy `client/.env.example` to `client/.env` and adjust `VITE_API_URL` only when the API runs at a different address. The Vite client contains no private server credentials.

### Production build and performance audit

Do not use the Vite development server (`npm run dev`) for a Lighthouse performance score. It includes development tooling and unminified dependency modules. Use a production build instead:

```bash
cd client
npm run build
npm run preview
```

Then open the preview URL (normally `http://localhost:4173`) and run Lighthouse in a Chrome Incognito window with extensions disabled. Clear site data first if old IndexedDB/cache data is present. The app uses a valid `robots.txt`; add a sitemap only after a public production hostname is configured.

## 2. Customer workflow

1. Register and log in.
2. Add a vehicle.
3. Book a service for a vehicle you own.
4. When `SERVICE_PRICES_JSON` contains a price for the selected service, the booking page immediately opens Stripe Checkout. If no configured price exists, an admin sets the estimate and the customer can pay from the dashboard or Service History.
5. Complete a Stripe test payment. Stripe confirmation updates the booking to paid and confirmed; in local development, the demo tracking flow then advances through the service stages automatically.
6. The signed webhook is the primary payment confirmation. The success page may verify directly with Stripe while a webhook is delayed; it never trusts URL parameters alone.

## 3. Stripe test-mode setup

Install Stripe in the backend (already declared in `server/package.json`):

```bash
cd server
npm install
```

Use a Stripe **test** secret key in `server/.env`. Never put `STRIPE_SECRET_KEY` in a Vite/client environment variable.

Install and authenticate the Stripe CLI, then from a separate terminal run:

```bash
stripe listen --forward-to localhost:5000/api/payments/webhook
```

The CLI prints a webhook signing secret beginning with `whsec_`. Put that exact value in `STRIPE_WEBHOOK_SECRET`, then restart the backend.

Use Stripe's documented test card in Checkout (for example, `4242 4242 4242 4242`, a future expiry date and any CVC) only in test mode.

## 4. Payment implementation notes

- `POST /api/payments/create-checkout-session` requires a logged-in customer and accepts `{ "serviceId": "..." }`.
- The backend finds the service by both service ID and authenticated customer ID. It does not accept a price from React.
- Service costs are stored in INR rupees and converted to paise (`rupees * 100`) on the server.
- Stripe Checkout is hosted by Stripe; AutoCare does not store card details.
- `POST /api/payments/webhook` uses `express.raw()` before the JSON middleware and verifies `Stripe-Signature`.
- A service is marked `paid` only after a verified webhook event or an authenticated backend check retrieves the actual paid Checkout Session from Stripe. URL parameters alone never mark it paid.
- Checkout is available once an estimate greater than zero is set, before the service is confirmed. The API rejects confirmation and repair progress until the webhook verifies payment; cancellation remains available before payment.
- Repeated webhook deliveries do not mark a service paid twice.

## 5. API endpoints

All endpoints are relative to `http://localhost:5000`.

| Method | Endpoint | Access |
|---|---|---|
| GET | `/api/health` | Public |
| POST | `/api/users/register` | Public |
| POST | `/api/users/login` | Public |
| POST | `/api/users/admin/login` | Public; admin credentials required |
| GET | `/api/users/me` | Authenticated |
| GET/POST | `/api/vehicles` | Authenticated |
| GET/PUT | `/api/vehicles/:id` | Authenticated + ownership/admin check |
| DELETE | `/api/vehicles/:id` | Admin |
| GET/POST | `/api/services` | Authenticated |
| GET | `/api/services/:id` | Owner or admin |
| GET | `/api/services/:id/tracking` | Booking owner or admin |
| PATCH | `/api/services/:id/tracking` | Admin |
| GET | `/api/services/vehicle/:vehicleId/history` | Owner or admin |
| PATCH | `/api/services/:id/status` | Admin |
| POST | `/api/payments/create-checkout-session` | Authenticated service owner |
| POST | `/api/payments/webhook` | Stripe signature |

## Live service tracking

Service progress is stored on the existing `Service` booking document in `serviceStatus`, `statusHistory`, and `estimatedCompletionAt`. These are separate from the legacy booking `status` and Stripe `paymentStatus`. A new booking remains `Pending` with no tracking status. Changing its booking status to `Confirmed` starts the `BOOKING_CONFIRMED` stage. Progress then advances in order through `VEHICLE_RECEIVED`, `INSPECTION_COMPLETED`, `REPAIR_IN_PROGRESS`, `QUALITY_CHECK`, `READY_FOR_PICKUP`, and `COMPLETED`; `CANCELLED` can end any non-terminal stage. Completed and cancelled services cannot be reopened.

Automatic demo tracking is disabled unless `SERVICE_TRACKING_DEMO=true` is explicitly set in a non-production environment. Production startup rejects this setting. When enabled for a local demo, after a successful payment each remaining stage is recorded automatically at `SERVICE_TRACKING_DEMO_INTERVAL_MS` intervals (10 seconds by default), including while no customer is viewing the page. These are simulated demo updates, not confirmation that workshop work occurred; they are saved with no user attribution and broadcast to open tracking pages. Set `SERVICE_TRACKING_DEMO_INTERVAL_MS` to an integer from 250 to 2147483647 to change the delay between stages.

`PATCH /api/services/:id/tracking` accepts an administrator JWT and a body such as:

```json
{
  "serviceStatus": "VEHICLE_RECEIVED",
  "message": "Vehicle checked in at the service center.",
  "estimatedCompletionAt": "2026-11-24T12:00:00.000Z"
}
```

The customer tracking page first reads `GET /api/services/:id/tracking`, then subscribes to the authenticated Socket.IO `booking:<id>` room. The socket server checks the JWT against the user record and checks booking ownership before joining. It emits `serviceStatusUpdated` only after the MongoDB save succeeds. On reconnection, the page resubscribes and reloads the REST tracking record; REST updates remain available if sockets are down.

For local use, `CLIENT_URL` is the primary frontend origin and remains the URL used in Stripe return links. Express and Socket.IO also allow the optional `CLIENT_URLS` comma-separated list of additional exact frontend origins. The React client uses `VITE_API_URL` for REST and optionally `VITE_SOCKET_URL` for the Socket.IO origin; when omitted, it derives the socket origin from `VITE_API_URL`.

### Manual live workflow

1. Start MongoDB, the API, and the Vite client. Sign in as a customer and book a service.
2. For automatic demo tracking, set `SERVICE_TRACKING_DEMO=true` in the non-production server environment, complete a Stripe test payment, and open **Track service progress** from the booking card. Confirm `BOOKING_CONFIRMED` appears and the remaining demo stages advance automatically at the configured interval.
3. To exercise manual controls instead, leave automatic demo tracking disabled, confirm the booking as an administrator, then advance stages from Live service tracking.
4. Confirm the customer's open tracking page updates without a reload.
5. Disconnect the customer network briefly, update a stage as admin, then reconnect. The tracking page should resubscribe and reconcile from REST.
6. Try another customer's booking ID with the first customer's session. REST returns not found and the socket subscription is denied.

Run the focused checks from `server/`:

```bash
npm.cmd run check:service-tracking
npm.cmd run check:service-tracking-demo
npm.cmd run check:tracking-socket
npm.cmd run check:service-tracking-live
```

The first two checks exercise transition rules and Socket.IO authorization/event delivery. The live workflow check uses a unique temporary database on local MongoDB at `127.0.0.1:27017`, exercises the real Express routes and Socket.IO server end to end, then drops only that temporary database. It does not use or modify the configured application database. Build the frontend from `client/` with `npm.cmd run build`.

## 6. Security checklist

- Keep `server/.env` private and out of Git.
- Rotate credentials if a real `.env` file was ever shared.
- Never put Stripe secret keys in React or commit them.
- Public registration always creates a customer; provision admin accounts manually for local demos.
- Customers can only book/pay for their own vehicles and services.
- Test invalid signatures, cancelled Checkout, duplicate webhook delivery and cross-customer access.

## 7. Production deployment (Render API + Vercel frontend)

The Express API and Socket.IO service tracking need a persistent Node server, so deploy the backend on Render and the React frontend on Vercel. The root `render.yaml` configures the API service; the root `vercel.json` builds and serves the SPA with route fallback.

1. Create a MongoDB Atlas database and allow the Render service to connect. Do not use the local MongoDB URL in production.
2. In Render, create a Blueprint from this repository and configure `MONGO_URI`, `CLIENT_URL`, `STRIPE_SECRET_KEY`, and `STRIPE_WEBHOOK_SECRET` when prompted. Use a newly generated, strong secret for `JWT_SECRET`; Render can generate this from the blueprint. Set `CLIENT_URL` to the eventual Vercel site origin (no trailing slash). Set optional `CLIENT_URLS` in Render if more frontend origins need access.
3. Deploy the API. Confirm `https://<render-service>.onrender.com/api/health` returns `{"status":"ok","app":"AutoCare API"}`.
4. In Vercel, import the repository with the repository root as the project root. Add `VITE_API_URL=https://<render-service>.onrender.com/api` to the Production environment (and Preview if previews should use the same backend), then deploy. The production build fails clearly if this value is missing.
5. Add the final Vercel site origin to Render's `CLIENT_URL`. If using a custom domain, use that domain as `CLIENT_URL` and include other allowed origins in `CLIENT_URLS`.
6. In Stripe, configure a webhook endpoint at `https://<render-service>.onrender.com/api/payments/webhook` for `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, and `checkout.session.expired`. Copy the endpoint signing secret into Render as `STRIPE_WEBHOOK_SECRET`; use the live Stripe key only after production payment setup is ready.
7. Register a customer account, then grant administrator access to the intended account directly in MongoDB (`users` collection, set that account's `role` to `admin`). Public registration intentionally cannot create admins.

Keep all backend credentials in Render environment settings, never in GitHub or Vercel's `VITE_*` variables. The checked-in `.env.example` files contain placeholders only.

## 8. Current MVP boundaries

This is a single-workshop college-project MVP. A dedicated staff dashboard, notifications and refunds can be added later. Stripe account eligibility and supported payment methods depend on the merchant's country and account approval; test-mode code integration does not guarantee live-payment eligibility.
