/**
 * Validates and normalizes external URLs to prevent javascript:, data:, or vbscript: URI injection.
 * Allows strictly http: and https: protocols.
 */
export function toSafeExternalUrl(raw?: string | null): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    const protocol = parsed.protocol.toLowerCase();
    if (protocol !== 'https:' && protocol !== 'http:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function isSafeExternalUrl(raw?: string | null): boolean {
  return toSafeExternalUrl(raw) !== null;
}
