import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { createSeedState } from '../src/data/seedData';
import {
  attachBackupChecksum,
  type CloudBackupPayload,
  mergeCloudBackupsLww,
} from '../src/utils/backupSyncEngine';
import {
  type DriveQuestionReference,
  isSc200StudyContext,
  isSecurityBrainFolderName,
  parseQuestionsFromPlainText,
  scoreDriveQuestionFileCandidate,
  selectReferenceQuestionsForPrompt,
  toDriveQuestionRefPromptPayload,
} from '../src/utils/driveQuestionRef';
import {
  buildDriveQuestionReferencePromptBlock,
  extractDocxXmlText,
} from '../server/driveQuestionRefExtractor';
import {
  ExtractDriveQuestionRefBodySchema,
  TutorChatBodySchema,
} from '../server/requestSchemas';

function makeMinimalZipWithDocxXml(xmlContent: string): Buffer {
  const nameBuf = Buffer.from('word/document.xml', 'utf8');
  const compressed = deflateRawSync(Buffer.from(xmlContent, 'utf8'));
  const header = Buffer.alloc(30);
  header.writeUInt32LE(0x04034b50, 0); // local file header signature
  header.writeUInt16LE(20, 4); // version needed
  header.writeUInt16LE(0, 6); // flags
  header.writeUInt16LE(8, 8); // deflate compression method
  header.writeUInt32LE(compressed.length, 18); // compressed size
  header.writeUInt32LE(Buffer.byteLength(xmlContent, 'utf8'), 22); // uncompressed size
  header.writeUInt16LE(nameBuf.length, 26);
  header.writeUInt16LE(0, 28);
  return Buffer.concat([header, nameBuf, compressed]);
}

function makeSampleSc200Ref(syncedAt = '2026-12-01T10:00:00.000Z'): DriveQuestionReference {
  return {
    id: 'dqr-SC-200-abc123456789',
    examCode: 'SC-200',
    fileId: '1AbCdEfGhIjKlMnOpQrStUvWxYz12345',
    fileName: 'SC-200 Perguntas Praticas.pdf',
    mimeType: 'application/pdf',
    folderPath: 'Security Brain/Microsoft/SC-200',
    webViewLink: 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz12345/view',
    syncedAt,
    totalExtracted: 3,
    styleNotes: 'Questões situacionais com foco em KQL, Microsoft Sentinel e Defender XDR.',
    items: [
      {
        id: 'q1',
        domain: 'Gerenciar um ambiente de operações de segurança',
        subtopic: 'Microsoft Sentinel analytics rules',
        stem: 'Você precisa correlacionar alertas do Microsoft Defender XDR com logs do firewall em tempo quase real usando uma regra de análise no Microsoft Sentinel.',
        correctConcept: 'Scheduled analytics rule com consulta KQL usando join/union e entidades mapeadas',
        distractors: ['NRT rule com múltiplas tabelas sem suporte', 'Data collection rule simples'],
        explanationHint: 'NRT possui limitações para joins complexos entre múltiplas tabelas.',
      },
      {
        id: 'q2',
        domain: 'Investigar e responder a ameaças usando KQL',
        subtopic: 'DeviceProcessEvents threat hunting',
        stem: 'Um analista SOC investiga execução suspeita de PowerShell codificado nos endpoints via Advanced Hunting no portal Microsoft Defender.',
        correctConcept: 'Consultar a tabela DeviceProcessEvents filtrando ProcessCommandLine em KQL',
        distractors: ['Consultar apenas SigninLogs no Entra ID', 'Criar um workbook de inventário'],
        explanationHint: 'DeviceProcessEvents registra criação de processos e linha de comando no Defender for Endpoint.',
      },
      {
        id: 'q3',
        domain: 'Proteger recursos com Microsoft Defender for Cloud',
        subtopic: 'Just-in-Time VM access',
        stem: 'Você precisa reduzir a superfície de ataque RDP em máquinas virtuais do Azure mantendo acesso administrativo temporário auditável.',
        correctConcept: 'Habilitar Just-in-Time (JIT) VM access no Microsoft Defender for Cloud',
        distractors: ['Abrir porta 3389 permanentemente no NSG', 'Usar Azure Bastion sem RBAC'],
      },
    ],
  };
}

