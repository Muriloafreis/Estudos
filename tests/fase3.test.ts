import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedState } from '../src/data/seedData';
import type { TutorTargetConfig } from '../src/types/study';
import {
  attachBackupChecksum,
  buildVersionedSnapshotFileName,
  CloudBackupPayload,
  computeSha256Hex,
  detectBackupDivergence,
  MAX_DRIVE_BACKUP_SNAPSHOTS,
  mergeCloudBackupsLww,
  selectSnapshotsToPrune,
  verifyBackupChecksum,
} from '../src/utils/backupSyncEngine';
import { parseAndValidateManualBackupJson } from '../src/utils/googleDriveBackup';
import {
  compactTutorCachesForQuota,
  CURRENT_STUDY_SCHEMA_VERSION,
  DRIVE_CATALOG_CACHE_KEY,
  migrateStudyState,
  PRE_MIGRATION_SNAPSHOT_KEY,
  PRE_V2_MIGRATION_SNAPSHOT_KEY,
  safeWriteLocalStorage,
  StorageLike,
  TUTOR_EXPLANATIONS_CACHE_KEY,
  TUTOR_REVIEWS_CACHE_KEY,
} from '../src/utils/storageMigration';

const DEFAULT_TARGET: TutorTargetConfig = {
  mode: 'certificacao',
  concursoPreset: 'trf3_ti',
  customConcursoName: '',
  certificationName: 'Microsoft SC-200',
};

function makePayload(overrides?: Partial<CloudBackupPayload>): CloudBackupPayload {
  const seed = createSeedState();
  const base: CloudBackupPayload = {
    ...seed,
    schemaVersion: CURRENT_STUDY_SCHEMA_VERSION,
    backupVersion: 1,
    syncFormatVersion: 2,
    updatedAt: '2026-12-01T10:00:00.000Z',
    tutorTarget: DEFAULT_TARGET,
    ...overrides,
  };
  return attachBackupChecksum(base);
}

test('FASE 3: migrateStudyState é idempotente v1 -> v2, preserva snapshots e normaliza updatedAt', () => {
  const store = new Map<string, string>();
  const storage: StorageLike = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => {
      store.set(k, v);
    },
  };

  // Pre-seed v1 snapshot to also test v2 snapshot creation
  store.set(PRE_MIGRATION_SNAPSHOT_KEY, '{"schemaVersion":0}');

  const v1State = {
    schemaVersion: 1,
    subjects: [{ id: 'subj-1', name: 'SC-200', color: '#1D4ED8' }],
    decks: [{ id: 'deck-1', subjectId: 'subj-1', title: 'Sentinel', description: '', createdAt: '2026-11-01T10:00:00.000Z' }],
    cards: [],
    notes: [],
    tasks: [
      {
        id: 'task-1',
        subjectId: 'subj-1',
        title: 'Estudar KQL',
        dueDate: '2026-12-01',
        priority: 'high',
        estimatedMinutes: 30,
        completed: false,
        createdAt: '2026-11-10T12:00:00.000Z',
      },
    ],
    sessions: [],
    settings: createSeedState().settings,
  };

  const first = migrateStudyState(v1State, { storage });
  assert.equal(first.migrated, true);
  assert.equal(first.snapshotSaved, true);
  assert.equal(first.state.schemaVersion, CURRENT_STUDY_SCHEMA_VERSION);
  assert.equal(first.state.tasks[0].updatedAt, '2026-11-10T12:00:00.000Z');
  assert.ok(first.state.subjects[0].updatedAt);
  assert.ok(store.get(PRE_V2_MIGRATION_SNAPSHOT_KEY));

  // Second run must be a no-op
  const second = migrateStudyState(first.state, { storage });
  assert.equal(second.migrated, false);
  assert.equal(second.snapshotSaved, false);
});

