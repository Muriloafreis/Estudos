# Caderno — Workspace de Estudos

Workspace completo de estudos com motor adaptativo para certificações (Microsoft SC-200, SC-300, AZ-500, SC-401, SC-100, AZ-900, CompTIA Security+, CySA+ e C|SA), flashcards com repetição espaçada (SM-2), anotações no método Cornell, simulados cronometrados, professor particular com grounding oficial, integração com Google Workspace (Drive, Calendar e Classroom) e gamificação adaptada à rotina de plantão **12x36**.

---

## Objetivo

Centralizar o ciclo completo de estudo em um fluxo contínuo sem fricção:

1. **Hoje**: prioriza automaticamente 1 ação principal do dia (revisões vencidas, ponto fraco crítico, meta diária de 90 min ou simulado) junto do próximo evento do Google Calendar.
2. **Materiais (Google Drive)**: lê automaticamente a pasta de estudos a cada sincronização, criando e atualizando matérias, resumos Cornell, baralhos e tarefas sem duplicar registros nem sobrescrever progresso.
3. **Motor Adaptativo e Simulados**: aplica provas cronometradas respeitando os pesos dos domínios oficiais, classifica erros por causa raiz (conceito, pegadinha, confusão entre serviços, atenção), compara pares confundíveis e acompanha tendência entre simulados.
4. **Flashcards (SM-2) e Anotações Cornell**: converte erros de simulado e anotações Cornell em flashcards com 1 clique e revisão prévia antes de salvar.
5. **Rotina 12x36 e Gamificação**: agenda blocos apenas em janelas reais de energia (respeitando plantão e descanso pós-plantão), mantém streak tolerante com dias de descanso e congelamento, ajusta missões semanais à carga de plantões e premia resultados reais de aprendizado.

---

## Arquitetura

```text
├── server.ts                      # Express API + Vite middleware (dev) / static dist (prod)
├── server/
│   ├── authMiddleware.ts          # Verificação de Firebase ID Token (Bearer) por usuário (uid)
│   ├── rateLimiters.ts            # Rate limiting por uid (rotas de IA e API geral)
│   ├── aiBudgetAndAudit.ts        # Orçamento diário de IA por uid e auditoria estruturada sem PII
│   ├── aiJobs.ts                  # Jobs assíncronos de retry com isolamento por ownerUid e TTL
│   ├── requestSchemas.ts          # Validação e normalização de payloads com Zod
│   ├── promptSecurity.ts          # Defesa contra prompt injection indireta (<untrusted_material>)
│   ├── driveQuestionRefExtractor.ts # Extração de questões de referência (PDF/DOCX/TXT) no Drive
│   ├── mockExamFallback.ts        # Gerador local de simulados para contingência (429/offline)
│   └── securityHeaders.ts         # Cabeçalhos Helmet/CSP e política de segurança HTTP
├── src/
│   ├── App.tsx                    # Orquestração de módulos, Pomodoro persistente e sync Drive
│   ├── components/                # Views modulares (Hoje, Tutor, Simulados, Caderno, Drive, etc.)
│   ├── hooks/useStudyStore.ts     # Estado principal com persistência localStorage v4 e tombstones
│   ├── types/study.ts             # Contratos TypeScript do domínio
│   └── utils/
│       ├── adaptiveStudy.ts       # Blueprints oficiais, causas raiz e relatórios de simulado
│       ├── backupSyncEngine.ts    # Checksum SHA-256, merge LWW por entidade e detecção de conflito
│       ├── driveMaterialsAutoSync.ts # Leitura e merge idempotente de materiais do Google Drive
│       ├── gamification.ts        # Calendário 12x36, streak tolerante, alerta 24h e conquistas
│       ├── googleAuth.ts          # OAuth 100% client-side com escopos mínimos (menor privilégio)
│       ├── microsoftNomenclature.ts # Proteção de nomenclatura oficial Microsoft e status de grounding
│       ├── sm2.ts                 # Algoritmo de repetição espaçada SM-2
│       └── storageMigration.ts    # Migrações idempotentes (v1→v4) e tratamento de quota cheia
└── tests/                         # Suíte de testes unitários e de integração (node:test + tsx)
```

### Fluxo de dados e segurança

