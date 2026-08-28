import { isValidDateStr, isValidTimeStr } from '@/lib/time';

/**
 * The booking flow's URL contract, shared by the server and the client.
 *
 * The server parses the query string when rendering the page and the client
 * parses `window.location.search`. Both use this module, so the first paint
 * already shows the right step — a shared link opens straight on the form
 * instead of flashing the calendar first.
 */

export type Step = 'date' | 'time' | 'details';

export type Selection = { date: string | null; startTime: string | null };

export type FlowState = { selection: Selection; step: Step };

export const PARAM_STEP = 'steg';
export const PARAM_DATE = 'datum';
export const PARAM_TIME = 'tid';

export const EMPTY_FLOW: FlowState = { selection: { date: null, startTime: null }, step: 'date' };

const LEVEL: Record<Step, number> = { date: 0, time: 1, details: 2 };
const STEP_BY_LEVEL: Step[] = ['date', 'time', 'details'];

/**
 * Anything malformed is ignored rather than trusted, and a step is never
 * deeper than the selection can support — a link that asks for the form but
 * carries no time lands on that day's time list, not back at the calendar.
 */
export function parseFlow(params: {
  step?: string | undefined;
  date?: string | undefined;
  time?: string | undefined;
}): FlowState {
  const date = params.date && isValidDateStr(params.date) ? params.date : null;
  const startTime = date && params.time && isValidTimeStr(params.time) ? params.time : null;

  const supported = startTime ? LEVEL.details : date ? LEVEL.time : LEVEL.date;

  // An unrecognised or absent step still honours a usable date, so a bare
  // "?datum=..." link opens that day.
  const requested =
    params.step === 'details'
      ? LEVEL.details
      : params.step === 'time'
        ? LEVEL.time
        : params.step === 'date'
          ? LEVEL.date
          : date
            ? LEVEL.time
            : LEVEL.date;

  return { selection: { date, startTime }, step: STEP_BY_LEVEL[Math.min(supported, requested)]! };
}

export function parseFlowFromSearch(search: string): FlowState {
  const params = new URLSearchParams(search);
  return parseFlow({
    step: params.get(PARAM_STEP) ?? undefined,
    date: params.get(PARAM_DATE) ?? undefined,
    time: params.get(PARAM_TIME) ?? undefined,
  });
}

/** Serializes flow state back into a query string, preserving other params. */
export function flowToSearch(state: FlowState, existing: string): string {
  const params = new URLSearchParams(existing);

  // The step is written explicitly whenever a date is selected, so that
  // "back to the calendar with a day still chosen" round-trips exactly.
  if (state.step === 'date' && !state.selection.date) params.delete(PARAM_STEP);
  else params.set(PARAM_STEP, state.step);

  if (state.selection.date) params.set(PARAM_DATE, state.selection.date);
  else params.delete(PARAM_DATE);

  if (state.selection.startTime) params.set(PARAM_TIME, state.selection.startTime);
  else params.delete(PARAM_TIME);

  return params.toString();
}