test('FASE 3: checksum SHA-256 é determinístico e detecta adulteração do JSON', () => {
  assert.equal(
    computeSha256Hex('abc'),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
  );

  const payload = makePayload({
    notes: [
      {
        id: 'note-1',
        subjectId: 'subj-geral',
        title: 'KQL Joins',
        cues: 'kind=inner',
        content: 'Inner vs leftouter',
        summary: 'Revisado',
        createdAt: '2026-12-01T08:00:00.000Z',
        updatedAt: '2026-12-01T09:00:00.000Z',
      },
    ],
  });

  const validCheck = verifyBackupChecksum(payload);
  assert.equal(validCheck.status, 'valid');
  assert.equal(validCheck.valid, true);

  // Tamper note content
  const tampered: CloudBackupPayload = {
    ...payload,
    notes: [{ ...payload.notes[0], content: 'Alterado maliciosamente' }],
  };
  const mismatchCheck = verifyBackupChecksum(tampered);
  assert.equal(mismatchCheck.status, 'mismatch');
  assert.equal(mismatchCheck.valid, false);

  // Legacy backup without checksum stays valid as missing_legacy
  const legacy = { ...payload, checksum: undefined, checksumAlgorithm: undefined };
  const legacyCheck = verifyBackupChecksum(legacy);
  assert.equal(legacyCheck.status, 'missing_legacy');
  assert.equal(legacyCheck.valid, true);

  // parseAndValidateManualBackupJson rejects tampered file
  assert.throws(
    () => parseAndValidateManualBackupJson(JSON.stringify(tampered)),
    /integridade|checksum/i
  );
  const parsedOk = parseAndValidateManualBackupJson(JSON.stringify(payload));
  assert.equal(parsedOk.checksumStatus, 'valid');
});

test('FASE 3: mergeCloudBackupsLww aplica last-write-wins por entidade e respeita tombstones', () => {
  const local = makePayload({
    updatedAt: '2026-12-02T12:00:00.000Z',
    subjects: [
      { id: 'subj-1', name: 'SC-200', color: '#1D4ED8', updatedAt: '2026-12-01T08:00:00.000Z' },
    ],
    notes: [
      {
        id: 'note-shared',
        subjectId: 'subj-1',
        title: 'Versão Local Antiga',
        cues: '',
        content: 'Conteúdo antigo',
        summary: '',
        createdAt: '2026-12-01T08:00:00.000Z',
        updatedAt: '2026-12-02T09:00:00.000Z',
      },
      {
        id: 'note-local-only',
        subjectId: 'subj-1',
        title: 'Nota criada no celular',
        cues: '',
        content: 'Detalhes offline',
        summary: '',
        createdAt: '2026-12-02T10:00:00.000Z',
        updatedAt: '2026-12-02T10:00:00.000Z',
      },
    ],
    tasks: [
      {
        id: 'task-deleted',
        subjectId: 'subj-1',
        title: 'Tarefa apagada no outro dispositivo',
        dueDate: '2026-12-05',
        priority: 'low',
        estimatedMinutes: 20,
        completed: false,
        createdAt: '2026-12-01T08:00:00.000Z',
        updatedAt: '2026-12-01T08:00:00.000Z',
      },
    ],
  });

  const remote = makePayload({
    updatedAt: '2026-12-02T11:30:00.000Z',
    subjects: [
      { id: 'subj-1', name: 'SC-200', color: '#1D4ED8', updatedAt: '2026-12-01T08:00:00.000Z' },
    ],
    notes: [
      {
        id: 'note-shared',
        subjectId: 'subj-1',
        title: 'Versão Drive Mais Nova',
        cues: 'KQL',
        content: 'Conteúdo atualizado no notebook',
        summary: 'Ok',
        createdAt: '2026-12-01T08:00:00.000Z',
        updatedAt: '2026-12-02T11:00:00.000Z',
      },
      {
        id: 'note-remote-only',
        subjectId: 'subj-1',
        title: 'Nota criada no notebook',
        cues: '',
        content: 'Sentinel Rules',
        summary: '',
        createdAt: '2026-12-02T11:10:00.000Z',
        updatedAt: '2026-12-02T11:10:00.000Z',
      },
    ],
    tasks: [],
    deletedRecords: {
      'task:task-deleted': '2026-12-02T11:20:00.000Z',
    },
  });

  const { merged, stats } = mergeCloudBackupsLww(local, remote);
  assert.equal(merged.notes.length, 3);
  const shared = merged.notes.find((n) => n.id === 'note-shared');
  assert.equal(shared?.title, 'Versão Drive Mais Nova');
  assert.ok(merged.notes.some((n) => n.id === 'note-local-only'));
  assert.ok(merged.notes.some((n) => n.id === 'note-remote-only'));
  assert.equal(
    merged.tasks.some((t) => t.id === 'task-deleted'),
    false,
    'Tarefa excluída via tombstone não deve ressuscitar'
  );
  assert.equal(stats.addedFromRemote, 1);
  assert.equal(stats.updatedFromRemote, 1);
  assert.equal(verifyBackupChecksum(merged).status, 'valid');
});

