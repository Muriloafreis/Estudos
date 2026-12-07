import type { DriveQuestionReference } from './driveQuestionRef';
import { safeWriteLocalStorage } from './storageMigration';
import { toSafeExternalUrl } from './urlSafety';

export const DRIVE_QUESTION_REFS_KEY = 'caderno_drive_question_refs_v1';

function sanitizeReference(raw: unknown): DriveQuestionReference | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<DriveQuestionReference>;
  if (
    typeof r.fileId !== 'string' ||
    !r.fileId.trim() ||
    typeof r.fileName !== 'string' ||
    !r.fileName.trim() ||
    typeof r.examCode !== 'string' ||
    !r.examCode.trim()
  ) {
    return null;
  }

  const items = Array.isArray(r.items)
    ? r.items
        .filter((it) => it && typeof it === 'object' && typeof it.stem === 'string' && it.stem.trim().length > 0)
        .slice(0, 60)
        .map((it, idx) => ({
          id: typeof it.id === 'string' && it.id.trim() ? it.id : `drive-q-${idx + 1}`,
          domain: typeof it.domain === 'string' ? it.domain : `${r.examCode} · Security Brain`,
          subtopic: typeof it.subtopic === 'string' ? it.subtopic : '',
          stem: String(it.stem).trim().slice(0, 1600),
          correctConcept: typeof it.correctConcept === 'string' ? it.correctConcept.trim().slice(0, 800) : '',
          distractors: Array.isArray(it.distractors)
            ? it.distractors.map((d) => String(d ?? '').trim().slice(0, 400)).filter(Boolean).slice(0, 5)
            : [],
          explanationHint:
            typeof it.explanationHint === 'string' && it.explanationHint.trim()
              ? it.explanationHint.trim().slice(0, 800)
              : undefined,
        }))
    : [];

  if (items.length === 0) return null;

  return {
    id: typeof r.id === 'string' && r.id.trim() ? r.id : `dqr-${r.examCode}-${r.fileId}`,
    examCode: r.examCode.trim().toUpperCase(),
    fileId: r.fileId.trim(),
    fileName: r.fileName.trim(),
    mimeType: typeof r.mimeType === 'string' ? r.mimeType : 'application/octet-stream',
    folderPath: typeof r.folderPath === 'string' && r.folderPath.trim() ? r.folderPath.trim() : 'Security Brain',
    webViewLink: r.webViewLink ? toSafeExternalUrl(r.webViewLink) ?? undefined : undefined,
    modifiedTime: typeof r.modifiedTime === 'string' ? r.modifiedTime : undefined,
    syncedAt: typeof r.syncedAt === 'string' && r.syncedAt ? r.syncedAt : new Date().toISOString(),
    totalExtracted:
      typeof r.totalExtracted === 'number' && Number.isFinite(r.totalExtracted) && r.totalExtracted > 0
        ? r.totalExtracted
        : items.length,
    styleNotes: typeof r.styleNotes === 'string' ? r.styleNotes : '',
    items,
    usedFallbackParser: Boolean(r.usedFallbackParser),
  };
}

export function readDriveQuestionRefs(): DriveQuestionReference[] {
  try {
    const raw = localStorage.getItem(DRIVE_QUESTION_REFS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => sanitizeReference(item))
      .filter((item): item is DriveQuestionReference => Boolean(item));
  } catch {
    return [];
  }
}

export function saveDriveQuestionRefs(refs: DriveQuestionReference[]): void {
  const sanitized = refs
    .map((item) => sanitizeReference(item))
    .filter((item): item is DriveQuestionReference => Boolean(item));
  const res = safeWriteLocalStorage(DRIVE_QUESTION_REFS_KEY, JSON.stringify(sanitized));
  if (res.ok && typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent('caderno-drive-question-ref-updated'));
    window.dispatchEvent(new CustomEvent('caderno-tutor-cache-updated'));
  }
}

export function getDriveQuestionRefForExam(examCode = 'SC-200'): DriveQuestionReference | null {
  const target = examCode.trim().toUpperCase();
  const all = readDriveQuestionRefs();
  return all.find((item) => item.examCode.toUpperCase() === target) ?? null;
}

export function upsertDriveQuestionRef(ref: DriveQuestionReference): DriveQuestionReference[] {
  const existing = readDriveQuestionRefs();
  const targetExam = ref.examCode.trim().toUpperCase();
  const filtered = existing.filter((item) => item.examCode.toUpperCase() !== targetExam);
  const next = [ref, ...filtered];
  saveDriveQuestionRefs(next);
  return next;
}

export function removeDriveQuestionRef(examCode = 'SC-200'): DriveQuestionReference[] {
  const targetExam = examCode.trim().toUpperCase();
  const next = readDriveQuestionRefs().filter((item) => item.examCode.toUpperCase() !== targetExam);
  saveDriveQuestionRefs(next);
  return next;
}
