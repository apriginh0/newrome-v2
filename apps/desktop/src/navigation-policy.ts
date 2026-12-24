/**
 * Strict navigation & external link guards for Electron BrowserWindow.
 * Compares exact `URL.origin` (never `startsWith`, which allows port/domain prefix bypasses)
 * and restricts external shell launches exclusively to `https:` and `mailto:`.
 */
export function isAllowedNavigationUrl(targetUrl: string, allowedOriginUrl: string): boolean {
  try {
    const target = new URL(targetUrl);
    const allowed = new URL(allowedOriginUrl);
    return target.origin === allowed.origin;
  } catch {
    return false;
  }
}

export function isAllowedExternalUrl(targetUrl: string): boolean {
  try {
    const parsed = new URL(targetUrl);
    return parsed.protocol === "https:" || parsed.protocol === "mailto:";
  } catch {
    return false;
  }
}
