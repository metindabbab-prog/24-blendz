/**
 * Swedish phone parsing.
 *
 * Accepts what people actually type — "076 232 7108", "0762327108",
 * "+46 76 232 71 08", "0046-76-2327108" — and normalizes to E.164 for storage.
 * Display always goes back through formatPhoneSv so one canonical format is
 * shown everywhere.
 */

const SWEDEN_CC = '46';

/** National significant number: digits after the country code, no leading zero. */
function toNationalDigits(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  // Letters mean this is not a phone number at all, however it is punctuated.
  if (/\p{L}/u.test(trimmed)) return null;

  const hasPlus = trimmed.startsWith('+');
  // Any separator a person might use — spaces, dashes of every flavour, dots,
  // parens — is simply dropped.
  const digits = trimmed.replace(/\D/gu, '');
  if (digits.length === 0) return null;

  let rest: string;
  if (hasPlus) {
    if (!digits.startsWith(SWEDEN_CC)) return null; // Swedish numbers only.
    rest = digits.slice(SWEDEN_CC.length);
  } else if (digits.startsWith(`00${SWEDEN_CC}`)) {
    rest = digits.slice(2 + SWEDEN_CC.length);
  } else if (digits.startsWith('0')) {
    rest = digits.slice(1);
  } else if (digits.startsWith(SWEDEN_CC) && digits.length >= 10) {
    // Bare "46..." — read as a country code only when it is long enough to be one.
    rest = digits.slice(SWEDEN_CC.length);
  } else {
    return null;
  }

  // A trunk zero can survive an international prefix ("+46 076 ..."). Drop it.
  rest = rest.replace(/^0+/, '');
  // Swedish national numbers run 7–13 digits.
  if (rest.length < 7 || rest.length > 13) return null;
  return rest;
}

/** Returns E.164 (+46...) or null when the input is not a usable Swedish number. */
export function normalizePhone(raw: string): string | null {
  const national = toNationalDigits(raw);
  return national ? `+${SWEDEN_CC}${national}` : null;
}

export function isValidPhone(raw: string): boolean {
  return normalizePhone(raw) !== null;
}

/** Is this a Swedish mobile number (07x)? Used only to pick a display grouping. */
export function isMobile(raw: string): boolean {
  const national = toNationalDigits(raw);
  return national !== null && national.startsWith('7') && national.length === 9;
}

/**
 * Canonical display format. Mobiles render as "076 232 7108"; anything else
 * falls back to a readable 0-prefixed grouping.
 */
export function formatPhoneSv(raw: string): string {
  const national = toNationalDigits(raw);
  if (!national) return raw;

  if (national.startsWith('7') && national.length === 9) {
    return `0${national.slice(0, 2)} ${national.slice(2, 5)} ${national.slice(5)}`;
  }

  const withZero = `0${national}`;
  const areaLength = withZero.length > 9 ? 4 : 3;
  const area = withZero.slice(0, areaLength);
  const body = withZero.slice(areaLength);
  const grouped = body.replace(/(\d{3})(?=\d)/g, '$1 ');
  return `${area} ${grouped}`.trim();
}

/** tel: href for a stored or raw number. */
export function telHref(raw: string): string {
  return `tel:${normalizePhone(raw) ?? raw}`;
}
