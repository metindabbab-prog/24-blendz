'use client';

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import {
  EMPTY_FLOW,
  flowToSearch,
  parseFlowFromSearch,
  type FlowState,
  type Selection,
  type Step,
} from '@/lib/booking-flow';

/**
 * Shared booking state, stored in the URL.
 *
 * The hero board and the booking section sit far apart in the page, but tapping
 * a time in the hero must land the customer inside the flow with that date and
 * time already chosen. Keeping that state in the query string rather than in a
 * component gives four things at once:
 *
 *   - Back and Forward walk the flow instead of leaving the page
 *   - a half-finished booking survives a refresh
 *   - a link to a particular day can be shared
 *   - there is exactly one source of truth, so nothing can desync
 *
 * The server parses the same query string and passes it in as `initial`, so the
 * first paint is already on the right step. Without that the step would change
 * during hydration, which is both a visible flash and a transition the
 * animation layer has to unpick.
 *
 * The created booking itself is *not* in the URL — it is real server state, and
 * the confirmation step is owned by the booking section.
 */

export type { Step, Selection };

/* ------------------------------------------------------------------ */
/* History store                                                       */
/* ------------------------------------------------------------------ */

const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  // Back/Forward are the browser's own writes; ours call emit() directly.
  window.addEventListener('popstate', onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener('popstate', onChange);
  };
}

/**
 * useSyncExternalStore requires a referentially stable snapshot, so the parsed
 * result is cached against the href it came from.
 */
let cachedHref: string | null = null;
let cachedState: FlowState = EMPTY_FLOW;

function getSnapshot(): FlowState {
  const href = window.location.href;
  if (href !== cachedHref) {
    cachedHref = href;
    cachedState = parseFlowFromSearch(window.location.search);
  }
  return cachedState;
}

function navigate(state: FlowState, mode: 'push' | 'replace') {
  const query = flowToSearch(state, window.location.search);
  const url = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`;
  const historyState = { blendzStep: state.step };

  if (mode === 'push') window.history.pushState(historyState, '', url);
  else window.history.replaceState(historyState, '', url);

  emit();
}

/* ------------------------------------------------------------------ */
/* Context                                                             */
/* ------------------------------------------------------------------ */

type BookingContextValue = {
  selection: Selection;
  step: Step;
  /** Pick a day. Clears any time, because a time only means something with its date. */
  selectDate: (date: string) => void;
  selectTime: (time: string) => void;
  /** Drop the chosen time and return to the list — used when a slot goes stale. */
  clearTime: () => void;
  goToStep: (step: Step) => void;
  /** Wipe the flow back to an empty date picker. */
  reset: () => void;
  /**
   * Drops the flow parameters without adding a history entry. Used the moment a
   * booking succeeds: leaving `?steg=details&tid=18:00` in the bar meant a
   * refresh re-ran the stale-slot guard against the customer's own new booking
   * and told them the time was no longer free.
   */
  clearFlowParams: () => void;
  /** Scroll to the booking section, optionally preselecting a slot. */
  startBooking: (preset?: { date?: string; startTime?: string }) => void;
  registerJumpTarget: (node: HTMLElement | null) => void;
};

const BookingContext = createContext<BookingContextValue | null>(null);

export function BookingProvider({
  children,
  initial = EMPTY_FLOW,
}: {
  children: ReactNode;
  /** Parsed from the request's query string by the server. */
  initial?: FlowState;
}) {
  // Held in a ref so the server snapshot keeps a stable identity across renders.
  const serverSnapshot = useRef(initial);
  const getServerSnapshot = useCallback(() => serverSnapshot.current, []);

  const state = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const jumpTarget = useRef<HTMLElement | null>(null);

  const selectDate = useCallback((date: string) => {
    navigate({ selection: { date, startTime: null }, step: 'time' }, 'push');
  }, []);

  const selectTime = useCallback((time: string) => {
    const date = getSnapshot().selection.date;
    if (!date) return;
    navigate({ selection: { date, startTime: time }, step: 'details' }, 'push');
  }, []);

  const clearTime = useCallback(() => {
    const date = getSnapshot().selection.date;
    if (!date) return;
    // Replace, not push: the customer did not navigate here on purpose.
    navigate({ selection: { date, startTime: null }, step: 'time' }, 'replace');
  }, []);

  const goToStep = useCallback((step: Step) => {
    navigate({ ...getSnapshot(), step }, 'push');
  }, []);

  const reset = useCallback(() => {
    navigate(EMPTY_FLOW, 'push');
  }, []);

  const clearFlowParams = useCallback(() => {
    navigate(EMPTY_FLOW, 'replace');
  }, []);

  const registerJumpTarget = useCallback((node: HTMLElement | null) => {
    jumpTarget.current = node;
  }, []);

  const startBooking = useCallback((preset?: { date?: string; startTime?: string }) => {
    if (preset?.date) {
      navigate(
        {
          selection: { date: preset.date, startTime: preset.startTime ?? null },
          // A tapped time goes straight to the form; a tapped day to the times.
          step: preset.startTime ? 'details' : 'time',
        },
        'push',
      );
    }

    const node = jumpTarget.current ?? document.getElementById('boka');
    node?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const value = useMemo(
    () => ({
      selection: state.selection,
      step: state.step,
      selectDate,
      selectTime,
      clearTime,
      goToStep,
      reset,
      clearFlowParams,
      startBooking,
      registerJumpTarget,
    }),
    [
      state,
      selectDate,
      selectTime,
      clearTime,
      goToStep,
      reset,
      clearFlowParams,
      startBooking,
      registerJumpTarget,
    ],
  );

  return <BookingContext.Provider value={value}>{children}</BookingContext.Provider>;
}

export function useBooking(): BookingContextValue {
  const context = useContext(BookingContext);
  if (!context) throw new Error('useBooking must be used inside a BookingProvider');
  return context;
}
