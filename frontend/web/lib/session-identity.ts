import type { Session } from "./api";

/** UI lifetime only, never an authorization decision. Token refresh must not reset unsaved forms. */
export function sessionIdentity(session: Session | null) {
  if (!session) return "guest";
  try {
    const segment = session.accessToken.split(".")[1];
    const payload = JSON.parse(atob(segment.replace(/-/g, "+").replace(/_/g, "/")));
    if (payload.sub) return `${session.role}:${payload.sub}`;
  } catch { /* Opaque/invalid tokens remain isolated rather than sharing a form. */ }
  return `${session.role}:${session.accessToken}`;
}