test('Security Brain folder & SC-200 context matching work accurately', () => {
  assert.equal(isSecurityBrainFolderName('Security Brain'), true);
  assert.equal(isSecurityBrainFolderName('Meus Estudos / security_brain / Certs'), true);
  assert.equal(isSecurityBrainFolderName('Estudos Gerais'), false);

  assert.equal(isSc200StudyContext({ certificationName: 'Microsoft SC-200 Security Operations' }), true);
  assert.equal(isSc200StudyContext({ subjectName: 'Preparatório sc200 Sentinel' }), true);
  assert.equal(isSc200StudyContext({ certificationName: 'SC-300', subjectName: 'Microsoft Entra ID' }), false);
});

test('scoreDriveQuestionFileCandidate prioritizes SC-200 question files inside Security Brain and ignores backups', () => {
  const backup = scoreDriveQuestionFileCandidate(
    { name: 'caderno-estudos-backup.json', mimeType: 'application/json' },
    'SC-200',
    'Security Brain'
  );
  assert.equal(backup.score, -1);

  const img = scoreDriveQuestionFileCandidate(
    { name: 'sc-200-diagrama.png', mimeType: 'image/png' },
    'SC-200',
    'Security Brain'
  );
  assert.equal(img.score, -1);

  const sc200Questions = scoreDriveQuestionFileCandidate(
    { name: 'SC-200 Perguntas e Simulados.pdf', mimeType: 'application/pdf' },
    'SC-200',
    'Security Brain/Microsoft'
  );
  const sc300Notes = scoreDriveQuestionFileCandidate(
    { name: 'SC-300 Perguntas.pdf', mimeType: 'application/pdf' },
    'SC-200',
    'Security Brain/Microsoft'
  );
  assert.equal(sc200Questions.fromSecurityBrain, true);
  assert.ok(sc200Questions.score > sc300Notes.score);
  assert.ok(sc200Questions.score >= 100);
});

test('parseQuestionsFromPlainText extracts numbered questions, options, answer and explanation', () => {
  const sampleText = `
1. Sua equipe SOC precisa detectar força bruta no Microsoft Entra ID no Microsoft Sentinel usando KQL. Qual tabela deve ser consultada?
A) SigninLogs
B) DeviceProcessEvents
C) SecurityAlert
D) AzureDiagnostics
Answer: A
Explanation: SigninLogs armazena eventos de logon interativos e não interativos do Microsoft Entra ID.

Pergunta 2: Qual recurso do Microsoft Defender for Endpoint isola imediatamente um host comprometido da rede?
A) Live Response
B) Isolate device
C) Threat Analytics
D) Attack Surface Reduction
Gabarito: B) Isolate device
Justificativa: Isolate device mantém comunicação apenas com o serviço Defender.
`;

  const items = parseQuestionsFromPlainText(sampleText, { examCode: 'SC-200' });
  assert.equal(items.length, 2);
  assert.match(items[0].stem, /SigninLogs|força bruta/i);
  assert.equal(items[0].correctConcept, 'SigninLogs');
  assert.equal(items[0].distractors.length, 3);
  assert.match(items[0].explanationHint ?? '', /Microsoft Entra ID/i);

  assert.equal(items[1].correctConcept, 'Isolate device');
  assert.match(items[1].explanationHint ?? '', /Defender/i);
});

test('selectReferenceQuestionsForPrompt prioritizes topic match and rotates away from recently seen stems', () => {
  const ref = makeSampleSc200Ref();

  const kqlPicked = selectReferenceQuestionsForPrompt(ref, {
    userMessage: 'Quero treinar DeviceProcessEvents PowerShell Advanced Hunting',
    maxItems: 1,
  });
  assert.equal(kqlPicked[0].id, 'q2');

  const rotatedPicked = selectReferenceQuestionsForPrompt(ref, {
    userMessage: 'Me faça uma próxima questão sobre SC-200',
    recentTexts: [ref.items[0].stem, ref.items[1].stem],
    maxItems: 1,
  });
  assert.equal(rotatedPicked[0].id, 'q3');

  const payload = toDriveQuestionRefPromptPayload(ref, { maxItems: 2 });
  assert.ok(payload);
  assert.equal(payload.items.length, 2);
  assert.equal(payload.examCode, 'SC-200');
});

