# 24 BLENDZ

Booking site for 24 BLENDZ — barber at Hårstudio Salong in Lidköping.
One service, one price, real availability, no double bookings.

| | |
|---|---|
| Service | Klippning, 30 min, 100 SEK |
| Hours | Mon–Fri 16:00–22:00, closed weekends |
| Timezone | Europe/Stockholm |
| Stack | Next.js 16 (App Router) · React 19 · TypeScript · Tailwind v4 · PostgreSQL · Motion |

---

## Quick start

```bash
npm install
cp .env.example .env.local
npm run admin:hash -- "choose-a-real-password"
```

Paste the printed `ADMIN_PASSWORD_HASH=...` line into `.env.local`, then generate a session secret:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Put that in `SESSION_SECRET`, then:

```bash
npm run dev
```

The site runs at http://localhost:4321 and the dashboard at http://localhost:4321/admin.
The database file is created automatically on first request.

---

## The logo

The site reads the official 24 BLENDZ mark from the `public/` folder. Save it as
one of these, and every logo slot — header, hero, footer, booking summary,
confirmation, favicon, social card — picks it up with no code change:

```
public/logo.png     (or logo.svg, logo.webp, logo.jpg)
```

Until that file exists, a neutral placeholder mark is used
(`public/logo-placeholder.svg`). It is deliberately generic: the real wordmark is
never redrawn or re-typeset. Resolution happens in
[`src/lib/brand-asset.ts`](src/lib/brand-asset.ts), which also reports
`isPlaceholder` so nothing has to pretend the real mark is in place.

For the sharpest result use a square PNG at 512×512 or larger, with a
transparent background.

