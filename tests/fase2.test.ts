import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  CALENDAR_SCOPES,
  CLASSROOM_SCOPES,
  DISALLOWED_EXCESS_SCOPES,
  DRIVE_SCOPES,
  MINIMAL_OAUTH_SCOPES,
  OAUTH_SCOPE_DESCRIPTORS,
  getScopesForFeatures,
} from '../src/utils/oauthScopes.ts';

test('FASE 2 - Escopos OAuth minimos sao unicos, justificados e sem permissoes excessivas', () => {
  assert.equal(MINIMAL_OAUTH_SCOPES.length, 13);
  assert.equal(
    new Set(MINIMAL_OAUTH_SCOPES).size,
    MINIMAL_OAUTH_SCOPES.length,
    'Nao deve haver escopos duplicados'
  );

  for (const desc of OAUTH_SCOPE_DESCRIPTORS) {
    assert.ok(desc.scope.startsWith('https://www.googleapis.com/auth/'));
    assert.ok(desc.justification.trim().length >= 15);
  }

  for (const forbidden of DISALLOWED_EXCESS_SCOPES) {
    assert.equal(
      MINIMAL_OAUTH_SCOPES.includes(forbidden),
      false,
      `Escopo excessivo nao permitido: ${forbidden}`
    );
  }
});

test('FASE 2 - Agrupamento modular de escopos por recurso funciona corretamente', () => {
  assert.deepEqual(getScopesForFeatures(['drive']), DRIVE_SCOPES);
  assert.deepEqual(getScopesForFeatures(['calendar']), CALENDAR_SCOPES);
  assert.deepEqual(getScopesForFeatures(['classroom']), CLASSROOM_SCOPES);

  assert.equal(DRIVE_SCOPES.length, 2);
  assert.equal(CALENDAR_SCOPES.length, 4);
  assert.equal(CLASSROOM_SCOPES.length, 7);

  const combined = getScopesForFeatures(['drive', 'calendar', 'classroom']);
  assert.deepEqual(combined, [...MINIMAL_OAUTH_SCOPES]);
});

test('FASE 2 - googleAuth.ts e SECURITY.md refletem politica de menor privilegio', () => {
  const googleAuthSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/utils/googleAuth.ts'),
    'utf8'
  );
  for (const forbidden of DISALLOWED_EXCESS_SCOPES) {
    assert.equal(
      googleAuthSrc.includes(forbidden),
      false,
      `googleAuth.ts nao deve conter escopo excessivo: ${forbidden}`
    );
  }
  assert.ok(googleAuthSrc.includes('MINIMAL_OAUTH_SCOPES'));

  const securityDoc = fs.readFileSync(
    path.resolve(process.cwd(), 'SECURITY.md'),
    'utf8'
  );
  assert.ok(securityDoc.includes('verifyIdToken'));
  assert.ok(securityDoc.includes('X-Google-Access-Token'));
  assert.ok(securityDoc.includes('gmail.send'));
  assert.ok(securityDoc.includes('untrusted_material'));
  assert.ok(securityDoc.includes('GEMINI_API_KEY'));
  assert.ok(securityDoc.includes('AI_DAILY_MAX_CALLS_PER_USER'));
});
