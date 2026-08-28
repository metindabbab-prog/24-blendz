/**
 * Typed API errors.
 *
 * Every failure the customer can hit has a code, an HTTP status and a specific
 * Swedish message. "Något gick fel" is only ever used for genuinely unknown
 * failures — if we know why something failed, we say why.
 */

export const ERROR_CATALOG = {
  VALIDATION_FAILED: {
    status: 400,
    title: 'Kontrollera uppgifterna',
    message: 'Något i formuläret stämmer inte. Se markerade fält.',
  },
  INVALID_DATE: {
    status: 400,
    title: 'Ogiltigt datum',
    message: 'Datumet kunde inte tolkas. Välj ett datum i kalendern.',
  },
  INVALID_TIME: {
    status: 400,
    title: 'Ogiltig tid',
    message: 'Tiden kunde inte tolkas. Välj en tid i listan.',
  },
  PAST_DATE: {
    status: 400,
    title: 'Datumet har passerat',
    message: 'Det går inte att boka bakåt i tiden. Välj ett kommande datum.',
  },
  OUT_OF_WINDOW: {
    status: 400,
    title: 'För långt fram',
    message: 'Bokning öppnar närmare datumet. Välj ett datum längre fram i kalendern.',
  },
  DAY_CLOSED: {
    status: 409,
    title: 'Stängt den dagen',
    message: 'Salongen håller stängt det datumet. Välj en vardag.',
  },
  TOO_SOON: {
    status: 409,
    title: 'Tiden är för nära',
    message: 'Tiden har precis passerat eller ligger för nära i tid. Välj en senare tid.',
  },
  SLOT_UNAVAILABLE: {
    status: 409,
    title: 'Tiden är inte bokningsbar',
    message: 'Den tiden ligger utanför öppettiderna eller är blockerad. Välj en annan tid.',
  },
  SLOT_TAKEN: {
    status: 409,
    title: 'Tiden är inte längre ledig',
    message: 'Någon hann boka tiden precis före dig. Välj en annan tid.',
  },
  RATE_LIMITED: {
    status: 429,
    title: 'För många försök',
    message: 'Du har gjort för många försök. Vänta en stund och prova igen.',
  },
  UNAUTHORIZED: {
    status: 401,
    title: 'Ej behörig',
    message: 'Du behöver logga in för att göra det här.',
  },
  FORBIDDEN: {
    status: 403,
    title: 'Nekad',
    message: 'Åtgärden är inte tillåten.',
  },
  NOT_FOUND: {
    status: 404,
    title: 'Hittades inte',
    message: 'Vi hittade inte det du letade efter.',
  },
  INVALID_TRANSITION: {
    status: 409,
    title: 'Statusändringen går inte',
    message: 'Bokningen kan inte flyttas till den statusen från sitt nuvarande läge.',
  },
  BLOCK_CONFLICT: {
    status: 409,
    title: 'Tiden är redan bokad',
    message: 'Perioden krockar med en aktiv bokning. Avboka den först.',
  },
  SERVER_ERROR: {
    status: 500,
    title: 'Tjänsten är inte tillgänglig',
    message: 'Bokningstjänsten svarar inte just nu. Försök igen om en stund.',
  },
} as const;

export type ApiErrorCode = keyof typeof ERROR_CATALOG;

export type ApiErrorBody = {
  error: {
    code: ApiErrorCode;
    title: string;
    message: string;
    fields?: Record<string, string>;
  };
};

export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number;
  readonly title: string;
  readonly fields: Record<string, string> | undefined;
  /** Seconds until the caller may retry — only meaningful for RATE_LIMITED. */
  readonly retryAfterSeconds: number | undefined;

  constructor(
    code: ApiErrorCode,
    options?: { fields?: Record<string, string>; message?: string; retryAfterSeconds?: number },
  ) {
    const entry = ERROR_CATALOG[code];
    super(options?.message ?? entry.message);
    this.name = 'ApiError';
    this.code = code;
    this.status = entry.status;
    this.title = entry.title;
    this.fields = options?.fields;
    this.retryAfterSeconds = options?.retryAfterSeconds;
  }

  toBody(): ApiErrorBody {
    return {
      error: {
        code: this.code,
        title: this.title,
        message: this.message,
        ...(this.fields ? { fields: this.fields } : {}),
      },
    };
  }
}

export function isApiError(value: unknown): value is ApiError {
  return value instanceof ApiError;
}
