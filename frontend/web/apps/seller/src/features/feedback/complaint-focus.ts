// Lets a notification (or an order page) say "open complaint N" to the complaints list, whether that list is
// already on screen or about to be mounted by the navigation that follows.
const KEY = "stillgood:open-complaint";
export const OPEN_COMPLAINT_EVENT = "stillgood:open-complaint";

export function focusComplaint(id: number) {
  try {
    window.sessionStorage.setItem(KEY, String(id));
  } catch {
    /* Storage may be blocked; the list then simply opens without a preselected complaint. */
  }
  window.dispatchEvent(new Event(OPEN_COMPLAINT_EVENT));
}

// Returns the requested complaint id once, then forgets it.
export function takeFocusedComplaint(): number {
  try {
    const value = Number(window.sessionStorage.getItem(KEY));
    if (value > 0) {
      window.sessionStorage.removeItem(KEY);
      return value;
    }
  } catch {
    /* see above */
  }
  return 0;
}
