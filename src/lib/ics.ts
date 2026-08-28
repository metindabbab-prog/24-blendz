/**
 * iCalendar export for a confirmed booking.
 *
 * Times are emitted as UTC instants (the `Z` form), which every calendar client
 * resolves back to the viewer's own zone without needing a VTIMEZONE block.
 * The stored startUtc/endUtc were derived from Europe/Stockholm wall-clock, so
 * DST is already baked in correctly.
 *
 * Only verified location data is written — venue, city, landmark. No street
 * address is invented.
 */

import { BUSINESS } from '@/config/business';
import { formatPhoneSv } from '@/lib/phone';
import { toIcsUtcStamp } from '@/lib/time';
import type { Booking } from '@/lib/types';

/** RFC 5545 escaping for TEXT values. */
function escapeText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/** RFC 5545 caps lines at 75 octets; continuations start with a single space. */
function foldLine(line: string): string {
  const bytes = Buffer.from(line, 'utf8');
  if (bytes.length <= 75) return line;

  const chunks: string[] = [];
  let current = Buffer.alloc(0);
  for (const char of line) {
    const charBytes = Buffer.from(char, 'utf8');
    const limit = chunks.length === 0 ? 75 : 74; // continuation lines lose one octet to the leading space
    if (current.length + charBytes.length > limit) {
      chunks.push(current.toString('utf8'));
      current = Buffer.alloc(0);
    }
    current = Buffer.concat([current, charBytes]);
  }
  chunks.push(current.toString('utf8'));
  return chunks.map((chunk, i) => (i === 0 ? chunk : ` ${chunk}`)).join('\r\n');
}

export function buildIcs(booking: Booking): string {
  const start = new Date(booking.startUtc);
  const end = new Date(booking.endUtc);
  const stamp = toIcsUtcStamp(new Date(booking.createdAt));

  const location = `${BUSINESS.venue}, ${BUSINESS.city} (${BUSINESS.landmark})`;
  const description = [
    `${booking.serviceName} hos ${BUSINESS.name}.`,
    `Pris: ${booking.priceSek} ${booking.currency}.`,
    `Telefon: ${formatPhoneSv(BUSINESS.phone)}`,
    `Bokningsreferens: ${booking.id}`,
  ].join('\n');

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:-//${BUSINESS.name}//Booking//SV`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${booking.id}@24blendz`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${toIcsUtcStamp(start)}`,
    `DTEND:${toIcsUtcStamp(end)}`,
    `SUMMARY:${escapeText(`${booking.serviceName} — ${BUSINESS.name}`)}`,
    `DESCRIPTION:${escapeText(description)}`,
    `LOCATION:${escapeText(location)}`,
    `STATUS:${booking.status === 'CANCELLED' ? 'CANCELLED' : 'CONFIRMED'}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT60M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeText(`Påminnelse: ${booking.serviceName} hos ${BUSINESS.name}`)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  return `${lines.map(foldLine).join('\r\n')}\r\n`;
}

export function icsFilename(booking: Booking): string {
  return `24-blendz-${booking.date}-${booking.startTime.replace(':', '')}.ics`;
}
