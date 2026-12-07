import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { AnalyzeDriveMaterialsBodySchema } from '../server/requestSchemas';
import { extractDocxXmlText } from '../server/driveQuestionRefExtractor';
import {
  assertValidDriveId,
  isDriveScopeOrTokenAuthError,
  isValidDriveId,
} from '../src/utils/googleDrive';
import { uploadDriveBackupMultipart, type CloudBackupPayload } from '../src/utils/googleDriveBackup';
import { attachBackupChecksum } from '../src/utils/backupSyncEngine';

function buildMinimalZipWithDeflateEntry(entryName: string, rawPayload: Buffer): Buffer {
  const compressed = deflateRawSync(rawPayload);
  const nameBuf = Buffer.from(entryName, 'utf8');
  const header = Buffer.alloc(30);
  header.writeUInt32LE(0x04034b50, 0); // local file header signature
  header.writeUInt16LE(20, 4); // version needed
  header.writeUInt16LE(0, 6); // flags
  header.writeUInt16LE(8, 8); // deflate compression
  header.writeUInt32LE(compressed.length, 18); // compressed size
  header.writeUInt32LE(rawPayload.length, 22); // uncompressed size
  header.writeUInt16LE(nameBuf.length, 26); // file name length
  header.writeUInt16LE(0, 28); // extra field length
  return Buffer.concat([header, nameBuf, compressed]);
}

test('AnalyzeDriveMaterialsBodySchema rejeita IDs malformados ou com tentativa de injeção de query', () => {
  const badInjection = AnalyzeDriveMaterialsBodySchema.safeParse({
    folderName: 'estudos',
    files: [
      {
        id: "' or '1'='1",
        name: 'prova.pdf',
        mimeType: 'application/pdf',
        folderPath: 'estudos',
      },
    ],
  });
  assert.equal(badInjection.success, false);

  const badTraversal = AnalyzeDriveMaterialsBodySchema.safeParse({
    folderName: 'estudos',
    files: [
      {
        id: '../../etc/passwd',
        name: 'prova.pdf',
        mimeType: 'application/pdf',
        folderPath: 'estudos',
      },
    ],
  });
  assert.equal(badTraversal.success, false);

  const valid = AnalyzeDriveMaterialsBodySchema.safeParse({
    folderName: 'estudos',
    files: [
      {
        id: '1AbCdEfGhIjKlMnOpQrStUvWxYz_09',
        name: 'prova.pdf',
        mimeType: 'application/pdf',
        folderPath: 'estudos',
      },
    ],
  });
  assert.equal(valid.success, true);
});

test('isValidDriveId e assertValidDriveId bloqueiam strings fora do formato do Google Drive', () => {
  assert.equal(isValidDriveId('root'), true);
  assert.equal(isValidDriveId('1AbC_dEf-90123'), true);
  assert.equal(isValidDriveId("' or trashed = false --"), false);
  assert.equal(isValidDriveId('../files/123'), false);
  assert.throws(() => assertValidDriveId("' or '1'='1"), /inválido/i);
});

test('extractDocxXmlText extrai texto válido e bloqueia descompressão acima do limite de 2 MB (ZIP bomb guard)', () => {
  const validXml = Buffer.from(
    '<w:document><w:body><w:p><w:r><w:t>Questao 1 SC-200 Sentinel</w:t></w:r></w:p></w:body></w:document>',
    'utf8'
  );
  const validDocx = buildMinimalZipWithDeflateEntry('word/document.xml', validXml);
  assert.equal(extractDocxXmlText(validDocx), 'Questao 1 SC-200 Sentinel');

  // Small compressed entry (>2.5 MB uncompressed zeros) must be rejected safely without throwing
  const oversizedXml = Buffer.alloc(2.5 * 1024 * 1024, 0x41);
  const zipBombDocx = buildMinimalZipWithDeflateEntry('word/document.xml', oversizedXml);
  assert.ok(zipBombDocx.length < 20_000);
  assert.equal(extractDocxXmlText(zipBombDocx), null);
});

test('uploadDriveBackupMultipart faz fallback automático para raiz do Drive quando pasta compartilhada retorna 403', async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; method: string; body: string }> = [];

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method || 'GET';
    const body = typeof init?.body === 'string' ? init.body : '';
    calls.push({ url, method, body });

    if (calls.length === 1) {
      return new Response(
        JSON.stringify({ error: { errors: [{ reason: 'forbidden' }], message: 'Insufficient permission for parent folder' } }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      );
    }

    return new Response(
      JSON.stringify({
        id: 'backup_root_file_123',
        name: 'caderno-estudos-backup.json',
        modifiedTime: '2026-12-07T12:00:00.000Z',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  try {
    const basePayload: CloudBackupPayload = {
      backupVersion: 1,
      updatedAt: '2026-12-07T12:00:00.000Z',
      subjects: [],
      decks: [],
      notes: [],
      cards: [],
      tasks: [],
      sessions: [],
      settings: {
        focusMinutes: 25,
        shortBreakMinutes: 5,
        longBreakMinutes: 15,
        soundEnabled: true,
        dailyGoalMinutes: 60,
        theme: 'light',
      },
    };
    const payload = attachBackupChecksum(basePayload);

    assert.equal(
      isDriveScopeOrTokenAuthError(403, 'Insufficient permission for parent folder'),
      false
    );

    const uploaded = await uploadDriveBackupMultipart('fake-token', payload, {
      folderId: 'shared_readonly_folder_id_123',
    });

    assert.equal(uploaded.id, 'backup_root_file_123');
    assert.equal(calls.length, 2);
    assert.ok(calls[0].body.includes('shared_readonly_folder_id_123'));
    assert.ok(!calls[1].body.includes('shared_readonly_folder_id_123'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});