---

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Development server on port 4321 |
| `npm run build` | Production build |
| `npm start` | Serve the production build |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm test` | Unit and integration tests (Vitest) |
| `npm run verify` | typecheck → lint → test → build, in order |
| `npm run admin:hash -- "password"` | Print an `ADMIN_PASSWORD_HASH` line |

End-to-end checks run against a *running* server:

```bash
E2E_ADMIN_PASSWORD="your-password" node scripts/e2e.mjs http://localhost:4321
```

They cover the whole HTTP surface — availability, booking, a 12-way concurrent
race for one slot, price tampering, validation, the ICS file, admin
authorization, blocking, schedule editing, security headers and rate limiting.

---

## Environment

| Variable | Required | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | for production | Canonical URL, Open Graph, structured data |
| `DATABASE_URL` | **yes** | PostgreSQL connection string. The app refuses to start without it |
| `DATABASE_POOL_MAX` | no | Connections per instance. Default 1, which is what serverless wants |
| `TRUSTED_PROXY_HOPS` | in production | How many proxies sit in front and append to `x-forwarded-for`. **Default 0** |
| `ADMIN_EMAIL` | for the dashboard | The only address allowed to sign in |
| `ADMIN_PASSWORD_HASH` | for the dashboard | scrypt hash from `npm run admin:hash` |
| `SESSION_SECRET` | for the dashboard | HMAC key for the session cookie, 16+ characters |

Without the three admin variables the public site works normally and the
dashboard shows a "not configured" notice instead of a login form. It never
falls back to a default password.

> **Set `TRUSTED_PROXY_HOPS` to the real number of proxies.** `x-forwarded-for`
> is written by whoever sends the request, so trusting it blindly lets anyone
> reset their own rate limit by inventing an address — an audit walked straight
> through the booking limit that way. At the default of `0` the header is
> ignored entirely and every caller shares one deliberately generous bucket;
> set it to `1` behind a single reverse proxy to get per-address limits. Too
> high is a bypass, too low is a shared bucket.

> **The hash uses colons, not dollar signs.** Next.js runs `.env` files through
> variable expansion, so a `$` inside a value is read as a variable reference and
> silently eats the rest of the string. `ADMIN_PASSWORD_HASH` is
> `scrypt:<salt>:<hash>` for that reason, and the server refuses a malformed hash
> with a clear log line rather than a confusing "wrong password".

---

## Configuration

**Every business rule lives in [`src/config/business.ts`](src/config/business.ts).**
Nothing is duplicated elsewhere — change it there and it changes everywhere.

```ts
SERVICE.durationMinutes   // 30 — reshapes every slot in the app
SERVICE.priceSek          // 100 — the server-enforced price
MINIMUM_LEAD_MINUTES      // 30 — how soon a customer may book
BOOKING_WINDOW_DAYS       // 60 — how far ahead the calendar opens
DEFAULT_SCHEDULE          // seeds the schedule table on first run
AUTO_CONFIRM_BOOKINGS     // true — set false to require manual confirmation
BUSINESS                  // name, phone, email, venue, city, landmark
```

### Schedule

`DEFAULT_SCHEDULE` seeds the database the first time it is created. After that
the schedule lives in the `schedule` table and the barber edits it from the
dashboard — no code change, no redeploy. Editing hours never touches bookings
that already exist.

---

## How the booking engine works

The frontend never decides what is bookable. It renders what the server
returned, and the server re-checks everything again inside the transaction that
creates the booking.

```
GET /api/availability/calendar   which days have any free slots
GET /api/availability?date=...   the slots on one day
POST /api/bookings               create exactly one booking
```

[`src/lib/availability.ts`](src/lib/availability.ts) holds the rules as pure
functions — schedule, existing bookings, blocked periods, lead time and the
current wall clock all come in as arguments. That is what makes closing time,
DST and fully booked days directly testable.

### No double bookings

Three independent layers, described in
[`src/lib/bookings.ts`](src/lib/bookings.ts):

1. **`pg_advisory_xact_lock` on the slot** — taken before availability is read
   and held to the end of the transaction, so two concurrent requests for the
   same slot are serialized rather than interleaved. Requests for *different*
   slots do not wait on each other.
2. **A re-check inside the transaction** — the client's view of what was free is
   never trusted.
3. **A partial `UNIQUE` index on `(date, start_time)`** — PostgreSQL itself
   refuses a second active booking on the same slot, even if the first two
   layers were somehow bypassed. A unit test writes a row straight past the
   application to prove the index, not the code, is what stops it.

The e2e suite fires twelve simultaneous requests at one slot and asserts that
exactly one gets a `201` and eleven get a `409`.

### Price

`createBooking` reads the price from `SERVICE.priceSek` on the server. The
request schema has no price field, and `z.object` drops unknown keys, so a
payload carrying `priceSek: 1` is accepted as a booking and stored at 100 kr.

### Time

All wall-clock ↔ instant conversion goes through
[`src/lib/time.ts`](src/lib/time.ts), built on `Intl` with no date library.
Both 2026 DST transitions are covered by tests. Bookings store the local date
and time *and* the resolved UTC instants, so the calendar file is correct in any
viewer's timezone.

---

## Design system

Everything visual is defined once, in
[`src/app/globals.css`](src/app/globals.css) (tokens and component classes) and
[`src/lib/motion.ts`](src/lib/motion.ts) (timings and easings, mirroring the CSS
tokens). A component may compose those; it may not invent a colour, a duration
or a z-index of its own.

**Colour.** Near-black through graphite, warm bone for text, and brass as the
single accent. Brass marks exactly three things — the price, the selected time,
and brand linework — so it stays meaningful. Every pair used for text clears
WCAG AA on the dark ground, most of it AAA.

**Type.** Oswald for display, Inter for everything else, both self-hosted as
single variable files. The display face is condensed, uppercase and tightly
tracked; body text is set at a comfortable measure. The distance between the
two is the personality.

The hero headline is sized in container units (`cqi`), not viewport units,
because it shares its row with the availability panel — a viewport-relative
size does not know that, and overflows into the mask at wide screens.

**Geometry.** The barber pole's -45° is the brand's one angle. It appears as
section rules (`.pole-rule`), the wipe that sweeps a time slot on hover, and
the skeleton shimmer — and nowhere else does a stray diagonal show up.

**Texture.** One: a halftone dot field, the printing technique behind manga and
streetwear graphics, at very low opacity behind key blocks. Never over body
text.

**The number.** The brand name contains a figure, so the figure does the
structural work — an outlined, oversized `24` bleeding off the edge of quiet
sections, and the price set as a graphic rather than a data point.

### Rate limiting

Two budgets, because they answer different questions. *Attempts* are wide: a
customer who loses a slot race, mistypes a phone number and tries a closed
Saturday has made three attempts and zero bookings — charging those against the
booking budget locked real people out for ten minutes. *Creations* are tight and
are only spent once a booking actually exists, so a failure never costs the
customer anything. `Retry-After` reports the real remaining window.

### Motion

Four rules, applied everywhere:

1. Transform and opacity only, so animation stays on the compositor.
2. Ease-out entering, ease-in leaving. 110–360 ms for anything interactive.
3. One orchestrated moment per view, not motion on every element.
4. **Animation never gates content.**
5. Hover effects live behind `@media (hover: hover)`, so a tap does not leave a
   phantom hovered slot beside the one actually selected.

That last one is load-bearing. Presence animations only unmount their element
once an exit reports completion, so a dropped frame, a backgrounded tab or an
interrupted transition can leave the previous view on screen forever — a ghost
form under a confirmation, a menu that will not close. So:

- booking steps swap on a React `key` and animate **in** only
- collapsing uses `.collapsible`, a CSS `grid-template-rows: 0fr → 1fr`
- the sticky mobile bar is always mounted and translated out of view, `inert`
  while hidden

Only four animations loop, and each of them means something: the information
ticker, the live-availability pip, the loading shimmer, and the busy spinner.
All four run on `transform`/`opacity` only. `prefers-reduced-motion` stops the
first three; the spinner slows down instead of freezing, because a busy
indicator that stops moving stops communicating.

Each button rank has its own physics — the primary lifts and settles, the
secondary only shifts colour, and the quiet rank behaves like the text link it
is. The one overshoot curve in the system (`--ease-snap`) is spent in exactly
one place: a time slot locking in.

### When the motion layer never arrives

Reveals render as `opacity: 0` in the server HTML, so two things force them
visible: a `<noscript>` rule for a visitor with JavaScript off, and a CSS
animation that resolves everything to `opacity: 1` about two seconds after load
for the case where JavaScript runs but the motion layer never hydrates — a
chunk that 404s, a CSP block, an error thrown during hydration. Without the
second one, that failure left a hero above a blank scroll.

Either way the price, the hours, the location and a phone number are readable.
The booking flow itself is client-side by nature.

---

## The booking URL

The flow's state lives in the query string, parsed by the same module on both
sides ([`src/lib/booking-flow.ts`](src/lib/booking-flow.ts)):

```
/?steg=time&datum=2026-08-31
/?steg=details&datum=2026-08-31&tid=18:00
```

This gives four things at once: Back and Forward walk the flow instead of
leaving the page, a half-finished booking survives a refresh, a link to a
particular day can be shared, and there is one source of truth so nothing can
desync.

The server parses it too, so a shared link renders on the right step at first
paint rather than flashing the calendar during hydration. A step is never
honoured beyond what its selection supports — a link asking for the form
without a time lands on that day's time list, not back at the calendar.

---

## Admin dashboard

`/admin` — sign in with `ADMIN_EMAIL` and the password behind `ADMIN_PASSWORD_HASH`.

- **Idag** — the day as a timeline: every slot is a booking, a block, or free.
  Confirm, complete, mark no-show, cancel, or block a slot straight from the row.
- **Vecka / Kommande / Klara / Avbokade** — booking lists.
- **Blockera en period** — block an arbitrary range. Blocked time disappears
  from customer availability immediately. Blocking over an active booking is
  refused: cancel the booking first, deliberately.
- **Ändra öppettider** — edit the weekly schedule.

Sessions are stateless: a signed, expiring (12 h) token in an httpOnly,
SameSite=Lax cookie, `Secure` in production. The password is stored only as an
scrypt hash. Login is rate limited to 6 attempts per 15 minutes per address, and
a wrong email and a wrong password return the same message.

The dashboard is built for a phone first — large tap targets, one tab row, and
today's timeline as the landing view.

---

## Notifications

No email or SMS provider is configured, so **the app never claims a message was
sent.** `POST /api/bookings` returns `notifications: { email: 'NOT_CONFIGURED' }`
and the confirmation screen simply does not mention email.

To add a provider, implement `getEmailTransport` in
[`src/lib/notifications.ts`](src/lib/notifications.ts). Nothing else needs to
change — a failed send is caught and never fails the booking.

---

## Deployment

State lives in PostgreSQL, so the app runs anywhere — including serverless.
[`netlify.toml`](netlify.toml) configures the Netlify deploy.

### Netlify

**A drag-and-drop upload of `.next` will not work.** 15 of the 17 routes are
dynamic and need a server; only a build run *by Netlify* turns them into
Functions. Deploy from Git, or with the CLI:

```bash
netlify deploy --build --prod
```

**Where `DATABASE_URL` goes:** Netlify dashboard → your site →
**Site configuration** → **Environment variables** → **Add a variable** →
key `DATABASE_URL`, value your connection string, scope *All scopes*,
deploy context *All*. Then **Deploys → Trigger deploy → Clear cache and deploy
site** — Functions read the variable at cold start, so an existing deploy will
not pick it up on its own.

Add `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH`, `SESSION_SECRET` the same way, and set
`TRUSTED_PROXY_HOPS=1` (Netlify is one proxy in front of the Function).

Any managed Postgres works. Use the provider's **pooled** connection string:
each concurrent Function instance opens its own connection, and `sslmode=require`
is expected by most hosts.

### Anywhere else

```bash
npm ci
npm run build
npm start      # or: next start -p $PORT
```

The schema is created on first use; nothing to run by hand. Back up the
database — it is the booking record.

One thing still does not survive horizontal scaling:
[`src/lib/rate-limit.ts`](src/lib/rate-limit.ts) keeps its counters in process
memory, so several instances mean several independent budgets. The limits are
set generously enough that this degrades gracefully, and the file says so.

---

## What is deliberately not here

No testimonials, ratings, reviews, awards, customer counts or opening hours
other than the configured ones. **No street address** — none has been verified
for this business, so the site, the structured data and the calendar file all
say `Hårstudio Salong, Lidköping, nära ICA Maggan` and nothing more. If an exact
address is confirmed later, add it to `BUSINESS` in `src/config/business.ts` and
it will appear everywhere at once.

---

## Layout

```
src/
  config/business.ts        every business rule, in one file
  lib/
    time.ts                 timezone-safe date/time, Intl only
    availability.ts         the pure availability engine
    availability-service.ts database-backed wrapper around it
    db.ts                   Postgres pool, schema, the unique index, slot locking
    bookings.ts             reads and the atomic create
    blocks.ts               blocked periods
    schedule.ts             weekly opening hours
    auth.ts                 scrypt hashing, signed sessions
    validation.ts           Zod schemas for every request
    phone.ts                Swedish phone parsing and formatting
    ics.ts                  calendar export
    errors.ts               typed errors with Swedish messages
    booking-flow.ts         the URL contract, shared by server and client
    board.ts                data for the hero availability board
    motion.ts               durations and easings, mirroring the CSS tokens
  app/
    page.tsx                the customer site
    admin/                  dashboard and login
    api/                    availability, bookings, admin
  components/
    site/                   header, hero, service, location, FAQ, footer
    booking/                the booking flow
    admin/                  dashboard, block form, schedule editor
    ui/                     logo, reveals, ticker, numeral, auto-height
  tests/                    Vitest suites
scripts/
  hash-password.mjs         generates ADMIN_PASSWORD_HASH
  e2e.mjs                   HTTP checks against a running server
```
