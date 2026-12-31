// Thin re-export so apps outside expiring-items-web/ (admin, seller) can depend on
// "@stillgood/shared/api" without duplicating the client. The real source stays at
// the repo root (../../lib/api.ts) so the existing buyer app's relative imports
// ("../../lib/api") never had to change.
export * from "../../lib/api.ts";