test('FASE 3: detectBackupDivergence protege estado vazio e identifica conflito real', () => {
  const emptyLocal = makePayload({
    notes: [],
    cards: [],
    tasks: [],
    sessions: [],
    chalkboardEntries: [],
  });
  const populatedRemote = makePayload({
    notes: [
      {
        id: 'n1',
        subjectId: 'subj-geral',
        title: 'Nota Nuvem',
        cues: '',
        content: 'Conteúdo',
        summary: '',
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-01T10:00:00.000Z',
      },
    ],
  });

  assert.equal(
    detectBackupDivergence({
      localPayload: emptyLocal,
      remotePayload: populatedRemote,
      lastSyncedChecksum: null,
      localUpdatedMs: Date.now(),
      remoteUpdatedMs: Date.parse(populatedRemote.updatedAt),
    }),
    'auto_restore_remote'
  );

  const baseline = makePayload({
    notes: [
      {
        id: 'n1',
        subjectId: 'subj-geral',
        title: 'Base',
        cues: '',
        content: 'v1',
        summary: '',
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-01T10:00:00.000Z',
      },
    ],
  });

  const localEdited = makePayload({
    notes: [{ ...baseline.notes[0], content: 'v2-local', updatedAt: '2026-12-02T10:00:00.000Z' }],
  });
  const remoteEdited = makePayload({
    notes: [{ ...baseline.notes[0], content: 'v2-remote', updatedAt: '2026-12-02T11:00:00.000Z' }],
  });

  assert.equal(
    detectBackupDivergence({
      localPayload: localEdited,
      remotePayload: baseline,
      lastSyncedChecksum: baseline.checksum ?? null,
      localUpdatedMs: 2000,
      remoteUpdatedMs: 1000,
    }),
    'auto_upload_local'
  );

  assert.equal(
    detectBackupDivergence({
      localPayload: localEdited,
      remotePayload: remoteEdited,
      lastSyncedChecksum: baseline.checksum ?? null,
      localUpdatedMs: 2000,
      remoteUpdatedMs: 3000,
    }),
    'conflict'
  );
});

