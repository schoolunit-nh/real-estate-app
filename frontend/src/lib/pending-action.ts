export type PendingActionType =
  | "save_property"
  | "open_booking"
  | "open_offer"
  | "create_alert"
  | "start_chat";

export interface PendingAction {
  type: PendingActionType;
  returnTo: string;
  scrollY: number;
  payload?: Record<string, unknown>;
  createdAt: number;
}

const KEY = "jajarent.pending_action";
const MAX_AGE_MS = 1000 * 60 * 30; // 30 minutes

export function setPendingAction(action: Omit<PendingAction, "createdAt" | "scrollY"> & { scrollY?: number }): void {
  try {
    const entry: PendingAction = {
      ...action,
      scrollY: action.scrollY ?? window.scrollY,
      createdAt: Date.now(),
    };
    sessionStorage.setItem(KEY, JSON.stringify(entry));
  } catch {
    /* ignore storage errors */
  }
}

export function peekPendingAction(): PendingAction | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingAction;
    if (Date.now() - parsed.createdAt > MAX_AGE_MS) {
      sessionStorage.removeItem(KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function consumePendingAction(expectedType?: PendingActionType): PendingAction | null {
  const action = peekPendingAction();
  if (!action) return null;
  if (expectedType && action.type !== expectedType) return null;
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  return action;
}

export function clearPendingAction(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
