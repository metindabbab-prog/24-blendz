import { describe, expect, it } from 'vitest';
import { formatPhoneSv, isMobile, normalizePhone } from '@/lib/phone';
import { createBookingSchema, createBlockSchema, scheduleUpdateSchema } from '@/lib/validation';

describe('Swedish phone numbers', () => {
  it('normalizes every format the salon actually receives', () => {
    const expected = '+46762327108';
    for (const input of [
      '076 232 7108',
      '0762327108',
      '076-232 71 08',
      '076 - 232 - 7108',
      '+46 76 232 7108',
      '+46762327108',
      '+46 (0)76 232 71 08',
      '0046 76 232 7108',
      '46762327108',
      '  076 232 7108  ',
    ]) {
      expect(normalizePhone(input), input).toBe(expected);
    }
  });

  it('rejects what is not a usable Swedish number', () => {
    for (const input of ['', '   ', '123', '076232', 'abcdefghij', '+1 555 123 4567', '076 232 710 812 345']) {
      expect(normalizePhone(input), input).toBeNull();
    }
  });

  it('renders one canonical display format', () => {
    expect(formatPhoneSv('+46762327108')).toBe('076 232 7108');
    expect(formatPhoneSv('0762327108')).toBe('076 232 7108');
    expect(formatPhoneSv('076-232-71-08')).toBe('076 232 7108');
  });

  it('leaves unparseable input untouched rather than mangling it', () => {
    expect(formatPhoneSv('not a phone')).toBe('not a phone');
  });

  it('recognises mobile numbers', () => {
    expect(isMobile('076 232 7108')).toBe(true);
    expect(isMobile('08 123 456 78')).toBe(false);
  });
});

describe('booking payload validation', () => {
  const valid = {
    name: 'Ali Zakaria',
    phone: '076 232 7108',
    email: '',
    date: '2026-08-31',
    startTime: '18:00',
  };

  it('accepts a complete payload and normalizes the phone number', () => {
    const result = createBookingSchema.safeParse(valid);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.phone).toBe('+46762327108');
      expect(result.data.name).toBe('Ali Zakaria');
    }
  });

  it('treats email as optional', () => {
    expect(createBookingSchema.safeParse({ ...valid, email: '' }).success).toBe(true);
    expect(createBookingSchema.safeParse({ ...valid, email: undefined }).success).toBe(true);
    expect(createBookingSchema.safeParse({ ...valid, email: 'ali@example.com' }).success).toBe(true);
  });

  it('accepts everyday addresses and rejects clearly broken ones', () => {
    for (const email of ['a@b.se', 'first.last+tag@sub.domain.co.uk', 'ali_z@example.com']) {
      expect(createBookingSchema.safeParse({ ...valid, email }).success, email).toBe(true);
    }
    for (const email of ['ali', 'ali@', '@example.com', 'ali@example', 'a b@example.com']) {
      expect(createBookingSchema.safeParse({ ...valid, email }).success, email).toBe(false);
    }
  });

  it('requires a real name', () => {
    expect(createBookingSchema.safeParse({ ...valid, name: 'A' }).success).toBe(false);
    expect(createBookingSchema.safeParse({ ...valid, name: '   ' }).success).toBe(false);
    // Swedish and Arabic names must both pass.
    expect(createBookingSchema.safeParse({ ...valid, name: 'Åsa Öberg' }).success).toBe(true);
    expect(createBookingSchema.safeParse({ ...valid, name: 'علي' }).success).toBe(true);
  });

  it('rejects a bad phone number with a helpful message', () => {
    const result = createBookingSchema.safeParse({ ...valid, phone: '123' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toContain('076 232 7108');
    }
  });

  it('rejects impossible dates and off-format times', () => {
    expect(createBookingSchema.safeParse({ ...valid, date: '2026-02-30' }).success).toBe(false);
    expect(createBookingSchema.safeParse({ ...valid, date: '31-08-2026' }).success).toBe(false);
    expect(createBookingSchema.safeParse({ ...valid, startTime: '25:00' }).success).toBe(false);
    expect(createBookingSchema.safeParse({ ...valid, startTime: '6:00' }).success).toBe(false);
  });

  it('drops fields the client is not allowed to set', () => {
    const result = createBookingSchema.safeParse({
      ...valid,
      priceSek: 1,
      status: 'COMPLETED',
      id: 'chosen-by-attacker',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).not.toHaveProperty('priceSek');
      expect(result.data).not.toHaveProperty('status');
      expect(result.data).not.toHaveProperty('id');
    }
  });
});

describe('admin payload validation', () => {
  it('requires a block to end after it starts', () => {
    expect(
      createBlockSchema.safeParse({ date: '2026-08-31', startTime: '16:00', endTime: '17:00' }).success,
    ).toBe(true);
    expect(
      createBlockSchema.safeParse({ date: '2026-08-31', startTime: '17:00', endTime: '16:00' }).success,
    ).toBe(false);
    expect(
      createBlockSchema.safeParse({ date: '2026-08-31', startTime: '17:00', endTime: '17:00' }).success,
    ).toBe(false);
  });

  it('constrains schedule updates to real weekdays', () => {
    expect(
      scheduleUpdateSchema.safeParse({
        days: [{ weekday: 1, isOpen: true, opensAt: '16:00', closesAt: '22:00' }],
      }).success,
    ).toBe(true);
    expect(
      scheduleUpdateSchema.safeParse({
        days: [{ weekday: 7, isOpen: true, opensAt: '16:00', closesAt: '22:00' }],
      }).success,
    ).toBe(false);
  });
});
