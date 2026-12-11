/**
 * Better Auth `baseURL` for a site served on more than one host.
 *
 * Production answers on two origins: the canonical custom domain
 * (`BETTER_AUTH_URL`, e.g. https://tome.blaze.red) and the legacy
 * workers.dev address, which stays up so existing links and sessions keep
 * working. A static `baseURL` would build every Google callback on the
 * canonical host, so a sign-in started on workers.dev would land on the
 * other origin without its state cookie and fail.
 *
 * With `allowedHosts`, Better Auth derives the base URL from the request's
 * Host header when it is on the list, so each origin completes OAuth on
 * itself (each needs its own redirect URI registered in Google Cloud
 * Console). Any other host falls back to the canonical origin. Every listed
 * host is also trusted for the CSRF origin check.
 *
 * `extraHosts` is a comma-separated list of bare hostnames
 * (`BETTER_AUTH_EXTRA_HOSTS`). When it is empty — local dev — the plain
 * canonical string is returned and behaviour is exactly as before.
 */
export function resolveAuthBaseURL(
  canonical: string,
  extraHosts: string | undefined,
): string | { allowedHosts: Array<string>; fallback: string } {
  const extras = (extraHosts ?? "")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  if (extras.length === 0) return canonical;

  const canonicalHost = new URL(canonical).host.toLowerCase();
  return {
    allowedHosts: [...new Set([canonicalHost, ...extras])],
    fallback: canonical,
  };
}
