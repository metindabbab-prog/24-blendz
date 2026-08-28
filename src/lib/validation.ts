/**
 * Request validation. Every payload that reaches an API route passes through
 * here first, and the parsed result is the only thing the handlers trust.
 */

import { z } from 'zod';
import { ApiError } from '@/lib/errors';
import { normalizePhone } from '@/lib/phone';
import { isValidDateStr, isValidTimeStr } from '@/lib/time';
import { BOOKING_STATUSES } from '@/lib/types';

/** Rejects control characters without rejecting any real alphabet. */
function hasControlChars(value: string): boolean {
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (code < 32 || code === 127) return true;
  }
  return false;
}

const dateSchema = z
  .string()
  .trim()
  .refine(isValidDateStr, { message: 'Ange datum som ÅÅÅÅ-MM-DD.' });

const timeSchema = z
  .string()
  .trim()
  .refine(isValidTimeStr, { message: 'Ange tid som HH:mm.' });

const nameSchema = z
  .string()
  .trim()
  .min(2, { message: 'Ange ditt namn.' })
  .max(80, { message: 'Namnet är för långt.' })
  .refine((v) => !hasControlChars(v), { message: 'Namnet innehåller ogiltiga tecken.' });

const phoneSchema = z
  .string()
  .trim()
  .min(1, { message: 'Ange ditt telefonnummer.' })
  .transform((value, ctx) => {
    const normalized = normalizePhone(value);
    if (!normalized) {
      ctx.addIssue({ code: 'custom', message: 'Ange ett svenskt telefonnummer, t.ex. 076 232 7108.' });
      return z.NEVER;
    }
    return normalized;
  });

/**
 * Pragmatic email validation: something before an @, a dot-bearing domain
 * after it. Deliberately not a maximal RFC regex — email is optional here, and
 * rejecting a valid address is worse than accepting an odd one.
 */
const emailSchema = z
  .string()
  .trim()
  .max(160, { message: 'E-postadressen är för lång.' })
  .refine((v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v), { message: 'Kontrollera e-postadressen.' });

export const createBookingSchema = z.object({
  name: nameSchema,
  phone: phoneSchema,
  // Empty string means "not provided" — the field is optional in the form.
  email: z.union([emailSchema, z.literal('')]).optional().nullable(),
  date: dateSchema,
  startTime: timeSchema,
  notes: z.string().trim().max(500, { message: 'Meddelandet är för långt.' }).optional().nullable(),
  // Anything else the client sends (a price, a status) is dropped by z.object.
});

export type CreateBookingPayload = z.infer<typeof createBookingSchema>;

export const availabilityQuerySchema = z.object({ date: dateSchema });

export const calendarQuerySchema = z.object({
  from: dateSchema.optional(),
  days: z.coerce.number().int().min(1).max(120).optional(),
});

export const statusUpdateSchema = z.object({ status: z.enum(BOOKING_STATUSES) });

export const createBlockSchema = z
  .object({
    date: dateSchema,
    startTime: timeSchema,
    endTime: timeSchema,
    reason: z.string().trim().max(120).optional().nullable(),
  })
  .refine((v) => v.endTime > v.startTime, {
    message: 'Sluttiden måste vara efter starttiden.',
    path: ['endTime'],
  });

export const scheduleUpdateSchema = z.object({
  days: z
    .array(
      z.object({
        weekday: z.number().int().min(0).max(6),
        isOpen: z.boolean(),
        opensAt: timeSchema,
        closesAt: timeSchema,
      }),
    )
    .min(1)
    .max(7),
});

export const loginSchema = z.object({
  email: z.string().trim().min(1, { message: 'Ange e-post.' }),
  password: z.string().min(1, { message: 'Ange lösenord.' }),
});

/** Turns a Zod failure into the field map the forms render inline. */
export function toFieldErrors(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join('.') || 'form';
    if (!fields[key]) fields[key] = issue.message;
  }
  return fields;
}

/** Parses, or throws a VALIDATION_FAILED ApiError carrying per-field messages. */
export function parseOrThrow<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new ApiError('VALIDATION_FAILED', { fields: toFieldErrors(result.error) });
  }
  return result.data;
}