- **Autenticação e autorização**: todas as rotas `/api/*` (exceto `/api/health`) exigem Firebase ID Token (`Authorization: Bearer <token>`). Jobs assíncronos, rate limit e orçamento diário são isolados por `uid`.
- **Google Workspace OAuth**: tokens OAuth do Google (Drive, Calendar, Classroom) permanecem estritamente em memória no cliente; quando uma rota de backend precisa ler um arquivo do Drive, o token é enviado via cabeçalho `X-Google-Access-Token` sem persistência em servidor.
- **Sincronização multi-dispositivo**: o backup no Google Drive mantém snapshots versionados, checksum SHA-256, proteção contra sobrescrita por estado local vazio e tela de resolução de conflito com merge **last-write-wins (LWW)** por entidade (`updatedAt` + tombstones).
- **Detalhes de privacidade e escopos OAuth**: consulte [`SECURITY.md`](./SECURITY.md).

---

## Variáveis de ambiente

Copie `.env.example` para `.env` e preencha os valores necessários (nunca versione chaves reais):

| Variável | Obrigatória | Padrão | Descrição |
| --- | :---: | --- | --- |
| `GEMINI_API_KEY` | Sim | — | Chave da API Gemini usada exclusivamente no servidor (`/api/*`). |
| `APP_URL` | Não | `http://localhost:3000` | URL base da aplicação em produção/preview. |
| `GEMINI_PRIMARY_MODEL` | Não | `gemini-4-hydrogen` | Override do modelo principal do Gemini. |
| `GEMINI_FALLBACK_MODEL` | Não | `gemini-3.1-flash-lite` | Override do modelo de contingência. |
| `FIREBASE_PROJECT_ID` | Não | `firebase-applet-config.json` | Project ID usado pelo Firebase Admin SDK para validar ID tokens. |
| `RATE_LIMIT_AI_WINDOW_MS` | Não | `60000` | Janela (ms) do rate limiter para rotas de IA. |
| `RATE_LIMIT_AI_MAX` | Não | `20` | Máximo de requisições de IA por `uid` dentro da janela. |
| `RATE_LIMIT_API_WINDOW_MS` | Não | `60000` | Janela (ms) do rate limiter geral da API. |
| `RATE_LIMIT_API_MAX` | Não | `120` | Máximo de requisições gerais por `uid` dentro da janela. |
| `AI_DAILY_MAX_CALLS_PER_USER` | Não | `120` | Limite diário de chamadas de IA por `uid` (dia `America/Sao_Paulo`). |
| `AI_DAILY_MAX_TOKENS_PER_USER` | Não | `500000` | Orçamento diário estimado de tokens por `uid`. |
| `AI_JOB_TTL_MINUTES` | Não | `15` | Tempo de retenção (min) de jobs de retry em memória. |

---

## Como rodar

### Pré-requisitos

- Node.js **20+** (recomendado Node 22)
- npm

### Desenvolvimento local

```bash
# 1. Instale as dependências
npm install

# 2. Configure as variáveis de ambiente
cp .env.example .env
# Edite .env e informe sua GEMINI_API_KEY

# 3. Inicie o servidor full-stack (Express + Vite na porta 3000)
npm run dev
```

Acesse `http://localhost:3000`.

### Build e produção

```bash
npm run build
npm start
```

---

## Como testar

```bash
# Verificação estática de tipos (TypeScript)
npm run lint

# Suíte completa de testes automatizados
npm test

# Build de produção (Vite)
npm run build
```

A suíte em `tests/` cobre:

- Segurança de API: autenticação Bearer, autorização por `uid` nos jobs, rate limit por usuário, orçamento diário, cabeçalhos HTTP e defesa contra prompt injection;
- Validação de entrada (Zod) e escopos OAuth mínimos;
- Persistência e sincronização: migrações de storage `v1→v4`, tratamento de `QuotaExceededError`, checksum SHA-256, merge LWW por entidade e merge idempotente de materiais do Drive;
- Motor adaptativo e flashcards: algoritmo SM-2, blueprints e cálculo de domínio por simulado, causas raiz, nomenclatura Microsoft e extração de questões de referência;
- UX e rotina 12x36: ação principal de "Hoje", busca global, tratamento de HTTP 429, calendário 12x36, streak tolerante, alerta 24h com respeito a plantão/descanso e opt-in explícito de e-mail.

---

## Licença

Distribuído sob a licença MIT. Veja [`LICENSE`](./LICENSE) para mais detalhes.
