import { describe, expect, it } from 'vitest';
import {
  EMPTY_FLOW,
  flowToSearch,
  parseFlow,
  parseFlowFromSearch,
  type FlowState,
} from '@/lib/booking-flow';

/**
 * The booking flow keeps its state in the URL, and the server parses that same
 * query string when rendering. If the two disagree the step changes during
 * hydration — which used to strand the outgoing step in the DOM, leaving the
 * calendar's loading text announced to screen readers forever.
 */
describe('parsing the flow from a URL', () => {
  it('defaults to the date step with nothing selected', () => {
    expect(parseFlow({})).toEqual(EMPTY_FLOW);
    expect(parseFlowFromSearch('')).toEqual(EMPTY_FLOW);
  });

  it('restores a shared link to the details step', () => {
    expect(parseFlowFromSearch('?steg=details&datum=2026-08-31&tid=18:00')).toEqual({
      selection: { date: '2026-08-31', startTime: '18:00' },
      step: 'details',
    });
  });

  it('restores a day-only link to the time step', () => {
    expect(parseFlowFromSearch('?steg=time&datum=2026-08-31')).toEqual({
      selection: { date: '2026-08-31', startTime: null },
      step: 'time',
    });
  });

  it('refuses a step whose selection is missing', () => {
    // Claiming to be on the form without a time must not render a form.
    expect(parseFlowFromSearch('?steg=details&datum=2026-08-31').step).toBe('time');
    expect(parseFlowFromSearch('?steg=details').step).toBe('date');
    expect(parseFlowFromSearch('?steg=time').step).toBe('date');
  });

  it('ignores malformed dates and times rather than trusting them', () => {
    expect(parseFlowFromSearch('?datum=2026-02-30&steg=time').selection.date).toBeNull();
    expect(parseFlowFromSearch('?datum=nonsense&steg=time').step).toBe('date');
    expect(parseFlowFromSearch('?datum=2026-08-31&tid=25:00').selection.startTime).toBeNull();
    expect(parseFlowFromSearch('?datum=2026-08-31&tid=<script>').selection.startTime).toBeNull();
  });

  it('drops a time that arrives without a date', () => {
    expect(parseFlowFromSearch('?tid=18:00')).toEqual(EMPTY_FLOW);
  });

  it('treats an unknown step as absent, still honouring the date', () => {
    expect(parseFlowFromSearch('?steg=payment&datum=2026-08-31&tid=18:00').step).toBe('time');
    expect(parseFlowFromSearch('?steg=payment').step).toBe('date');
  });

  it('opens a bare date link on that day', () => {
    expect(parseFlowFromSearch('?datum=2026-08-31').step).toBe('time');
  });
});

describe('writing the flow back to a URL', () => {
  const details: FlowState = {
    selection: { date: '2026-08-31', startTime: '18:00' },
    step: 'details',
  };

  it('round-trips through the query string', () => {
    expect(parseFlowFromSearch(`?${flowToSearch(details, '')}`)).toEqual(details);
  });

  it('leaves no parameters behind on an empty flow', () => {
    expect(flowToSearch(EMPTY_FLOW, '')).toBe('');
  });

  it('clears the step parameter when returning to the calendar', () => {
    const search = flowToSearch({ selection: { date: null, startTime: null }, step: 'date' }, 'steg=details&datum=2026-08-31');
    expect(search).toBe('');
  });

  it('preserves unrelated query parameters', () => {
    const search = flowToSearch(details, 'utm_source=instagram');
    expect(search).toContain('utm_source=instagram');
    expect(parseFlowFromSearch(`?${search}`)).toEqual(details);
  });

  it('every step it writes is a step it can read back', () => {
    for (const step of ['date', 'time', 'details'] as const) {
      const state: FlowState = { selection: { date: '2026-08-31', startTime: '18:00' }, step };
      expect(parseFlowFromSearch(`?${flowToSearch(state, '')}`).step).toBe(step);
    }
  });
});
