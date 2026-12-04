# Política e Arquitetura de Segurança — Caderno — Workspace de Estudos

Este documento descreve os controles de segurança implementados no aplicativo **Caderno — Workspace de Estudos** (frontend em React 19 + TypeScript + Vite e backend Express em `server.ts`), suas decisões de escopo OAuth e as limitações conhecidas.

---

## 1. Modelo de Autenticação e Separação de Tokens

- **Autenticação unificada no backend (`server/authMiddleware.ts`):**
  - Todas as rotas sob `/api/*` — com exceção explícita de `GET /api/health` — exigem cabeçalho `Authorization: Bearer <Firebase ID Token>`.
  - O token é validado no servidor via `firebase-admin/auth` (`verifyIdToken`), associando `req.authUser = { uid, email }` a cada requisição. Requisições sem token ou com token inválido/expirado recebem `401 Unauthorized`.
  - O frontend injeta automaticamente o Firebase ID token por meio do wrapper `src/utils/apiClient.ts` (`apiFetch`), renovando o token uma única vez com `getIdToken(true)` em caso de `401`.
- **Separação do token OAuth do Google Workspace:**
  - O token OAuth de acesso às APIs do Google (Drive, Calendar, Classroom) é mantido **exclusivamente em memória** (`cachedAccessToken` em `src/utils/googleAuth.ts`) e nunca é gravado em `localStorage` ou `sessionStorage`.
  - Na rota `/api/analyze-drive-materials`, a autenticação do app continua no cabeçalho `Authorization: Bearer <Firebase ID Token>` e o token OAuth do Drive é enviado em `X-Google-Access-Token`.
- **Isolamento de jobs e caches por `uid` (`server/aiJobs.ts` e `server.ts`):**
  - Jobs assíncronos de nova tentativa (`/api/ai-jobs/:jobId`) usam identificadores gerados via `crypto.randomUUID()`, gravam o `ownerUid` criador e retornam `404` para qualquer outro `uid`.
  - Jobs expiram automaticamente conforme `AI_JOB_TTL_MINUTES` (padrão: 15 minutos).
  - Caches em memória no backend (como consulta a documentação oficial) são particionados por `uid`.

---

## 2. Escopos OAuth Google (Princípio do Menor Privilégio)

Os escopos solicitados ao provedor Google (`src/utils/oauthScopes.ts` e `src/utils/googleAuth.ts`) foram reduzidos de 44 escopos amplos para **13 escopos mínimos** mapeados 1-para-1 às chamadas realmente executadas pelo aplicativo:

| Serviço | Escopo solicitado | Finalidade verificada no código |
| :--- | :--- | :--- |
| Drive | `drive.readonly` | Listar pastas e ler/exportar materiais da pasta selecionada (`src/utils/googleDrive.ts`). |
| Drive | `drive.file` | Criar e atualizar apenas `caderno-estudos-backup.json` (`src/utils/googleDriveBackup.ts`). |
| Calendar | `calendar.calendarlist.readonly` | Listar calendários do usuário (`listUserCalendars`). |
| Calendar | `calendar.calendars` | Criar calendário secundário dedicado aos estudos (`createSecondaryCalendar`). |
| Calendar | `calendar.events` | Listar, criar, editar e remover eventos/lembretes 12x36 (`createCalendarEvent` etc.). |
| Calendar | `calendar.freebusy` | Consultar disponibilidade de horários (`queryFreeBusy`). |
| Classroom | `classroom.courses.readonly` | Listar turmas do usuário em modo leitura (`listClassroomCourses`). |
| Classroom | `classroom.coursework.me` | Ler atividades e entregar/reabrir apenas submissões próprias (`userId=me`). |
| Classroom | `classroom.courseworkmaterials` | Ler e publicar materiais de aula da turma. |
| Classroom | `classroom.announcements` | Ler, publicar e excluir avisos da turma. |
| Classroom | `classroom.topics` | Listar e criar tópicos da turma. |
| Classroom | `classroom.rosters.readonly` | Listar professores e participantes em modo leitura. |
| Classroom | `classroom.profile.emails` | Exibir e-mail dos participantes na aba Classroom. |

**Escopos sensíveis/excessivos explicitamente removidos (`DISALLOWED_EXCESS_SCOPES`):**
- `gmail.send` (substituído por lembretes preventivos locais e no Google Calendar).
- `calendar` (acesso irrestrito), `calendar.acls`, `calendar.acls.readonly`, `calendar.settings.readonly`.
- `classroom.addons.*`, `classroom.push-notifications`, `classroom.guardianlinks.*`, `classroom.coursework.students*`, `classroom.student-submissions.students.readonly`, `classroom.courses` (escrita), `classroom.rosters` (escrita), `classroom.profile.photos` e pares `.readonly` redundantes.