test('FASE 3: safeWriteLocalStorage compacta caches do tutor em QuotaExceededError sem perder dados principais', () => {
  const backing = new Map<string, string>();
  const coreData = JSON.stringify({ ok: true, data: 'x'.repeat(120) });

  // Simulate heavy tutor caches occupying quota
  backing.set(
    TUTOR_REVIEWS_CACHE_KEY,
    JSON.stringify({
      r1: { generatedAt: '2026-11-01T00:00:00Z', overview: 'a'.repeat(400) },
      r2: { generatedAt: '2026-11-02T00:00:00Z', overview: 'b'.repeat(400) },
      r3: { generatedAt: '2026-11-03T00:00:00Z', overview: 'c'.repeat(400) },
      r4: { generatedAt: '2026-11-04T00:00:00Z', overview: 'd'.repeat(400) },
    })
  );
  backing.set(
    TUTOR_EXPLANATIONS_CACHE_KEY,
    JSON.stringify({
      b1: [{ generatedAt: '2026-11-01T00:00:00Z', overview: 'x'.repeat(600) }],
      b2: [{ generatedAt: '2026-11-02T00:00:00Z', overview: 'y'.repeat(600) }],
    })
  );
  backing.set(
    DRIVE_CATALOG_CACHE_KEY,
    JSON.stringify({
      uid: 'u1',
      activeFolderId: 'f1',
      folders: { f1: { trail: [], items: [] }, f2: { trail: [], items: [{ id: 'big', name: 'z'.repeat(400) }] } },
    })
  );

  const QUOTA_LIMIT = 2400;
  const currentSize = () => Array.from(backing.values()).reduce((sum, v) => sum + v.length, 0);

  const quotaStorage: StorageLike = {
    getItem: (k) => backing.get(k) ?? null,
    setItem: (k, v) => {
      const prevLen = backing.get(k)?.length ?? 0;
      const projected = currentSize() - prevLen + v.length;
      if (projected > QUOTA_LIMIT) {
        const err = new Error('Quota exceeded');
        err.name = 'QuotaExceededError';
        throw err;
      }
      backing.set(k, v);
    },
    removeItem: (k) => {
      backing.delete(k);
    },
  };

  // Writing core workspace initially exceeds quota -> triggers automatic compaction -> succeeds!
  const writeResult = safeWriteLocalStorage('caderno_study_workspace_v1', coreData, quotaStorage);
  assert.equal(writeResult.ok, true);
  if (writeResult.ok) {
    assert.equal(writeResult.compacted, true);
    assert.ok((writeResult.freedBytes ?? 0) > 0);
  }
  assert.equal(backing.get('caderno_study_workspace_v1'), coreData);

  // Direct compaction helper also leaves core keys untouched
  backing.set('caderno_tutor_target_v1', '{"mode":"certificacao"}');
  const report = compactTutorCachesForQuota(quotaStorage, { aggressive: true });
  assert.equal(typeof report.freedBytes, 'number');
  assert.equal(backing.get('caderno_tutor_target_v1'), '{"mode":"certificacao"}');
  assert.equal(backing.get('caderno_study_workspace_v1'), coreData);
});

test('FASE 3: selectSnapshotsToPrune mantém no máximo os 5 snapshots versionados mais recentes', () => {
  const name = buildVersionedSnapshotFileName(new Date('2026-12-04T15:04:05.000Z'));
  assert.equal(name, 'caderno-estudos-backup-v-20261204-150405.json');

  const files = [
    { id: '1', name: 'caderno-estudos-backup-v-20261201-100000.json', modifiedTime: '2026-12-01T10:00:00Z' },
    { id: '2', name: 'caderno-estudos-backup-v-20261202-100000.json', modifiedTime: '2026-12-02T10:00:00Z' },
    { id: '3', name: 'caderno-estudos-backup-v-20261203-100000.json', modifiedTime: '2026-12-03T10:00:00Z' },
    { id: '4', name: 'caderno-estudos-backup-v-20261204-080000.json', modifiedTime: '2026-12-04T08:00:00Z' },
    { id: '5', name: 'caderno-estudos-backup-v-20261204-090000.json', modifiedTime: '2026-12-04T09:00:00Z' },
    { id: '6', name: 'caderno-estudos-backup-v-20261204-100000.json', modifiedTime: '2026-12-04T10:00:00Z' },
    { id: '7', name: 'caderno-estudos-backup-v-20261204-110000.json', modifiedTime: '2026-12-04T11:00:00Z' },
    { id: 'primary', name: 'caderno-estudos-backup.json', modifiedTime: '2026-12-04T12:00:00Z' },
  ];

  const { kept, toDelete } = selectSnapshotsToPrune(files, MAX_DRIVE_BACKUP_SNAPSHOTS);
  assert.equal(kept.length, 5);
  assert.deepEqual(
    kept.map((f) => f.id),
    ['7', '6', '5', '4', '3']
  );
  assert.deepEqual(
    toDelete.map((f) => f.id),
    ['2', '1']
  );
});
