const PUBLIC_SERVICE_PREFIX = "/api/ephemeris";

/**
 * Vercel Services preserves the public request path when a rewrite selects a
 * service. Accept the public prefix while keeping the service's direct and
 * private-binding contract at `/health` and `/natal`.
 */
export function normalizeServicePath(pathname) {
  if (pathname === PUBLIC_SERVICE_PREFIX) return "/";
  if (pathname.startsWith(`${PUBLIC_SERVICE_PREFIX}/`)) {
    return pathname.slice(PUBLIC_SERVICE_PREFIX.length);
  }
  return pathname;
}
