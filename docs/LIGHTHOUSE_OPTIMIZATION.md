# AutoCare performance and structure update

## What the submitted Lighthouse report showed

The report recorded Performance 26, Accessibility 65, Best Practices 73 and SEO 75. Its measured values were FCP 19.1 s, LCP 36.8 s, Total Blocking Time 2,690 ms and CLS 0.

The report itself warns that browser extensions affected page load and that stored IndexedDB data may have affected the run. Several audits list injected extension selectors and resources (for example `ait-*`, Quillbot, Sider and Grammarly). Those findings should not be treated as defects in AutoCare. The report was also captured from Vite's development server at `localhost:5173`, not from a production build. Development mode serves React development tooling and route modules in a way that is not representative of the deployed bundle.

## Changes made

- Added route-level lazy loading and a lightweight loading state. Admin dashboard code and the Socket.IO tracking screen are now requested only when their routes are opened.
- Added a shared responsive customer navigation shell with clear links, active states, account context and sign-out.
- Removed the page-specific dashboard sidebar so customer screens use one consistent navigation system.
- Removed the remote `media.brand.dev` font request that was blocked by CORS. The app now uses a system font stack and does not require that third-party font host.
- Added a meta description, an explicit SVG favicon link and a valid `robots.txt` file.
- Improved keyboard focus visibility, reduced-motion support, password toggle names/states, form label associations, table header semantics and primary-action contrast.
- Removed unused starter assets and unused payment-result component duplicates.
- Removed the duplicate, unused `server/middleware2` folder.
- Removed generated build output, `node_modules`, and environment files from this source archive. Safe `.env.example` templates remain.

## Recommended production Lighthouse run

From the project root, use two terminals.

Backend:

```bash
cd server
npm install
# Create server/.env from server/.env.example and fill in your own values.
npm run dev
```

Frontend:

```bash
cd client
npm install
# Create client/.env from client/.env.example if you need a custom API URL.
npm run build
npm run preview
```

Open the preview URL (normally `http://localhost:4173`), sign in and navigate to the dashboard. Run Lighthouse in Chrome Incognito with extensions disabled. Clear site data if you still have old IndexedDB or cache state. Do not compare a Lighthouse score from `npm run dev` with a production score.

## Validation performed for this archive

- Frontend JS/JSX syntax parsed successfully.
- Backend JavaScript syntax checks passed.
- All CSS files parsed successfully.
- Package and Postman JSON files parsed successfully.
- Local JS/JSX import paths resolved.

A production Vite build could not be executed in the work environment because npm registry requests failed with DNS resolution errors (`EAI_AGAIN`). Run `npm install` and `npm run build` locally to perform the full dependency-backed build check.

## Environment safety

The archive intentionally does not contain `client/.env` or `server/.env`. Recreate them from the checked-in examples. The original uploaded archive contained environment credentials; rotate those credentials before using them again, especially JWT, database, Stripe and any third-party API credentials.