> **Plano futuro (v2 pós-provas):** substituir `drive.readonly` pela seleção pontual via **Google Picker** combinada com `drive.file`, eliminando a leitura ampla do Drive quando o navegador de pastas completo não for mais necessário.

---

## 3. Proteção de Segredos e Chaves de API

- `GEMINI_API_KEY` é lida exclusivamente no servidor (`server.ts`) a partir de variáveis de ambiente; nenhuma chave privada é prefixada com `VITE_` ou empacotada no bundle do cliente.
- Configurações de ambiente ficam documentadas apenas em `.env.example` (sem segredos reais). Arquivos `.env` locais devem permanecer fora do controle de versão.

---

## 4. Rate Limiting, Orçamento Diário e Auditoria

- **Rate limit por `uid` (`server/rateLimiters.ts`):**
  - Rotas de IA (`/api/tutor/*`, `/api/caderno/generate-board`, `/api/research-materials`, `/api/analyze-drive-materials`): janela configurável via `RATE_LIMIT_AI_WINDOW_MS` e `RATE_LIMIT_AI_MAX` (padrão: 20 req/min).
  - Demais rotas de API (`/api/ai-jobs/*`): janela via `RATE_LIMIT_API_WINDOW_MS` e `RATE_LIMIT_API_MAX` (padrão: 120 req/min).
  - Respostas `429` retornam `Retry-After` e mensagem em português do Brasil.
- **Orçamento diário por usuário (`server/aiBudgetAndAudit.ts`):**
  - Contabiliza chamadas e tokens estimados por `uid` no dia em `America/Sao_Paulo` (`AI_DAILY_MAX_CALLS_PER_USER` padrão 120; `AI_DAILY_MAX_TOKENS_PER_USER` padrão 500.000).
- **Log estruturado de auditoria (`ai_audit`):**
  - Registra apenas `timestamp`, `uid`, `route`, `model`, `latencyMs`, `status` e `estimatedTokens`. Nenhum prompt, anotação, arquivo do Drive ou resposta do aluno é gravado em log.

---

## 5. Validação de Entrada, Anti-Prompt Injection e Cabeçalhos HTTP

- **Limites de payload e schemas `zod` (`server/requestSchemas.ts`):**
  - Limite global antigo de 10 MB removido; cada rota usa parser restrito (`64kb`, `256kb`, `512kb` ou `1mb`) e validação `zod` antes de qualquer chamada ao Gemini.
- **Defesa contra prompt injection indireta (`server/promptSecurity.ts`):**
  - Todo conteúdo vindo de arquivos do Drive, anotações, flashcards, histórico e URLs cadastradas é sanitizado (remoção de caracteres de controle e neutralização de tags `</untrusted_material>`) e envolvido em `<untrusted_material source="...">...</untrusted_material>` acompanhado de regra explícita de sistema.
  - A análise do Drive (`src/components/DriveMaterialsView.tsx`) não aplica alterações silenciosamente ao estado ou ao backup no Drive: exige clique explícito de confirmação do usuário.
- **Sanitização de links e cabeçalhos HTTP:**
  - Links externos gerados ou salvos passam por `toSafeExternalUrl` (`src/utils/urlSafety.ts`), permitindo apenas `http:` e `https:`.
  - `server/securityHeaders.ts` aplica `helmet` com Política de Segurança de Conteúdo (CSP), `object-src 'none'` e `Cross-Origin-Opener-Policy: same-origin-allow-popups` para compatibilidade com o popup de login do Google e iframe de preview.

---

## 6. Persistência Local e Migrações Seguras

- As chaves de `localStorage` existentes (`caderno_study_workspace_v1`, `caderno_tutor_target_v1`, `caderno_inactivity_alert_config_v1`) e o formato do backup `caderno-estudos-backup.json` são preservados.
- Evoluções de schema passam por `src/utils/storageMigration.ts` com `schemaVersion`, snapshot pré-migração imutável (`caderno_study_pre_migration_snapshot_v1`) e detecção explícita de `QuotaExceededError`.

---

## 7. Limitações Conhecidas e Boas Práticas de Operação

1. **Estado em memória no servidor:** contadores de rate limit, orçamento diário e jobs residem na memória do processo Node.js. Em deploy com múltiplas réplicas (ex.: Cloud Run com escala horizontal > 1), será necessário substituir por store compartilhado (Redis ou Firestore).
2. **Isolamento no navegador:** os dados de estudo ficam no `localStorage` da origem do navegador; utilize perfis separados do navegador caso compartilhe a máquina.
3. **Verificações recomendadas antes de publicar alterações:**
   - Executar `npm run lint` (`tsc --noEmit`), `npm run build` e os testes em `tests/`.
   - Definir `FIREBASE_PROJECT_ID`, `GEMINI_API_KEY` e limites `AI_DAILY_*` no ambiente de destino (nunca em arquivos versionados).