test('server Zod schemas validate ExtractDriveQuestionRefBodySchema and TutorChatBodySchema with driveQuestionReference', () => {
  const validExtract = ExtractDriveQuestionRefBodySchema.safeParse({
    examCode: 'SC-200',
    file: {
      id: '1AbCdEfGhIjKlMnOpQrStUvWxYz12345',
      name: 'SC-200 Perguntas.pdf',
      mimeType: 'application/pdf',
      folderPath: 'Security Brain',
    },
  });
  assert.equal(validExtract.success, true);

  const badFileId = ExtractDriveQuestionRefBodySchema.safeParse({
    examCode: 'SC-200',
    file: {
      id: '../etc/passwd',
      name: 'bad.txt',
      mimeType: 'text/plain',
    },
  });
  assert.equal(badFileId.success, false);

  const validChat = TutorChatBodySchema.safeParse({
    tutorTarget: { mode: 'certificacao', certificationName: 'Microsoft SC-200' },
    userMessage: 'Me faça uma pergunta estilo SC-200',
    driveQuestionReference: toDriveQuestionRefPromptPayload(makeSampleSc200Ref(), { maxItems: 2 }),
  });
  assert.equal(validChat.success, true);
});

test('extractDocxXmlText reads word/document.xml from docx buffer and prompt block isolates untrusted content', () => {
  const docxBuf = makeMinimalZipWithDocxXml(
    '<w:document><w:body><w:p><w:r><w:t>1. Questao sobre Microsoft Sentinel &amp; KQL</w:t></w:r></w:p></w:body></w:document>'
  );
  const extracted = extractDocxXmlText(docxBuf);
  assert.ok(extracted);
  assert.match(extracted, /Microsoft Sentinel & KQL/);

  const refPayload = toDriveQuestionRefPromptPayload(makeSampleSc200Ref(), { maxItems: 2 });
  const sc200Prompt = buildDriveQuestionReferencePromptBlock(refPayload, 'SC-200');
  assert.match(sc200Prompt.promptBlock, /<untrusted_material source="referencia_perguntas_drive">/);
  assert.ok(sc200Prompt.refSource?.uri.startsWith('https://drive.google.com/'));

  // Must not leak SC-200 questions into SC-300 context
  const sc300Prompt = buildDriveQuestionReferencePromptBlock(refPayload, 'SC-300');
  assert.equal(sc300Prompt.promptBlock, '');
  assert.equal(sc300Prompt.refSource, null);

  // Must strip unsafe URL protocols from refSource
  const unsafeRef = { ...refPayload!, webViewLink: 'javascript:alert(1)' };
  const unsafePrompt = buildDriveQuestionReferencePromptBlock(unsafeRef, 'SC-200');
  assert.equal(unsafePrompt.refSource, null);
});

test('mergeCloudBackupsLww preserves and merges driveQuestionRefs by newest syncedAt', () => {
  const seed = createSeedState();
  const olderRef = makeSampleSc200Ref('2026-12-01T10:00:00.000Z');
  const newerRef: DriveQuestionReference = {
    ...makeSampleSc200Ref('2026-12-05T15:30:00.000Z'),
    fileName: 'SC-200 Banco Atualizado v2.pdf',
  };

  const local: CloudBackupPayload = attachBackupChecksum({
    ...seed,
    backupVersion: 1,
    syncFormatVersion: 2,
    updatedAt: '2026-12-01T10:00:00.000Z',
    driveQuestionRefs: [olderRef],
  });

  const remote: CloudBackupPayload = attachBackupChecksum({
    ...seed,
    backupVersion: 1,
    syncFormatVersion: 2,
    updatedAt: '2026-12-05T15:30:00.000Z',
    driveQuestionRefs: [newerRef],
  });

  const result = mergeCloudBackupsLww(local, remote);
  assert.ok(result.merged.driveQuestionRefs);
  assert.equal(result.merged.driveQuestionRefs.length, 1);
  assert.equal(result.merged.driveQuestionRefs[0].fileName, 'SC-200 Banco Atualizado v2.pdf');
});
