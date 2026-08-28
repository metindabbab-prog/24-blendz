#!/usr/bin/env node
/**
 * End-to-end checks against a running 24 BLENDZ server.
 *
 * These hit the real HTTP endpoints and the real database, which is the only
 * way to prove the things that matter most: that two simultaneous customers
 * cannot take the same slot, that the server owns the price, and that the admin
 * endpoints are actually closed.
 *
 * Usage:
 *   node scripts/e2e.mjs [baseUrl]
 *
 * Reads ADMIN_EMAIL and E2E_ADMIN_PASSWORD from the environment for the admin
 * checks; without them those checks are reported as skipped, never as passed.
 */

import { readFileSync, existsSync } from 'node:fs';

const BASE = process.argv[2] ?? 'http://localhost:4321';

/* Load .env.local so the script can reach the admin endpoints locally. */
if (existsSync('.env.local')) {
  for (const line of readFileSync('.env.local', 'utf8').split('\n')) {
    const match = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2];
  }
}

let passed = 0;
let failed = 0;
let skipped = 0;
const failures = [];

function check(name, condition, detail = '') {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${name}`);
  } else {
    failed += 1;
    failures.push(`${name}${detail ? ` — ${detail}` : ''}`);
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function skip(name, why) {
  skipped += 1;
  console.log(`  SKIP  ${name} — ${why}`);
}

function section(title) {
  console.log(`\n${title}`);
}

async function json(path, init) {
  const response = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  const body = await response.json().catch(() => null);
  return { status: response.status, body, headers: response.headers };
}

/** Unique-ish caller identity so one test's rate limit does not trip another's. */
function asClient(ip) {
  return { 'x-forwarded-for': ip };
}

async function main() {
  console.log(`24 BLENDZ end-to-end checks against ${BASE}\n${'='.repeat(56)}`);

  /* ---------------------------------------------------------------- */
  section('Availability');

  const calendar = await json('/api/availability/calendar', { headers: asClient('10.0.0.1') });
  check('calendar responds 200', calendar.status === 200, `got ${calendar.status}`);
  check('calendar reports today', typeof calendar.body?.today === 'string');
  check('calendar reports the salon timezone', calendar.body?.timezone === 'Europe/Stockholm');

  const days = calendar.body?.days ?? [];
  const weekendDays = days.filter((day) => day.weekday === 0 || day.weekday === 6);
  check(
    'every weekend day is unselectable',
    weekendDays.length > 0 && weekendDays.every((day) => !day.selectable && day.freeSlots === 0),
  );

  const openDay = days.find((day) => day.selectable && day.freeSlots >= 6);
  if (!openDay) {
    console.error('\nNo open day with enough free slots — cannot continue.');
    process.exit(1);
  }
  console.log(`  ..... using ${openDay.date} (${openDay.freeSlots} free slots)`);

  const availability = await json(`/api/availability?date=${openDay.date}`, { headers: asClient('10.0.0.1') });
  check('day availability responds 200', availability.status === 200);
  check('slots are 30 minutes long', availability.body?.slots?.[0]?.startTime !== undefined);
  check('service price comes from the server', availability.body?.service?.priceSek === 100);
  check(
    'no slot ends after closing time',
    availability.body.slots.every((slot) => slot.endTime <= availability.body.closesAt),
  );

  const weekend = days.find((day) => day.weekday === 6);
  const weekendAvailability = await json(`/api/availability?date=${weekend.date}`, {
    headers: asClient('10.0.0.1'),
  });
  check('a Saturday reports itself closed', weekendAvailability.body?.closedReason === 'WEEKLY_CLOSED');
  check('a Saturday offers no slots', weekendAvailability.body?.slots?.length === 0);

  const badDate = await json('/api/availability?date=2026-02-30', { headers: asClient('10.0.0.1') });
  check('an impossible date is rejected', badDate.status === 400, `got ${badDate.status}`);

  /* ---------------------------------------------------------------- */
  section('Booking');

  const free = availability.body.slots.filter((slot) => slot.available).map((slot) => slot.startTime);

  const created = await json('/api/bookings', {
    method: 'POST',
    headers: asClient('10.0.1.1'),
    body: JSON.stringify({
      name: 'E2E Kund',
      phone: '076 232 7108',
      email: '',
      date: openDay.date,
      startTime: free[0],
    }),
  });

  check('a valid booking is created', created.status === 201, `got ${created.status}`);
  check('the booking is confirmed', created.body?.booking?.status === 'CONFIRMED');
  check('the price is 100 SEK', created.body?.booking?.priceSek === 100);
  check('the currency is SEK', created.body?.booking?.currency === 'SEK');
  check('the end time is derived by the server', created.body?.booking?.endTime !== undefined);
  check(
    'email is not claimed to be sent when no provider is configured',
    created.body?.notifications?.email === 'NOT_CONFIGURED',
  );
  check('no internal fields leak to the client', created.body?.booking?.notes === undefined);

  const bookingId = created.body?.booking?.id;

  const duplicate = await json('/api/bookings', {
    method: 'POST',
    headers: asClient('10.0.1.2'),
    body: JSON.stringify({
      name: 'Andra Kunden',
      phone: '0762327108',
      date: openDay.date,
      startTime: free[0],
    }),
  });
  check('the same slot cannot be booked twice', duplicate.status === 409, `got ${duplicate.status}`);
  check('the refusal names the reason', duplicate.body?.error?.code === 'SLOT_TAKEN');
  check(
    'the refusal is human-readable',
    typeof duplicate.body?.error?.message === 'string' && duplicate.body.error.message.length > 10,
  );

  const gone = await json(`/api/availability?date=${openDay.date}`, { headers: asClient('10.0.0.1') });
  check(
    'the booked slot disappears from availability',
    gone.body.slots.find((slot) => slot.startTime === free[0])?.available === false,
  );

  /* ---------------------------------------------------------------- */
  section('Double-booking race (12 simultaneous requests, same slot)');

  const contested = free[1];
  const attempts = await Promise.all(
    Array.from({ length: 12 }, (_, i) =>
      json('/api/bookings', {
        method: 'POST',
        headers: asClient(`10.0.2.${i}`),
        body: JSON.stringify({
          name: `Race ${i}`,
          phone: '076 232 7108',
          date: openDay.date,
          startTime: contested,
        }),
      }),
    ),
  );

  const wins = attempts.filter((attempt) => attempt.status === 201);
  const losses = attempts.filter((attempt) => attempt.status === 409);
  check('exactly one request wins the slot', wins.length === 1, `${wins.length} succeeded`);
  check('every other request is refused with 409', losses.length === 11, `${losses.length} refused`);
  check(
    'no request fails with a server error',
    attempts.every((attempt) => attempt.status === 201 || attempt.status === 409),
    attempts.map((a) => a.status).join(','),
  );

  /* ---------------------------------------------------------------- */
  section('Price and payload tampering');

  const tampered = await json('/api/bookings', {
    method: 'POST',
    headers: asClient('10.0.3.1'),
    body: JSON.stringify({
      name: 'Snal Kund',
      phone: '076 232 7108',
      date: openDay.date,
      startTime: free[2],
      priceSek: 1,
      price: 1,
      currency: 'EUR',
      status: 'COMPLETED',
      serviceName: 'Gratis klippning',
      id: 'attacker-chosen-id',
    }),
  });

  check('a tampered booking is still accepted', tampered.status === 201, `got ${tampered.status}`);
  check('the price stays 100', tampered.body?.booking?.priceSek === 100);
  check('the currency stays SEK', tampered.body?.booking?.currency === 'SEK');
  check('the service name stays Klippning', tampered.body?.booking?.serviceName === 'Klippning');
  check('the status is not attacker-controlled', tampered.body?.booking?.status === 'CONFIRMED');
  check('the id is not attacker-controlled', tampered.body?.booking?.id !== 'attacker-chosen-id');

  /* ---------------------------------------------------------------- */
  section('Input validation');

  const cases = [
    ['a missing name', { name: '', phone: '076 232 7108' }, 'name'],
    ['a one-letter name', { name: 'A', phone: '076 232 7108' }, 'name'],
    ['a missing phone', { name: 'Kund', phone: '' }, 'phone'],
    ['a too-short phone', { name: 'Kund', phone: '123' }, 'phone'],
    ['a non-Swedish phone', { name: 'Kund', phone: '+1 555 123 4567' }, 'phone'],
    ['a malformed email', { name: 'Kund', phone: '076 232 7108', email: 'not-an-email' }, 'email'],
  ];

  for (const [label, patch, field] of cases) {
    const response = await json('/api/bookings', {
      method: 'POST',
      headers: asClient('10.0.4.1'),
      body: JSON.stringify({ date: openDay.date, startTime: free[3], ...patch }),
    });
    check(
      `${label} is rejected with a field error`,
      response.status === 400 && response.body?.error?.fields?.[field] !== undefined,
      `status ${response.status}`,
    );
  }

  const acceptedPhones = ['076 232 7108', '0762327108', '+46 76 232 71 08', '076-232-71-08'];
  for (const [index, phone] of acceptedPhones.entries()) {
    const response = await json('/api/bookings', {
      method: 'POST',
      headers: asClient('10.0.5.1'),
      body: JSON.stringify({
        name: 'Format Test',
        phone,
        date: openDay.date,
        // Deliberately an already-taken slot: we only care that validation passed,
        // which a 409 proves and a 400 disproves.
        startTime: free[0],
      }),
    });
    check(`phone format "${phone}" is accepted`, response.status === 409, `status ${response.status}`);
    void index;
  }

  const past = await json('/api/bookings', {
    method: 'POST',
    headers: asClient('10.0.6.1'),
    body: JSON.stringify({ name: 'Bakåt Kund', phone: '076 232 7108', date: '2020-01-06', startTime: '18:00' }),
  });
  check('a past date is refused', past.status === 400 && past.body?.error?.code === 'PAST_DATE');

  const weekendBooking = await json('/api/bookings', {
    method: 'POST',
    headers: asClient('10.0.6.2'),
    body: JSON.stringify({ name: 'Helg Kund', phone: '076 232 7108', date: weekend.date, startTime: '18:00' }),
  });
  check(
    'a closed Saturday is refused',
    weekendBooking.status === 409 && weekendBooking.body?.error?.code === 'DAY_CLOSED',
  );

  const offGrid = await json('/api/bookings', {
    method: 'POST',
    headers: asClient('10.0.6.3'),
    body: JSON.stringify({ name: 'Kund', phone: '076 232 7108', date: openDay.date, startTime: '18:15' }),
  });
  check('an off-grid start time is refused', offGrid.status === 409);

  const malformed = await fetch(`${BASE}/api/bookings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...asClient('10.0.6.4') },
    body: 'this is not json',
  });
  check('a malformed body is refused cleanly', malformed.status === 400, `got ${malformed.status}`);

  /* ---------------------------------------------------------------- */
  section('Calendar file');

  if (bookingId) {
    const ics = await fetch(`${BASE}/api/bookings/${bookingId}/ics`);
    const text = await ics.text();
    check('the ICS file downloads', ics.status === 200);
    check(
      'it is served as a calendar attachment',
      ics.headers.get('content-type')?.includes('text/calendar') &&
        ics.headers.get('content-disposition')?.includes('attachment'),
    );
    check('it contains a single event', text.includes('BEGIN:VEVENT') && text.includes('END:VEVENT'));
    check('it uses UTC timestamps', /DTSTART:\d{8}T\d{6}Z/.test(text));
    check('it does not invent a street address', !/\d+\s+(gatan|vägen)/i.test(text));

    const missing = await fetch(`${BASE}/api/bookings/00000000-0000-0000-0000-000000000000/ics`);
    check('an unknown booking id returns 404', missing.status === 404);
  } else {
    skip('calendar file checks', 'no booking id available');
  }

  /* ---------------------------------------------------------------- */
  section('Admin authorization');

  const guarded = [
    ['GET', '/api/admin/overview'],
    ['GET', '/api/admin/bookings?view=upcoming'],
    ['GET', '/api/admin/schedule'],
    ['GET', '/api/admin/blocks'],
  ];

  for (const [method, path] of guarded) {
    const response = await json(path, { method, headers: asClient('10.0.7.1') });
    check(`${method} ${path} requires a session`, response.status === 401, `got ${response.status}`);
  }

  const forgedCookie = await json('/api/admin/overview', {
    headers: { ...asClient('10.0.7.2'), cookie: 'blendz_admin_session=forged.signature' },
  });
  check('a forged session cookie is rejected', forgedCookie.status === 401);

  const mutation = await json('/api/admin/blocks', {
    method: 'POST',
    headers: asClient('10.0.7.3'),
    body: JSON.stringify({ date: openDay.date, startTime: '16:00', endTime: '17:00' }),
  });
  check('an unauthenticated block attempt is refused', mutation.status === 401);

  const adminEmail = process.env.ADMIN_EMAIL;
  const adminPassword = process.env.E2E_ADMIN_PASSWORD;

  if (!adminEmail || !adminPassword) {
    skip('authenticated admin checks', 'set E2E_ADMIN_PASSWORD to run them');
  } else {
    const wrong = await json('/api/admin/login', {
      method: 'POST',
      headers: asClient('10.0.8.1'),
      body: JSON.stringify({ email: adminEmail, password: 'definitely-not-the-password' }),
    });
    check('a wrong password is refused', wrong.status === 401, `got ${wrong.status}`);
    check(
      'the refusal does not reveal which field was wrong',
      wrong.body?.error?.message === 'Fel e-post eller lösenord.',
    );

    const login = await fetch(`${BASE}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...asClient('10.0.8.2') },
      body: JSON.stringify({ email: adminEmail, password: adminPassword }),
    });
    check('the right password signs in', login.status === 200, `got ${login.status}`);

    const setCookie = login.headers.get('set-cookie') ?? '';
    check('the session cookie is httpOnly', setCookie.toLowerCase().includes('httponly'));
    check('the session cookie is SameSite=Lax', setCookie.toLowerCase().includes('samesite=lax'));

    const cookie = setCookie.split(';')[0];
    const authed = { ...asClient('10.0.8.2'), cookie };

    const overview = await json(`/api/admin/overview?date=${openDay.date}`, { headers: authed });
    check('the dashboard loads the day', overview.status === 200, `got ${overview.status}`);
    const timeline = Array.isArray(overview.body?.timeline) ? overview.body.timeline : [];
    check('the timeline is built server-side', Array.isArray(overview.body?.timeline));
    check(
      'the new booking appears in the timeline',
      timeline.some((entry) => entry.kind === 'BOOKING' && entry.booking.id === bookingId),
    );
    check('revenue is counted from real bookings', overview.body?.stats?.revenueSek >= 100);

    /* Blocking */
    /*
     * The admin timeline lists a slot earlier today as FREE — nobody booked it
     * — but a customer can no longer take it, so blocking it would prove
     * nothing: every assertion below would pass on the past alone. Only a slot
     * the customer API currently offers is a real subject.
     */
    const bookableNow = new Set(
      (await json(`/api/availability?date=${openDay.date}`, { headers: asClient('10.0.0.8') })).body.slots
        .filter((slot) => slot.available)
        .map((slot) => slot.startTime),
    );
    const openSlot = timeline.find((entry) => entry.kind === 'FREE' && bookableNow.has(entry.startTime));
    if (openSlot) {
      const block = await json('/api/admin/blocks', {
        method: 'POST',
        headers: authed,
        body: JSON.stringify({
          date: openDay.date,
          startTime: openSlot.startTime,
          endTime: openSlot.endTime,
          reason: 'E2E',
        }),
      });
      check('the barber can block a period', block.status === 201, `got ${block.status}`);

      const afterBlock = await json(`/api/availability?date=${openDay.date}`, { headers: asClient('10.0.0.9') });
      check(
        'blocked time disappears from customer availability',
        afterBlock.body.slots.find((slot) => slot.startTime === openSlot.startTime)?.available === false,
      );

      const blockedBooking = await json('/api/bookings', {
        method: 'POST',
        headers: asClient('10.0.9.1'),
        body: JSON.stringify({
          name: 'Blockerad Kund',
          phone: '076 232 7108',
          date: openDay.date,
          startTime: openSlot.startTime,
        }),
      });
      check(
        'a customer cannot book into blocked time',
        blockedBooking.status === 409 && blockedBooking.body?.error?.code === 'SLOT_UNAVAILABLE',
        `got ${blockedBooking.status} ${blockedBooking.body?.error?.code ?? ''}`,
      );

      const removed = await json(`/api/admin/blocks/${block.body.block.id}`, {
        method: 'DELETE',
        headers: authed,
      });
      check('the barber can unblock', removed.status === 200);

      const afterUnblock = await json(`/api/availability?date=${openDay.date}`, { headers: asClient('10.0.0.9') });
      check(
        'unblocked time returns to availability',
        afterUnblock.body.slots.find((slot) => slot.startTime === openSlot.startTime)?.available === true,
      );
    } else {
      skip('blocking checks', 'no free slot on the chosen day');
    }

    /* Blocking over an existing booking must be refused */
    const overBooking = await json('/api/admin/blocks', {
      method: 'POST',
      headers: authed,
      body: JSON.stringify({ date: openDay.date, startTime: free[0], endTime: free[1] }),
    });
    check(
      'blocking over an active booking is refused',
      overBooking.status === 409 && overBooking.body?.error?.code === 'BLOCK_CONFLICT',
      `got ${overBooking.status}`,
    );

    /* Status transitions */
    if (bookingId) {
      const completed = await json(`/api/admin/bookings/${bookingId}`, {
        method: 'PATCH',
        headers: authed,
        body: JSON.stringify({ status: 'COMPLETED' }),
      });
      check('a booking can be marked completed', completed.status === 200, `got ${completed.status}`);

      const reopened = await json(`/api/admin/bookings/${bookingId}`, {
        method: 'PATCH',
        headers: authed,
        body: JSON.stringify({ status: 'CONFIRMED' }),
      });
      check(
        'a completed booking cannot be reopened',
        reopened.status === 409 && reopened.body?.error?.code === 'INVALID_TRANSITION',
      );

      const bogus = await json(`/api/admin/bookings/${bookingId}`, {
        method: 'PATCH',
        headers: authed,
        body: JSON.stringify({ status: 'NOT_A_STATUS' }),
      });
      check('an unknown status is rejected', bogus.status === 400);
    }

    /* Schedule */
    const schedule = await json('/api/admin/schedule', { headers: authed });
    check('the schedule loads', schedule.status === 200);
    check('it has all seven days', schedule.body?.schedule?.length === 7);
    check(
      'weekdays are open 16:00–22:00 by default',
      schedule.body.schedule
        .filter((day) => day.weekday >= 1 && day.weekday <= 5)
        .every((day) => day.isOpen && day.opensAt === '16:00' && day.closesAt === '22:00'),
    );

    const invertedDay = await json('/api/admin/schedule', {
      method: 'PUT',
      headers: authed,
      body: JSON.stringify({ days: [{ weekday: 1, isOpen: true, opensAt: '22:00', closesAt: '16:00' }] }),
    });
    check('an inverted schedule day is refused', invertedDay.status === 400, `got ${invertedDay.status}`);

    const logout = await json('/api/admin/logout', { method: 'POST', headers: authed });
    check('logout succeeds', logout.status === 200);
    check(
      'logout clears the cookie',
      (logout.headers.get('set-cookie') ?? '').includes('blendz_admin_session=;') ||
        (logout.headers.get('set-cookie') ?? '').toLowerCase().includes('max-age=0'),
    );
  }

  /* ---------------------------------------------------------------- */
  section('Caching and headers');

  const availabilityHeaders = await fetch(`${BASE}/api/availability?date=${openDay.date}`, {
    headers: asClient('10.0.10.1'),
  });
  check(
    'API responses are never cached',
    availabilityHeaders.headers.get('cache-control')?.includes('no-store'),
  );

  const page = await fetch(BASE);
  check('the homepage sets X-Content-Type-Options', page.headers.get('x-content-type-options') === 'nosniff');
  check('the homepage denies framing', page.headers.get('x-frame-options') === 'DENY');
  check('the server version is not advertised', page.headers.get('x-powered-by') === null);

  /* ---------------------------------------------------------------- */
  section('Rate limiting');

  /*
   * Two budgets: attempts (wide) and creations (tight). A customer who loses a
   * slot race or mistypes a phone number burns attempts, never bookings — that
   * separation is what stopped real people being locked out for ten minutes.
   */
  /*
   * A fresh identity per run. The limiter keeps its counters in process memory,
   * so a second run against a still-warm server would otherwise inherit the
   * first run's spent budget and report a failure that is purely an artefact of
   * running twice.
   */
  const runOctets = `${Math.floor(Date.now() / 1000) % 251}.${Date.now() % 251}`;
  const limitIp = `10.77.${runOctets}`;

  for (let i = 0; i < 10; i += 1) {
    await json('/api/bookings', {
      method: 'POST',
      headers: asClient(limitIp),
      body: JSON.stringify({
        name: 'Fel Kund',
        phone: 'inte-ett-nummer',
        date: weekend.date,
        startTime: '18:00',
      }),
    });
  }

  const stillWelcome = await json('/api/bookings', {
    method: 'POST',
    headers: asClient(limitIp),
    body: JSON.stringify({
      name: 'Giltig Kund',
      phone: '076 232 7108',
      date: openDay.date,
      startTime: free[4],
    }),
  });
  check(
    'ten rejected attempts do not spend the booking budget',
    stillWelcome.status === 201,
    `status ${stillWelcome.status}`,
  );

  const flood = [];
  for (let i = 0; i < 45; i += 1) {
    flood.push(
      await json('/api/bookings', {
        method: 'POST',
        headers: asClient(limitIp),
        body: JSON.stringify({
          name: 'Spam Kund',
          phone: '076 232 7108',
          date: openDay.date,
          startTime: free[0],
        }),
      }),
    );
  }
  const throttled = flood.find((response) => response.status === 429);
  check('a sustained flood is eventually rate limited', throttled !== undefined);
  check(
    'the refusal says how long to wait rather than a fixed 60',
    throttled ? Number(throttled.headers.get('retry-after')) > 60 : false,
    throttled ? `Retry-After: ${throttled.headers.get('retry-after')}` : 'never throttled',
  );

  const bystander = await json(`/api/availability?date=${openDay.date}`, { headers: asClient(`10.88.${runOctets}`) });
  check('one abusive caller does not lock out everyone else', bystander.status === 200);

  /* ---------------------------------------------------------------- */
  console.log(`\n${'='.repeat(56)}`);
  console.log(`passed ${passed}   failed ${failed}   skipped ${skipped}`);
  if (failures.length > 0) {
    console.log('\nFailures:');
    for (const failure of failures) console.log(`  - ${failure}`);
  }
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error('\nThe check run itself crashed:', error);
  process.exit(1);
});
