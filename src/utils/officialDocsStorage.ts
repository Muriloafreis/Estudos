import { CustomOfficialDocEntry } from '../types/study';
import { safeWriteLocalStorage } from './storageMigration';
import { toSafeExternalUrl } from './urlSafety';

export const CUSTOM_OFFICIAL_DOCS_KEY = 'caderno_official_docs_custom_v1';

export function readCustomOfficialDocs(): CustomOfficialDocEntry[] {
  try {
    const raw = localStorage.getItem(CUSTOM_OFFICIAL_DOCS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is CustomOfficialDocEntry =>
          Boolean(item && typeof item === 'object' && typeof item.id === 'string' && typeof item.title === 'string')
      )
      .map((item) => ({
        ...item,
        url: item.url ? toSafeExternalUrl(item.url) ?? undefined : undefined,
      }));
  } catch {
    return [];
  }
}

export function saveCustomOfficialDocs(entries: CustomOfficialDocEntry[]): void {
  const sanitized = entries.map((item) => ({
    ...item,
    url: item.url ? toSafeExternalUrl(item.url) ?? undefined : undefined,
  }));
  const res = safeWriteLocalStorage(CUSTOM_OFFICIAL_DOCS_KEY, JSON.stringify(sanitized));
  if (res.ok && typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent('caderno-tutor-cache-updated'));
  }
}

export function getCustomOfficialDocsForSubject(subjectId?: string): CustomOfficialDocEntry[] {
  const all = readCustomOfficialDocs();
  if (!subjectId) return all.slice(0, 6);
  return all.filter((item) => item.subjectId === subjectId || item.subjectId === '__all__');
}
