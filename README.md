# Presuu

**Mobile-first quotes for freelancers and *autónomos* in Spain — create a clean quote in ~30 seconds, send it on WhatsApp, get 1-tap acceptance, and track payments.**

[presuu.es](https://presuu.es) (ES) · [presuu.es/en](https://presuu.es/en) (EN) · [presuu.es/fr](https://presuu.es/fr) (FR)

> **ES:** Presupuestos rápidos desde el móvil para autónomos en España, enviados por WhatsApp y aceptados en un toque. Datos alojados en la UE · Sin cookies de rastreo ni pop-ups.
>
> **FR:** Devis rapides sur mobile pour les indépendants (*autónomos*) en Espagne, envoyés sur WhatsApp et acceptés en un tap. Données hébergées dans l’UE · Sans cookies de suivi ni pop-ups.

Built and operated by **Aurélien Grare** (solo founder). This repository is a public architecture and engineering write-up; the production application repository remains private.

---

## What Presuu Is (and Is Not)

Many independent workers in Spain (*autónomos* and freelancers) still send quotes as plain WhatsApp messages or cobbled-together PDFs, then lose track of who accepted and who paid.

Presuu focuses on that pre-invoicing loop:

- **Create a quote (*presupuesto* / *devis*) in ~30 seconds** from a mobile-first PWA.
- **Share via WhatsApp** with a client link for **1-tap acceptance** and client-side PDF export.
- **Track payments** across Bizum, cash, and bank transfer, issuing clean **payment receipts**.
- **Pricing model:** Freemium (free up to 3 quotes/month) plus a one-time **lifetime Pro** licence (launch price 59 € TTC for the initial batch of 50 licences, then 89 € TTC) — no monthly subscription.

**What it is not:** Presuu is **not** a tax invoicing or accounting tool, and it is **not** a VeriFactu system. Every document it generates is a quote (*presupuesto*) or a payment receipt (*recibo*), never a *factura*.

---

## Public Landing Pages

Captured from the live public marketing pages on **29 Nov 2026** (no authenticated app screens are included here).

| Spanish (`presuu.es/`) | English (`presuu.es/en`) |
| --- | --- |
| ![Presuu Spanish landing page (desktop)](docs/screenshots/landing-es-desktop.png) | ![Presuu English landing page (desktop)](docs/screenshots/landing-en-desktop.png) |

<details>
<summary>Mobile view (<code>presuu.es/</code> — captured 29 Nov 2026)</summary>

<p align="center">
  <img src="docs/screenshots/landing-es-mobile.png" alt="Presuu Spanish landing page (mobile)" width="360" />
</p>

</details>

---

## Architecture Overview

Presuu runs as a single Cloudflare Worker serving both the API (Hono) and the compiled SPA via Workers Static Assets. Canonical traffic lives on `https://presuu.es`; `presuu.app` and `www` hosts redirect to the apex `.es` domain.

```mermaid
flowchart LR
    User["User / Mobile PWA (React 18 + Vite 6)"] --> Worker["Cloudflare Worker (Hono) + Workers Static Assets"]

    Worker --> D1["Cloudflare D1 (SQLite at the edge)"]
    Worker --> R2["Cloudflare R2 (EU jurisdiction, logos)"]
    Worker --> Resend["Resend (eu-west-1, OTP & magic-link email)"]
    Worker --> PostHog["PostHog EU (via first-party /ingest proxy)"]
    Worker <--> Stripe["Stripe Hosted Checkout + signed webhooks"]

    BetterStack["Better Stack (Uptime monitoring)"] -.->|"HTTP checks"| Worker
```

### Tech Stack

| Layer | Implementation |
| --- | --- |
| **Frontend** | React 18, strict TypeScript, Vite 6, React Router, `vaul` bottom sheets, `lucide-react` |
| **Typography & PDF** | Self-hosted `@fontsource/dm-sans` and `plus-jakarta-sans` (no Google Fonts CDN); lazy-loaded `jsPDF` for client-side PDF generation |
| **PWA** | `vite-plugin-pwa` (`standalone`, `start_url: /app`, Workbox); client-side persistence currently uses `localStorage` |
| **Backend & Hosting** | Cloudflare Worker (Hono) + Workers Static Assets, deployed via Wrangler |
| **Data & Storage** | Cloudflare D1 (SQLite at the edge) + EU-jurisdiction Cloudflare R2 for user logos |
| **Authentication** | Passwordless email OTP + magic link via Resend (`eu-west-1`, `hola@presuu.es`) |
| **Billing** | Stripe Hosted Checkout redirect (`checkout.stripe.com`) + Worker-side webhook signature verification |
| **Analytics** | PostHog EU, cookieless, routed through a first-party `/ingest` proxy |
| **Testing** | Vitest (unit/integration) + Playwright (end-to-end) |
| **Observability** | Better Stack external uptime checks + Cloudflare Workers observability |

---

## Privacy, Security, and Product Constraints

**Data hosted in the EU · No tracking cookies or pop-ups.**

Presuu is intentionally built to minimize third-party browser dependencies and keep the Content Security Policy strictly first-party (`script-src 'self'`):

- **Cookieless, first-party analytics:** `posthog-js` is loaded after first paint in a separate chunk excluded from the service-worker precache, and only enabled when a Vite public key is configured. It runs in memory with persistence disabled, no `identify`, no autocapture, no session replay, and `respect_dnt: true`. All requests go through `/ingest` on `presuu.es`, where the Worker allowlists ingest paths, strips `cookie`, `authorization`, `referer`, `origin`, and client IP headers, forces `ip=0`, and drops upstream `Set-Cookie`.
- **Zero third-party payment scripts:** Checkout redirects directly to Stripe Hosted Checkout (`checkout.stripe.com`). Neither `stripe.js` nor `@stripe/stripe-js` is loaded on `presuu.es`.
- **Self-hosted fonts:** Fonts are bundled via `@fontsource` rather than fetched from external CDNs.
- **Indexing hygiene:** Only the public marketing pages (`/`, `/en`, `/fr`) are indexable. Legal pages (`/aviso-legal`, `/privacidad`) are `noindex`, and the app, auth, API, and client quote links are not indexed.
- **Accurate data-residency framing:** Application data and logos are stored in the EU at rest (D1, EU-jurisdiction R2, Resend `eu-west-1`, PostHog EU). Presuu does **not** claim "100% European" or "zero transfers outside Europe": Cloudflare, PostHog, Resend, and Stripe are US-headquartered entities operating under the EU–US Data Privacy Framework, and Cloudflare Workers compute is not EU-locked outside Enterprise plans.

### First-Party `/ingest` Proxy Pattern (Example)

The snippet below illustrates the client initialization pattern used with the first-party `/ingest` proxy (no real key included). A simplified, standalone Worker proxy example is in [docs/posthog-ingest-proxy.example.ts](docs/posthog-ingest-proxy.example.ts).

```ts
posthog.init(import.meta.env.VITE_POSTHOG_KEY, {
  api_host: "/ingest",
  ui_host: "https://eu.posthog.com",
  persistence: "memory",
  disable_persistence: true,
  person_profiles: "identified_only",
  autocapture: false,
  disable_session_recording: true,
  respect_dnt: true,
})
```

---

## How It Is Built

Presuu is built by a solo founder using a structured, multi-model AI workflow inside **T3 Code**, running strictly within included provider usage (no paid overage):

- **Default feature work:** Antigravity Gemini 4 Neon (medium)
- **Architecture & implementation plans:** Kiro Claude Opus 5.5 (high)
- **Volume work, refactors, tests, and exploration:** GLM 5.4 (high)
- **Hard bugs:** Kiro Claude Sonnet 5.5 (high)
- **French & Spanish copy:** Mistral
- **Cross-model PR review:** Every PR is reviewed by a different model than the author (Mistral Large 4 preferred)

### Engineering Discipline

- **Branch + PR workflow:** All changes go through feature branches and pull requests — no drive-by commits directly to `main`.
- **Explicit production deploys:** Merging to `main` does not auto-deploy. Production releases are triggered explicitly with Wrangler (`npm run deploy`, which runs the build followed by `wrangler deploy`).
- **Verification & monitoring:** Automated Vitest + Playwright e2e checks before release, backed by Better Stack uptime monitoring and Cloudflare Workers observability in production.

---

## What This Repository Is Not

This repository is strictly a **portfolio write-up and architectural overview**:

- No production application source code
- No database schemas, migrations, or business validation rules
- No environment files, API keys, credentials, or infrastructure IDs

The production codebase for Presuu remains private.

## Licence

See [LICENSE](LICENSE). The Presuu product, brand, domain, design assets, and application source code are proprietary and not licensed here.
