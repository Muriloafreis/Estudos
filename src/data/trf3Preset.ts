import { GeneratedSubjectPlan } from '../hooks/useStudyStore';
import { Subject, Trf3TechnicianArea, TutorTargetConfig } from '../types/study';

export interface MicrosoftTrailStage {
  stage: 0 | 1 | 2 | 3 | 4 | 5;
  code: 'AZ-900' | 'SC-200' | 'SC-300' | 'AZ-500' | 'SC-401' | 'SC-100';
  roleTitle: string;
  targetValue: string;
  subjectName: string;
  color: string;
  badgeLabel: string;
  pillarLabel: string;
  domainsSummary: string;
  rationale: string;
  previousStageConnection: string;
  chatPrompts: {
    quizLabel: string;
    quizMessage: string;
    socraticLabel: string;
    socraticMessage: string;
    plan25Label: string;
    plan25Message: string;
  };
  cadernoTopics: string[];
  plannerTasks: Array<{
    title: string;
    estimatedMinutes: number;
    priority: 'high' | 'medium' | 'low';
  }>;
}

export const MICROSOFT_SECURITY_TRAIL: MicrosoftTrailStage[] = [
  {
    stage: 0,
    code: 'AZ-900',
    roleTitle: 'Fundamentos do Azure',
    targetValue: 'Fundamentos do Azure (Microsoft AZ-900)',
    subjectName: '0. Fundamentos do Azure (Microsoft AZ-900)',
    color: '#0F766E',
    badgeLabel: 'Etapa 0 · Base Cloud',
    pillarLabel: 'Fundamentos de Nuvem',
    domainsSummary: 'Conceitos de nuvem, IaaS/PaaS/SaaS, arquitetura Azure, governança, identidade e custos',
    rationale: 'Alicerce conceitual: domina o modelo de nuvem, responsabilidade compartilhada e serviços core antes da trilha de segurança.',
    previousStageConnection:
      'Porta de entrada da trilha Microsoft: consolida modelo de responsabilidade compartilhada, IaaS/PaaS/SaaS, regiões/zonas, Entra ID, RBAC, Azure Policy e gestão de custos para acelerar SC-200, SC-300 e AZ-500.',
    chatPrompts: {
      quizLabel: 'Simular questão AZ-900: Conceitos Cloud, Arquitetura e Governança',
      quizMessage:
        'Quero fazer um simulado diagnóstico da Etapa 0 (Microsoft AZ-900 — Fundamentos do Azure). Comece com 1 questão objetiva sobre Responsabilidade Compartilhada, IaaS/PaaS/SaaS, Regiões/Zonas de Disponibilidade, RBAC ou Azure Policy e explique a pegadinha.',
      socraticLabel: 'Estudar o que mais cai na AZ-900 (Nuvem, Serviços Core e Governança)',
      socraticMessage:
        'Me explique os tópicos de maior incidência e as pegadinhas clássicas da Etapa 0 (Microsoft AZ-900: modelo de responsabilidade compartilhada, CapEx vs OpEx, IaaS/PaaS/SaaS, computação/rede/armazenamento Azure, Entra ID, RBAC, Azure Policy e calculadora de preços), um ponto por vez.',
      plan25Label: 'Roteiro de 25 min: Responsabilidade Compartilhada, Serviços Core e Policy (AZ-900)',
      plan25Message:
        'Monte um roteiro rápido de 25 minutos focado na Etapa 0 (Microsoft AZ-900: conceitos de nuvem, arquitetura Azure e governança/custos) preparando a base para a trilha de segurança, e me faça a primeira pergunta.',
    },
    cadernoTopics: [
      'Modelo de Responsabilidade Compartilhada e IaaS vs PaaS vs SaaS (AZ-900)',
      'Arquitetura física e lógica Azure: Regiões, Availability Zones, Resource Groups e Subscriptions',
      'Identidade e Governança no Azure: Microsoft Entra ID, RBAC, Azure Policy e Locks',
      'Gestão de Custos, SLA, CapEx vs OpEx e ferramentas de monitoramento (AZ-900)',
    ],
    plannerTasks: [
      {
        title: 'Mapear Responsabilidade Compartilhada e diferenças IaaS/PaaS/SaaS — Etapa 0 (AZ-900)',
        estimatedMinutes: 25,
        priority: 'high',
      },
      {
        title: 'Revisar Regiões/Zonas, RBAC, Azure Policy e Locks de recursos — Etapa 0 (AZ-900)',
        estimatedMinutes: 25,
        priority: 'medium',
      },
    ],
  },
  {
    stage: 1,
    code: 'SC-200',
    roleTitle: 'Analista de Operações de Segurança',
    targetValue: 'Analista de Operações de Segurança (Microsoft SC-200)',
    subjectName: '1. Analista de Operações de Segurança (Microsoft SC-200)',
    color: '#1D4ED8',
    badgeLabel: 'Etapa 1 · Foco Atual',
    pillarLabel: 'Base Operacional',
    domainsSummary: 'Detecção, investigação, KQL, Microsoft Sentinel e Defender XDR',
    rationale: 'Base operacional: ler telemetria, investigar incidentes e caçar ameaças em tempo real.',
    previousStageConnection:
      'Conecta-se à Etapa 0 (AZ-900): transforma os serviços Azure e o modelo de responsabilidade compartilhada em telemetria real com KQL, triagem no Defender XDR e automação no Sentinel.',
    chatPrompts: {
      quizLabel: 'Simular questão SC-200: KQL, Sentinel e Defender XDR',
      quizMessage:
        'Quero fazer um simulado diagnóstico da Etapa 1 (Microsoft SC-200 — Analista de Operações de Segurança). Comece com 1 questão prática envolvendo detecção, KQL, Microsoft Sentinel ou Microsoft Defender XDR e explique a pegadinha.',
      socraticLabel: 'Estudar o que mais cai na SC-200 (KQL, Sentinel e XDR) passo a passo',
      socraticMessage:
        'Me explique os tópicos de maior incidência e as pegadinhas clássicas da Etapa 1 (Microsoft SC-200: KQL, Microsoft Sentinel, Defender XDR e investigação de incidentes), um ponto por vez.',
      plan25Label: 'Roteiro de 25 min: triagem SOC, hunting KQL e playbooks (SC-200)',
      plan25Message:
        'Monte um roteiro rápido de 25 minutos focado na Etapa 1 (Microsoft SC-200: detecção, investigação, KQL, Sentinel e Defender XDR) e comece me fazendo a primeira pergunta prática.',
    },
    cadernoTopics: [
      'KQL essencial para SOC (where, summarize, join, project) — SC-200',
      'Arquitetura Microsoft Sentinel: Data Connectors, Analytics Rules e Playbooks',
      'Microsoft Defender XDR: correlação entre Endpoint, Email e Identidade',
      'Threat Hunting e matriz MITRE ATT&CK na investigação operacional (SC-200)',
    ],
    plannerTasks: [
      {
        title: 'Praticar operadores KQL no Sentinel (summarize, join, parse) — Etapa 1 (SC-200)',
        estimatedMinutes: 35,
        priority: 'high',
      },
      {
        title: 'Mapear fluxo de investigação de incidentes no Defender XDR + Sentinel — Etapa 1 (SC-200)',
        estimatedMinutes: 25,
        priority: 'medium',
      },
    ],
  },
  {
    stage: 2,
    code: 'SC-300',
    roleTitle: 'Administrador de Identidade e Acesso',
    targetValue: 'Administrador de Identidade e Acesso (Microsoft SC-300)',
    subjectName: '2. Administrador de Identidade e Acesso (Microsoft SC-300)',
    color: '#0284C7',
    badgeLabel: 'Etapa 2',
    pillarLabel: 'Pilar Crítico de Acesso',
    domainsSummary: 'Microsoft Entra ID, Conditional Access, PIM, Governança de Identidades e Zero Trust',
    rationale: 'Primeiro passo especializado após operações, pois identidade é o principal vetor de ataque.',
    previousStageConnection:
      'Conecta-se à Etapa 1 (SC-200): os alertas de sign-in arriscado, roubo de token e IdentityLogonEvents investigados no Defender/Sentinel agora são bloqueados na origem com Conditional Access, PIM e Entra ID Protection.',
    chatPrompts: {
      quizLabel: 'Simular questão SC-300: Entra ID, Conditional Access e PIM',
      quizMessage:
        'Quero fazer um simulado diagnóstico da Etapa 2 (Microsoft SC-300 — Administrador de Identidade e Acesso). Comece com 1 questão de cenário sobre Microsoft Entra ID, Conditional Access, PIM ou Governança de Identidades, relacionando quando útil com alertas de identidade vistos na SC-200.',
      socraticLabel: 'Estudar Conditional Access, PIM e ligação com alertas da SC-200',
      socraticMessage:
        'Me explique os tópicos de maior incidência e pegadinhas da Etapa 2 (Microsoft SC-300: Microsoft Entra ID, Conditional Access, PIM, Governança de Identidades e Zero Trust), conectando como esses controles mitigam os alertas de identidade investigados na SC-200.',
      plan25Label: 'Roteiro de 25 min: Zero Trust em identidade, Conditional Access e PIM (SC-300)',
      plan25Message:
        'Monte um roteiro rápido de 25 minutos focado na Etapa 2 (Microsoft SC-300: Entra ID, Conditional Access, PIM e governança de acesso) conectando à prevenção de incidentes de identidade da SC-200, e faça a primeira pergunta.',
    },
    cadernoTopics: [
      'Microsoft Entra ID & Conditional Access: políticas, condições e controles (SC-300)',
      'Privileged Identity Management (PIM): acesso Just-in-Time e revisões de acesso',
      'Da detecção SC-200 à prevenção SC-300: Entra ID Protection contra roubo de token',
      'Governança de Identidades: Entitlement Management, Access Packages e autenticação híbrida',
    ],
    plannerTasks: [
      {
        title: 'Desenhar matriz de Conditional Access (MFA, risco, dispositivo) — Etapa 2 (SC-300)',
        estimatedMinutes: 30,
        priority: 'high',
      },
      {
        title: 'Revisar PIM, Entra ID Protection e vínculo com alertas da SC-200 — Etapa 2 (SC-300)',
        estimatedMinutes: 25,
        priority: 'medium',
      },
    ],
  },
  {
    stage: 3,
    code: 'AZ-500',
    roleTitle: 'Engenheiro de Segurança',
    targetValue: 'Engenheiro de Segurança (Microsoft AZ-500)',
    subjectName: '3. Engenheiro de Segurança (Microsoft AZ-500)',
    color: '#059669',
    badgeLabel: 'Etapa 3',
    pillarLabel: 'Pilar de Infraestrutura e Nuvem',
    domainsSummary: 'Segurança de Infraestrutura Azure, Defender for Cloud, Rede Segura, Key Vault e CSPM',
    rationale: 'Blinda computação, rede, segredos e postura em nuvem após dominar operações e identidade.',
    previousStageConnection:
      'Conecta-se às Etapas 1 e 2 (SC-200 e SC-300): aplica RBAC e Managed Identities do Entra ID na infraestrutura Azure e integra recomendações de CSPM e alertas do Defender for Cloud ao Sentinel.',
    chatPrompts: {
      quizLabel: 'Simular questão AZ-500: Defender for Cloud, Rede Azure e Key Vault',
      quizMessage:
        'Quero fazer um simulado diagnóstico da Etapa 3 (Microsoft AZ-500 — Engenheiro de Segurança Azure). Comece com 1 questão de cenário sobre Rede Segura (NSG/Azure Firewall/Private Endpoint), Key Vault, Defender for Cloud ou CSPM, integrando identidade (SC-300) e alertas (SC-200) quando relevante.',
      socraticLabel: 'Estudar Defender for Cloud, CSPM, Rede Segura e Key Vault (AZ-500)',
      socraticMessage:
        'Me explique os tópicos de maior incidência e pegadinhas da Etapa 3 (Microsoft AZ-500: segurança de rede Azure, NSG/ASG, Azure Firewall, Private Link, Key Vault, Managed Identities, Defender for Cloud e CSPM), conectando com Entra ID (SC-300) e detecção no Sentinel (SC-200).',
      plan25Label: 'Roteiro de 25 min: Rede segura Azure, Key Vault e postura CSPM (AZ-500)',
      plan25Message:
        'Monte um roteiro rápido de 25 minutos focado na Etapa 3 (Microsoft AZ-500: infraestrutura Azure segura, Key Vault, Defender for Cloud e CSPM) conectando com RBAC (SC-300) e telemetria (SC-200), e faça a primeira pergunta.',
    },
    cadernoTopics: [
      'Rede Segura no Azure: NSG, ASG, Azure Firewall, Bastion e Private Endpoint (AZ-500)',
      'Azure Key Vault, Managed Identities e proteção de segredos (AZ-500 × SC-300)',
      'Microsoft Defender for Cloud e CSPM: Secure Score e alertas no Sentinel (AZ-500 × SC-200)',
      'Segurança de Storage, Compute, Containers/AKS e criptografia em repouso/trânsito',
    ],
    plannerTasks: [
      {
        title: 'Comparar NSG vs Azure Firewall vs Private Endpoint e Key Vault — Etapa 3 (AZ-500)',
        estimatedMinutes: 35,
        priority: 'high',
      },
      {
        title: 'Revisar Defender for Cloud (CSPM + CWPP) e integração com Sentinel — Etapa 3 (AZ-500)',
        estimatedMinutes: 25,
        priority: 'medium',
      },
    ],
  },
  {
    stage: 4,
    code: 'SC-401',
    roleTitle: 'Administrador de Segurança da Informação',
    targetValue: 'Administrador de Segurança da Informação (Microsoft SC-401)',
    subjectName: '4. Administrador de Segurança da Informação (Microsoft SC-401)',
    color: '#D97706',
    badgeLabel: 'Etapa 4',
    pillarLabel: 'Pilar de Proteção de Dados',
    domainsSummary: 'Microsoft Purview, DLP, Classificação/Rotulagem de Sensibilidade e Conformidade',
    rationale: 'Protege os dados onde residem e trafegam depois de blindar operações, identidades e infraestrutura.',
    previousStageConnection:
      'Conecta-se às Etapas 1, 2 e 3 (SC-200, SC-300 e AZ-500): aplica rótulos de sensibilidade e políticas de DLP no Microsoft Purview sobre cargas protegidas no Azure e identidades governadas, enviando incidentes de DLP ao Defender/Sentinel.',
    chatPrompts: {
      quizLabel: 'Simular questão SC-401: Microsoft Purview, DLP e Rotulagem',
      quizMessage:
        'Quero fazer um simulado diagnóstico da Etapa 4 (Microsoft SC-401 — Administrador de Segurança da Informação). Comece com 1 questão de cenário sobre Microsoft Purview, DLP, rótulos de sensibilidade (Sensitivity Labels), classificação de dados ou conformidade, conectando com controles de acesso e alertas das etapas anteriores.',
      socraticLabel: 'Estudar Microsoft Purview, DLP, Rotulagem e Conformidade (SC-401)',
      socraticMessage:
        'Me explique os tópicos de maior incidência e pegadinhas da Etapa 4 (Microsoft SC-401: Microsoft Purview Information Protection, rótulos de sensibilidade, SITs, DLP em Microsoft 365/Endpoints e conformidade), relacionando com Defender XDR (SC-200), Entra ID (SC-300) e proteção em nuvem (AZ-500).',
      plan25Label: 'Roteiro de 25 min: Classificação, Sensitivity Labels e políticas DLP (SC-401)',
      plan25Message:
        'Monte um roteiro rápido de 25 minutos focado na Etapa 4 (Microsoft SC-401: Microsoft Purview, DLP, classificação/rotulagem de sensibilidade e conformidade) conectando com alertas de exfiltração e acesso das etapas anteriores, e faça a primeira pergunta.',
    },
    cadernoTopics: [
      'Microsoft Purview: Sensitive Information Types (SITs) e Trainable Classifiers (SC-401)',
      'Rótulos de Sensibilidade (Sensitivity Labels): criptografia, escopo e auto-rotulagem',
      'DLP (Prevenção contra Perda de Dados): M365, Endpoint DLP e alertas no Defender XDR',
      'Conformidade, retenção, eDiscovery e Insider Risk na proteção de dados (SC-401)',
    ],
    plannerTasks: [
      {
        title: 'Praticar políticas de DLP (condições, exceções e Endpoint DLP) no Purview — Etapa 4 (SC-401)',
        estimatedMinutes: 30,
        priority: 'high',
      },
      {
        title: 'Mapear Sensitivity Labels e correlação com Defender/Entra — Etapa 4 (SC-401)',
        estimatedMinutes: 25,
        priority: 'medium',
      },
    ],
  },
  {
    stage: 5,
    code: 'SC-100',
    roleTitle: 'Arquiteto de Soluções de Segurança',
    targetValue: 'Arquiteto de Soluções de Segurança (Microsoft SC-100)',
    subjectName: '5. Arquiteto de Soluções de Segurança (Microsoft SC-100)',
    color: '#7C3AED',
    badgeLabel: 'Etapa 5',
    pillarLabel: 'Visão Estratégica e Consolidação',
    domainsSummary: 'Arquitetura Zero Trust ponta a ponta, Defesa em Profundidade, Governança Multi-Cloud e Design Corporativo',
    rationale: 'Consolida todos os pilares anteriores (operações, identidade, nuvem e dados) em decisões de arquitetura.',
    previousStageConnection:
      'Consolida as Etapas 1 a 4 (SC-200, SC-300, AZ-500 e SC-401): integra operações SOC (Sentinel/XDR), identidade (Entra ID), infraestrutura/CSPM multi-cloud (Defender for Cloud) e governança de dados (Purview) sob Zero Trust, CAF e MCSB.',
    chatPrompts: {
      quizLabel: 'Simular caso arquitetural SC-100: Zero Trust e Multi-Cloud',
      quizMessage:
        'Quero fazer um simulado diagnóstico da Etapa 5 (Microsoft SC-100 — Arquiteto de Soluções de Segurança). Apresente 1 estudo de caso corporativo integrando decisões entre SC-200 (SOC), SC-300 (Identidade), AZ-500 (Infra/Cloud) e SC-401 (Dados/Purview) segundo Zero Trust, MCSB e Cloud Adoption Framework.',
      socraticLabel: 'Estudar Arquitetura Zero Trust, MCSB e Multi-Cloud (SC-100)',
      socraticMessage:
        'Me explique os tópicos de maior incidência e trade-offs arquiteturais da Etapa 5 (Microsoft SC-100: Arquitetura Zero Trust ponta a ponta, Defesa em Profundidade, Microsoft Cloud Security Benchmark, CAF e Governança Multi-Cloud), conectando como SC-200, SC-300, AZ-500 e SC-401 se integram no desenho final.',
      plan25Label: 'Roteiro de 25 min: Decisões Zero Trust ponta a ponta e governança (SC-100)',
      plan25Message:
        'Monte um roteiro rápido de 25 minutos focado na Etapa 5 (Microsoft SC-100: Arquitetura Zero Trust ponta a ponta, Defesa em Profundidade e Governança Multi-Cloud) consolidando os 4 pilares anteriores, e faça a primeira pergunta de arquitetura.',
    },
    cadernoTopics: [
      'Arquitetura Zero Trust ponta a ponta: unindo SC-300, AZ-500, SC-401 e SC-200',
      'Microsoft Cloud Security Benchmark (MCSB) e Cloud Adoption Framework (CAF) — SC-100',
      'Defesa em Profundidade contra Ransomware: tiering, backups imutáveis e contenção SOC',
      'Governança Multi-Cloud (Azure, AWS, GCP) e design corporativo de segurança (SC-100)',
    ],
    plannerTasks: [
      {
        title: 'Resolver estudo de caso Zero Trust integrando SC-200, SC-300, AZ-500 e SC-401 — Etapa 5 (SC-100)',
        estimatedMinutes: 40,
        priority: 'high',
      },
      {
        title: 'Revisar Microsoft Cloud Security Benchmark (MCSB) e governança Multi-Cloud — Etapa 5 (SC-100)',
        estimatedMinutes: 30,
        priority: 'medium',
      },
    ],
  },
];

export const OTHER_CERTIFICATION_PRESETS = [
  'EC-Council C|SA (312-39 v2)',
  'CompTIA CySA+ (CS0-003)',
  'CompTIA Security+ (SY0-701)',
  'AWS Solutions Architect (SAA-C03)',
  'ITIL 4 Foundation',
  'Cisco CCNA (200-301)',
];

export const CERTIFICATION_PRESETS = [
  ...MICROSOFT_SECURITY_TRAIL.map((s) => s.targetValue),
  ...OTHER_CERTIFICATION_PRESETS,
];

const CERT_GENERIC_WORDS = new Set([
  'microsoft',
  'comptia',
  'aws',
  'amazon',
  'cisco',
  'google',
  'oracle',
  'linux',
  'foundation',
  'associate',
  'professional',
  'practitioner',
  'solutions',
  'architect',
  'engineer',
  'administrator',
  'security',
  'certificacao',
  'certification',
  'prova',
  'exame',
  'exam',
  'curso',
  'modulo',
  'de',
  'da',
  'do',
  'para',
  'em',
]);

const CERT_DISTINCTIVE_ACRONYMS = new Set([
  'c|sa',
  'csa',
  '312-39',
  'cysa',
  'cysa+',
  'security+',
  'network+',
  'pentest+',
  'linux+',
  'cloud+',
  'ccna',
  'ccnp',
  'ccie',
  'itil',
  'cissp',
  'cism',
  'cisa',
  'ceh',
  'oscp',
  'pmp',
  'cka',
  'ckad',
  'cks',
  'rhcsa',
]);

function normalizeCertText(value: string): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function compactCertText(value: string): string {
  return normalizeCertText(value).replace(/[^a-z0-9+]+/g, '');
}

function extractExamCodes(normalized: string): string[] {
  const matches = normalized.match(/\b[a-z]{1,5}[-_]?\d{2,4}\b|\b\d{3}[-_]\d{3}\b/g) ?? [];
  return Array.from(new Set(matches.map((m) => m.replace(/[-_]/g, ''))));
}

function extractCertTokens(normalized: string): string[] {
  return normalized
    .split(/[\s/|,()[\]:]+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

export function findMatchingSubjectForCertification(
  certificationName: string,
  subjects: Subject[]
): Subject | null {
  const normCert = normalizeCertText(certificationName);
  const compactCert = compactCertText(certificationName);
  if (normCert.length < 2 || subjects.length === 0) return null;

  // 1. Exact normalized or compact match
  for (const subj of subjects) {
    const normSubj = normalizeCertText(subj.name);
    if (!normSubj) continue;
    if (normSubj === normCert || compactCertText(subj.name) === compactCert) {
      return subj;
    }
  }

  const certCodes = extractExamCodes(normCert);
  const certTokens = extractCertTokens(normCert);
  const certAcronyms = certTokens.filter((t) => CERT_DISTINCTIVE_ACRONYMS.has(t));
  const certMeaningfulTokens = certTokens.filter(
    (t) => t.length >= 3 && !CERT_GENERIC_WORDS.has(t)
  );

  let bestSubject: Subject | null = null;
  let bestScore = 0;

  for (const subj of subjects) {
    const normSubj = normalizeCertText(subj.name);
    const compactSubj = compactCertText(subj.name);
    if (!normSubj) continue;

    const subjCodes = extractExamCodes(normSubj);

    // If both specify numeric exam codes and none of them overlap, never cross-match
    if (
      certCodes.length > 0 &&
      subjCodes.length > 0 &&
      !certCodes.some((c) => subjCodes.includes(c))
    ) {
      continue;
    }

    let score = 0;

    // 2. Numeric exam code match (e.g. sc200, cs0003, sy0701, saac03, 200301)
    for (const code of certCodes) {
      if (subjCodes.includes(code) || compactSubj.includes(code)) {
        score += 100;
      }
    }

    // 3. Distinctive certification acronym match (e.g. cysa+, security+, ccna, itil)
    const subjTokens = extractCertTokens(normSubj);
    for (const acr of certAcronyms) {
      const bareAcr = acr.replace(/\+$/, '');
      if (
        subjTokens.includes(acr) ||
        subjTokens.includes(bareAcr) ||
        normSubj.includes(acr)
      ) {
        score += 60;
      }
    }

    // 4. Meaningful phrase containment (only if not bare generic vendor word)
    if (
      normCert.length >= 4 &&
      normSubj.length >= 4 &&
      !CERT_GENERIC_WORDS.has(normCert) &&
      !CERT_GENERIC_WORDS.has(normSubj) &&
      (normSubj.includes(normCert) || normCert.includes(normSubj))
    ) {
      // Avoid matching if cert has an exam code that the subject clearly contradicts
      if (certCodes.length === 0 || subjCodes.length === 0 || score > 0) {
        score += 40;
      }
    }

    // 5. Meaningful token overlap when no numeric exam code exists in cert
    if (certCodes.length === 0 && certMeaningfulTokens.length > 0) {
      const hits = certMeaningfulTokens.filter((t) => subjTokens.includes(t)).length;
      if (hits > 0 && (hits === certMeaningfulTokens.length || hits >= 2)) {
        score += hits * 20;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestSubject = subj;
    }
  }

  return bestScore > 0 ? bestSubject : null;
}

export function findMicrosoftTrailStage(input: string): MicrosoftTrailStage | null {
  const norm = normalizeCertText(input);
  if (norm.length < 4) return null;
  const compact = compactCertText(input);
  const codes = extractExamCodes(norm);

  for (const stage of MICROSOFT_SECURITY_TRAIL) {
    const stageCodeCompact = stage.code.replace('-', '').toLowerCase();
    if (codes.includes(stageCodeCompact) || compact.includes(stageCodeCompact)) {
      return stage;
    }
    const normRole = normalizeCertText(stage.roleTitle);
    if (norm.includes(normRole) && normRole.length >= 10) {
      return stage;
    }
  }
  return null;
}

export function getMicrosoftStageNumberFromName(subjectName: string): number | null {
  const trail = findMicrosoftTrailStage(subjectName);
  if (trail) return trail.stage;
  const prefixMatch = String(subjectName ?? '').trim().match(/^([0-5])\.\s+/);
  return prefixMatch ? Number(prefixMatch[1]) : null;
}

export function getCertificationActionPrompts(certName: string, subjectLabel?: string) {
  const stage = findMicrosoftTrailStage(certName);
  if (stage) {
    return {
      stage,
      quizLabel: stage.chatPrompts.quizLabel,
      quizMessage: stage.chatPrompts.quizMessage,
      socraticLabel: stage.chatPrompts.socraticLabel,
      socraticMessage: stage.chatPrompts.socraticMessage,
      plan25Label: stage.chatPrompts.plan25Label,
      plan25Message: stage.chatPrompts.plan25Message,
      bridgeHint: stage.previousStageConnection,
    };
  }
  const cleanCert = (certName ?? '').trim() || 'Certificação';
  const normCert = normalizeCertText(cleanCert);
  if (normCert.includes('312-39') || normCert.includes('31239') || /\bc\|?sa\b/.test(normCert)) {
    return {
      stage: null,
      quizLabel: 'Simular questão C|SA (312-39 v2): Logs, SIEM & Triagem SOC',
      quizMessage:
        'Quero fazer um simulado diagnóstico da certificação EC-Council C|SA (312-39 v2 — Certified SOC Analyst). Lance 1 cenário realista de SOC L1/L2 envolvendo análise de Windows Event IDs/Sysmon, regras de correlação SIEM, IoCs/Threat Intelligence (STIX/TAXII) ou contenção/escalonamento CSIRT.',
      socraticLabel: 'Estudar Event IDs, SIEM, STIX/TAXII e Fluxo L1→L2→CSIRT (C|SA)',
      socraticMessage:
        'Me explique passo a passo os pontos que mais caem na EC-Council C|SA (312-39 v2): Windows Event IDs críticos (4624/4625/4688/4698/1102), Sysmon, correlação SIEM vs redução de falsos positivos, tipos de Threat Intelligence (STIX/TAXII) e fluxo de resposta a incidentes SOC L1/L2.',
      plan25Label: 'Roteiro de 25 min: Logs, Correlação SIEM e Triagem SOC (312-39 v2)',
      plan25Message:
        'Monte um roteiro rápido de 25 minutos focado nos 6 domínios do blueprint EC-Council C|SA (312-39 v2) e faça a primeira questão situacional de triagem SOC.',
      bridgeHint:
        'Blueprint oficial C|SA (312-39 v2): Security Ops (15%), Cyber Threats & IoCs (20%), Logging/Event IDs (20%), SIEM Detection (20%), Threat Intel (10%) e Incident Response (15%).',
    };
  }
  const subjSuffix = subjectLabel ? ` na matéria "${subjectLabel}"` : ' nesta matéria';
  return {
    stage: null,
    quizLabel: `Simular questão estilo ${cleanCert}`,
    quizMessage: `Quero fazer um simulado diagnóstico focado em "${cleanCert}"${subjSuffix}. Comece com 1 questão objetiva comentada.`,
    socraticLabel: 'Estudar o que mais cai e pegadinhas passo a passo',
    socraticMessage: `Me explique os tópicos de maior incidência e as pegadinhas clássicas${subjSuffix} para "${cleanCert}", um ponto por vez.`,
    plan25Label: 'Roteiro de 25 min focado na certificação ativa',
    plan25Message: `Monte um roteiro rápido de 25 minutos focado em "${cleanCert}"${subjSuffix} e me faça a primeira pergunta.`,
    bridgeHint: null,
  };
}

export function getCertificationPlannerSuggestions(target: TutorTargetConfig): {
  stage: MicrosoftTrailStage | null;
  targetLabel: string;
  tasks: Array<{
    title: string;
    estimatedMinutes: number;
    priority: 'high' | 'medium' | 'low';
    recommendedSubjectName?: string;
    recommendedSubjectColor?: string;
  }>;
} {
  if (target.mode === 'certificacao') {
    const cert = (target.certificationName ?? '').trim();
    const stage = findMicrosoftTrailStage(cert);
    if (stage) {
      return {
        stage,
        targetLabel: stage.targetValue,
        tasks: stage.plannerTasks.map((t) => ({
          ...t,
          recommendedSubjectName: stage.subjectName,
          recommendedSubjectColor: stage.color,
        })),
      };
    }
    const cleanCert = cert || 'Certificação Profissional';
    return {
      stage: null,
      targetLabel: cleanCert,
      tasks: [
        {
          title: `Resolver bloco de 15 questões comentadas de ${cleanCert}`,
          estimatedMinutes: 30,
          priority: 'high',
          recommendedSubjectName: cleanCert,
        },
        {
          title: `Revisar blueprint oficial e termos-chave de ${cleanCert}`,
          estimatedMinutes: 25,
          priority: 'medium',
          recommendedSubjectName: cleanCert,
        },
      ],
    };
  }

  return {
    stage: null,
    targetLabel: getTargetSummaryLabel(target),
    tasks: [],
  };
}

export function getTargetSummaryLabel(target: TutorTargetConfig): string {
  if (target.mode === 'concurso') {
    if (target.concursoPreset === 'custom') {
      return (target.customConcursoName ?? '').trim() || 'Concurso Público';
    }
    return target.concursoPreset === 'trf3_ti'
      ? 'TRF-3 · Técnico Judiciário (TI · FCC)'
      : 'TRF-3 · Técnico Judiciário (Admin · FCC)';
  }
  if (target.mode === 'certificacao') {
    return (target.certificationName ?? '').trim() || 'Certificação Profissional';
  }
  return 'Estudo Geral (Matérias do Workspace)';
}

export function getTargetCacheKey(target: TutorTargetConfig): string {
  if (target.mode === 'concurso') {
    if (target.concursoPreset === 'custom') {
      return `concurso:custom:${(target.customConcursoName ?? '').trim().toLowerCase()}`;
    }
    return `concurso:${target.concursoPreset}`;
  }
  if (target.mode === 'certificacao') {
    return `cert:${(target.certificationName ?? '').trim().toLowerCase()}`;
  }
  return 'geral';
}

export function getTrf3SubjectPlans(area: Trf3TechnicianArea): GeneratedSubjectPlan[] {
  const commonSubjects: GeneratedSubjectPlan[] = [
    {
      name: 'Língua Portuguesa (TRF-3)',
      color: '#1D4ED8',
      sourceFiles: ['Edital TRF-3 · Técnico Judiciário — Língua Portuguesa (FCC)'],
      note: {
        title: 'Núcleo FCC — Língua Portuguesa (TRF-3 Técnico)',
        cues: '- Interpretação e inferência textual\n- Concordância verbal e nominal\n- Regência verbal e crase\n- Reescrita de frases e coesão\n- Vozes verbais e tempos compostos',
        content:
          'A banca FCC cobra interpretação rigorosa do texto, evitando extrapolações. Em gramática aplicada ao texto, os temas de maior incidência para Técnico Judiciário do TRF-3 são:\n\n' +
          '1. Concordância Verbal: verbos impessoais (haver no sentido de existir, fazer indicando tempo), sujeito oracional (verbo no singular), partícula "se" (apassivadora vs índice de indeterminação do sujeito).\n' +
          '2. Regência e Crase: casos proibidos (antes de verbo, pronome pessoal/tratamento em regra, palavras no masculino, "a" no singular + palavra no plural) e facultativos (pronome possessivo feminino singular, nome próprio feminino, após "até").\n' +
          '3. Reescrita de frases: manter correção gramatical e sentido original alterando conjunções (concessivas, causais, consecutivas, finais).',
        summary:
          'Prioridade máxima em concordância com "se", crase, conjunções e manutenção do sentido na reescrita estilo FCC.',
      },
      flashcards: [
        {
          front: 'Na FCC, como diferenciar "se" pronome apassivador (PA) de índice de indeterminação do sujeito (IIS)?',
          back: 'PA ocorre com VTD ou VTDI sem preposição no objeto (o termo concorda com o verbo: "Vendem-se casas"). IIS ocorre com VI, VTI ou VL + preposição, deixando o verbo obrigatoriamente na 3ª pessoa do singular ("Precisa-se de técnicos").',
          hint: 'Observe se há preposição ligando o termo ao verbo.',
        },
        {
          front: 'Quando a crase é facultativa segundo a norma culta cobrada pela FCC?',
          back: '1) Antes de pronome possessivo feminino singular ("à/a sua mesa"); 2) Antes de nome próprio feminino ("à/a Maria"); 3) Após a preposição "até" ("até à/a sala").',
          hint: 'Lembre dos 3 casos clássicos: possessivo fem. sing., nome próprio fem. e "até".',
        },
        {
          front: 'Qual o valor semântico das conjunções "conquanto", "porquanto" e "malgrado"?',
          back: 'Conquanto = concessiva (embora); Porquanto = explicativa/causal (porque, visto que); Malgrado = concessiva (apesar de).',
          hint: 'Atenção: "conquanto" e "porquanto" têm sentidos opostos!',
        },
      ],
      tasks: [
        {
          title: 'Resolver 20 questões FCC de Concordância, Crase e Reescrita (TRF-3)',
          estimatedMinutes: 40,
          priority: 'high',
        },
      ],
    },
    {
      name: 'Raciocínio Lógico-Matemático (TRF-3)',
      color: '#0284C7',
      sourceFiles: ['Edital TRF-3 · Técnico Judiciário — RLM'],
      note: {
        title: 'Lógica Proposicional e Análise Combinatória (TRF-3)',
        cues: '- Negação de proposições compostas\n- Equivalências da condicional (P -> Q)\n- Quantificadores (Todo, Algum, Nenhum)\n- Porcentagem e regra de três',
        content:
          'Pontos essenciais de RLM para Técnico Judiciário do TRF-3:\n\n' +
          '1. Negação (Leis de De Morgan): ~(P ^ Q) = ~P v ~Q; ~(P v Q) = ~P ^ ~Q. Negação da condicional ~(P -> Q) = P ^ ~Q (regra do "Mané": mantém a primeira e nega a segunda).\n' +
          '2. Equivalências de (P -> Q): Contrapositiva (~Q -> ~P) e Disjunção (~P v Q — regra do "Neymar": nega a primeira ou mantém a segunda).\n' +
          '3. Quantificadores: Negação de "Todo A é B" é "Algum/Existe/Pelo menos um A não é B" (jamais "Nenhum A é B"). Negação de "Nenhum A é B" é "Algum A é B".',
        summary:
          'Dominar tabelas-verdade, negação e equivalência da condicional resolve grande parte das questões de RLM da FCC.',
      },
      flashcards: [
        {
          front: 'Qual é a negação lógica da proposição condicional "Se estudo, então passo" (P -> Q)?',
          back: 'P ^ ~Q ("Estudo E não passo"). Nunca negue uma condicional usando outro "se... então".',
          hint: 'Regra prática: mantém a 1ª, troca "se... então" por "e", nega a 2ª.',
        },
        {
          front: 'Quais são as duas equivalências lógicas principais de "P -> Q"?',
          back: '1) Contrapositiva: ~Q -> ~P ("Se não passo, então não estudo"); 2) Disjuntiva: ~P v Q ("Não estudo OU passo").',
        },
      ],
      tasks: [
        {
          title: 'Praticar 15 exercícios de Equivalências e Negação de Quantificadores',
          estimatedMinutes: 30,
          priority: 'medium',
        },
      ],
    },
    {
      name: 'Noções de Direito Constitucional (TRF-3)',
      color: '#059669',
      sourceFiles: ['CF/88 — Arts. 5º, 37–41 e 92–110 (TRF-3 Técnico)'],
      note: {
        title: 'CF/88 — Direitos Fundamentais e Justiça Federal (Arts. 106–110)',
        cues: '- Art. 5º: Remédios constitucionais e prazos\n- Nacionalidade (Art. 12)\n- Organização do Poder Judiciário (Art. 92+)\n- Composição e competência dos TRFs (Arts. 106–109)',
        content:
          'Foco absoluto no texto constitucional cobrado pela FCC para o TRF-3:\n\n' +
          '1. Justiça Federal (Art. 106 CF): São órgãos da Justiça Federal os Tribunais Regionais Federais (TRFs) e os Juízes Federais.\n' +
          '2. Composição dos TRFs (Art. 107 CF): Mínimo de 7 juízes, recrutados na respectiva região e nomeados pelo Presidente da República dentre brasileiros com mais de 30 e menos de 70 anos (EC 122/2022 elevou a idade máxima de 65 para 70 anos na indicação/nomeação). Quinto constitucional: 1/5 entre advogados com >10 anos e membros do MPF com >10 anos; os demais por promoção de juízes federais com >5 anos (antiguidade e merecimento alternadamente).\n' +
          '3. Art. 109 CF (Competência dos Juízes Federais): Causas da União/autarquias/empresas públicas federais (exceto falência, acidentes de trabalho e causas eleitorais/trabalhistas); crimes políticos e infrações em detrimento de bens/serviços/interesse da União (ressalvadas contravenções penais); mandado de segurança e habeas data contra ato de autoridade federal; disputa sobre direitos indígenas.\n' +
          '4. Súmula 42 STJ / Súmula Vinculante e Sociedade de Economia Mista: Sociedade de economia mista (ex: Banco do Brasil, Petrobras) em regra é julgada pela Justiça Estadual, NÃO pela Federal!',
        summary:
          'Decorar arts. 106 a 109 da CF/88 (composição dos TRFs e competência da Justiça Federal) e exceções do art. 5º.',
      },
      flashcards: [
        {
          front: 'Qual a composição mínima dos Tribunais Regionais Federais (TRFs) e a faixa etária exigida no Art. 107 da CF?',
          back: 'Mínimo de 7 juízes, brasileiros, com mais de 30 e menos de 70 anos (alteração da EC 122/2022), nomeados pelo Presidente da República.',
          hint: 'Atenção à atualização da EC 122/2022: antes era 65, agora menos de 70 anos.',
        },
        {
          front: 'As causas envolvendo Sociedades de Economia Mista federais são julgadas na Justiça Federal?',
          back: 'Não! O Art. 109, I da CF inclui União, entidades autárquicas e empresas públicas federais — exclui sociedades de economia mista (Justiça Estadual), salvo se a União intervier como assistente/opoente.',
          hint: 'Pegadinha clássica da FCC no Art. 109, I.',
        },
        {
          front: 'Contravenções penais praticadas contra bens ou serviços da União são julgadas pela Justiça Federal?',
          back: 'Não! O Art. 109, IV da CF exclui expressamente as contravenções penais da competência dos juízes federais (são julgadas pela Justiça Estadual, salvo prerrogativa de foro).',
        },
      ],
      tasks: [
        {
          title: 'Ler e grifar Art. 5º e Arts. 106 a 110 da CF/88 (letra seca)',
          estimatedMinutes: 45,
          priority: 'high',
        },
      ],
    },
    {
      name: 'Noções de Direito Administrativo (TRF-3)',
      color: '#D97706',
      sourceFiles: ['Lei 8.112/90 · Lei 14.133/21 · Lei 8.429/92 · Lei 9.784/99'],
      note: {
        title: 'Direito Administrativo — Leis Secas Chave para o TRF-3',
        cues: '- Atos administrativos (requisitos e atributos)\n- Poderes administrativos\n- Lei 8.112/1990 (posse, exercício, PAD, penalidades)\n- Lei 14.133/2021 (Nova Lei de Licitações)\n- Improbidade Administrativa (Lei 8.429/92 atualizada)',
        content:
          'Pontos críticos de Direito Administrativo para Técnico Judiciário TRF-3 (FCC):\n\n' +
          '1. Lei 8.112/1990 — Prazos de ingresso: Posse em até 30 dias da publicação do ato de provimento; Exercício em até 15 dias da posse. Estágio probatório: 24 meses (Constituição Art. 41 exige 3 anos para estabilidade). Penalidades: advertência, suspensão (até 90 dias, convertível em multa de 50% por dia), demissão, cassação de aposentadoria/disponibilidade, destituição de cargo em comissão/função.\n' +
          '2. Prescrição na Lei 8.112/90 (Art. 142): 5 anos (demissão/cassação/destituição); 2 anos (suspensão); 180 dias (advertência). Prazo corre da data em que o fato se tornou conhecido!\n' +
          '3. Lei 14.133/2021 (Licitações): Modalidades são Pregão, Concorrência, Concurso, Leilão e Diálogo Competitivo (extinguiu Tomada de Preços e Convite!).\n' +
          '4. Improbidade Administrativa (Lei 14.230/2021): Exige DOLO específico em todas as modalidades (não existe mais improbidade culposa); prescrição unificada de 8 anos contados da ocorrência do fato ou do dia em que cessou a permanência.',
        summary:
          'Memorizar prazos da Lei 8.112/90, modalidades da Lei 14.133/21 e exigência de dolo na Lei de Improbidade.',
      },
      flashcards: [
        {
          front: 'Na Lei 8.112/1990, quais são os prazos para posse e para entrada em exercício?',
          back: 'Posse: 30 dias contados da publicação do ato de provimento. Exercício: 15 dias contados da data da posse.',
          hint: '30 dias para tomar posse + 15 dias para entrar em exercício.',
        },
        {
          front: 'Quais são as 5 modalidades de licitação previstas na Nova Lei de Licitações (Lei 14.133/2021)?',
          back: 'Pregão, Concorrência, Concurso, Leilão e Diálogo Competitivo. (Tomada de preços e Convite foram extintos).',
        },
        {
          front: 'Qual o prazo prescricional para ação de improbidade administrativa (Lei 8.429/92 com redação da Lei 14.230/21) e qual o elemento subjetivo exigido?',
          back: 'Prazo de 8 anos (contados da ocorrência do fato ou cessação da infração permanente) e exige DOLO específico (não há mais improbidade culposa).',
        },
      ],
      tasks: [
        {
          title: 'Revisar prazos e penalidades da Lei 8.112/1990 (Arts. 116 a 142)',
          estimatedMinutes: 35,
          priority: 'high',
        },
      ],
    },
    {
      name: 'Legislação Institucional TRF-3 e CNJ',
      color: '#7C3AED',
      sourceFiles: ['RITRF-3 · Lei 11.416/2006 · Res. CNJ 400 e 401'],
      note: {
        title: 'Normas Internas do TRF-3 e Carreira do PJU',
        cues: '- Jurisdição do TRF-3 (SP e MS)\n- Órgãos do TRF-3 (Pleno, Órgão Especial, Seções, Turmas)\n- Lei 11.416/2006 (Cargos e Adicional de Qualificação)\n- Resoluções CNJ 400 (Sustentabilidade) e 401 (Acessibilidade)',
        content:
          'Disciplina com alto peso de diferenciação no concurso do TRF-3:\n\n' +
          '1. Jurisdição do TRF-3: Estados de São Paulo (SP) e Mato Grosso do Sul (MS), com sede na cidade de São Paulo.\n' +
          '2. Lei 11.416/2006 (Carreiras dos Servidores do Poder Judiciário da União): Analista Judiciário, Técnico Judiciário e Auxiliar Judiciário. A Lei 14.456/2022 passou a exigir nível superior completo para ingresso no cargo de Técnico Judiciário.\n' +
          '3. Resoluções CNJ recorrentes em editais de TRF: Res. CNJ 400/2021 (Política de Sustentabilidade no Poder Judiciário / PLS-Jud) e Res. CNJ 401/2021 (Diretrizes de acessibilidade e inclusão de pessoas com deficiência no Judiciário).',
        summary:
          'Consolidar estrutura do Regimento Interno do TRF-3, Lei 11.416/06 e Resoluções CNJ 400 e 401.',
      },
      flashcards: [
        {
          front: 'Qual é a abrangência territorial da jurisdição do TRF da 3ª Região e onde fica sua sede?',
          back: 'Estados de São Paulo (SP) e Mato Grosso do Sul (MS), com sede na cidade de São Paulo/SP.',
        },
        {
          front: 'O que tratam as Resoluções CNJ nº 400/2021 e nº 401/2021 cobradas no edital do TRF-3?',
          back: 'Res. CNJ 400/2021: Política de Sustentabilidade no Poder Judiciário (PLS-Jud). Res. CNJ 401/2021: Diretrizes de acessibilidade e inclusão de pessoas com deficiência nos órgãos do Poder Judiciário.',
        },
      ],
      tasks: [
        {
          title: 'Mapear competências do Plenário, Órgão Especial e Presidência no RITRF-3',
          estimatedMinutes: 35,
          priority: 'medium',
        },
      ],
    },
  ];

  const areaSubjects: GeneratedSubjectPlan[] =
    area === 'ti'
      ? [
          {
            name: 'Segurança da Informação e Redes (TRF-3 TI)',
            color: '#DC2626',
            sourceFiles: ['Edital TRF-3 · Técnico Judiciário — Apoio Especializado (TI)'],
            note: {
              title: 'Segurança, Defesa Cibernética e Redes — TRF-3 Técnico TI',
              cues: '- CID + Autenticidade e Não Repúdio\n- Arquitetura TCP/IP, VLANs, VPN e Firewalls\n- Gestão de Riscos e Continuidade (ISO 27001 / 27002 / 22301)\n- SIEM, SOC, MITRE ATT&CK e Resposta a Incidentes',
              content:
                'Conteúdos de alta cobrança para Técnico Judiciário — Tecnologia da Informação no TRF-3:\n\n' +
                '1. Segurança da Informação: Confidencialidade, Integridade, Disponibilidade, Autenticidade e Irretratabilidade (Não Repúdio). Criptografia simétrica (AES) vs assimétrica (RSA/ECC) vs Hash (SHA-256).\n' +
                '2. Defesa de Rede e SOC: Segmentação por VLAN, Firewall Stateful/NGFW, IDS/IPS, Zero Trust, análise de logs em SIEM, correlação de alertas e etapas de resposta a incidentes (NIST SP 800-61).\n' +
                '3. Normas: Família ISO/IEC 27001 e 27002, Res. CNJ nº 396/2021 (Estratégia Nacional de Segurança Cibernética do Poder Judiciário).',
              summary:
                'Integrar fundamentos de criptografia, redes TCP/IP, resposta a incidentes (NIST) e normas de segurança do CNJ.',
            },
            flashcards: [
              {
                front: 'Em segurança da informação, como se garante Confidencialidade vs Autenticidade na criptografia assimétrica?',
                back: 'Confidencialidade: cifra com a chave PÚBLICA do destinatário (só ele decifra com sua privada). Autenticidade/Assinatura Digital: cifra o hash com a chave PRIVADA do remetente (qualquer um valida com a pública dele).',
              },
              {
                front: 'Quais são as 4 fases do ciclo de Resposta a Incidentes segundo o NIST SP 800-61?',
                back: '1) Preparação; 2) Detecção e Análise; 3) Contenção, Erradicação e Recuperação; 4) Atividade Pós-Incidente (Lições Aprendidas).',
              },
            ],
            tasks: [
              {
                title: 'Revisar portas TCP/UDP, Criptografia Assimétrica e NIST 800-61 para TRF-3 TI',
                estimatedMinutes: 40,
                priority: 'high',
              },
            ],
          },
          {
            name: 'Engenharia de Software, Dados e Governança TI (TRF-3 TI)',
            color: '#475569',
            sourceFiles: ['Edital TRF-3 · Técnico TI — Desenvolvimento, SQL, ITIL e LGPD'],
            note: {
              title: 'Desenvolvimento, Banco de Dados, LGPD e Governança — TRF-3 TI',
              cues: '- SQL (JOINs, GROUP BY, ACID, Normalização)\n- Metodologias Ágeis (Scrum e Kanban)\n- ITIL 4 e COBIT 2019\n- LGPD (Lei 13.709/2018) e Res. CNJ 335 (PDPJ)',
              content:
                'Temas essenciais da parte específica de TI para Técnico no TRF-3:\n\n' +
                '1. Banco de Dados: Propriedades ACID (Atomicidade, Consistência, Isolamento, Durabilidade), Formas Normais (1FN, 2FN, 3FN), comandos DDL vs DML vs DCL vs TCL.\n' +
                '2. Desenvolvimento & Arquitetura: APIs REST, containers (Docker/Kubernetes), testes unitários e de integração, Scrum (papéis, eventos, artefatos).\n' +
                '3. Governança & LGPD: Diferença entre Controlador, Operador e Encarregado (DPO); dados pessoais vs sensíveis; cadeia de valor de serviço da ITIL 4.',
              summary:
                'Revisar ACID, SQL, Scrum, papéis da LGPD e práticas de gerenciamento de serviços da ITIL 4.',
            },
            flashcards: [
              {
                front: 'Na LGPD (Lei 13.709/2018), qual a diferença entre Controlador, Operador e Encarregado (DPO)?',
                back: 'Controlador: toma as decisões sobre o tratamento dos dados. Operador: realiza o tratamento em nome do controlador. Encarregado (DPO): canal de comunicação entre controlador, titulares e ANPD.',
              },
              {
                front: 'Quais comandos SQL pertencem a DDL vs DML vs DCL?',
                back: 'DDL (estrutura): CREATE, ALTER, DROP, TRUNCATE. DML (dados): SELECT, INSERT, UPDATE, DELETE. DCL (acesso): GRANT, REVOKE.',
              },
            ],
            tasks: [
              {
                title: 'Praticar questões FCC de SQL, LGPD e ITIL 4 (TRF-3 TI)',
                estimatedMinutes: 35,
                priority: 'medium',
              },
            ],
          },
        ]
      : [
          {
            name: 'Noções de Direito Processual Civil (TRF-3)',
            color: '#DC2626',
            sourceFiles: ['CPC/2015 — Prazos, Competência, Atos e Tutelas (TRF-3 Técnico)'],
            note: {
              title: 'CPC/2015 para Técnico Judiciário TRF-3 (FCC)',
              cues: '- Contagem de prazos em dias úteis (Art. 219 CPC)\n- Prazos em dobro (Fazenda Pública, MP, Defensoria)\n- Atos processuais, citação e intimação\n- Tutela provisória (urgência e evidência)',
              content:
                'Temas mais cobrados pela FCC em Processo Civil para Técnico Judiciário:\n\n' +
                '1. Prazos (Art. 219 CPC): Contagem apenas em dias úteis nos prazos processuais contados em dias (exclui o dia do começo, inclui o do vencimento). Fazenda Pública e Ministério Público têm prazo em dobro para manifestações (salvo prazo próprio).\n' +
                '2. Litisconsortes com procuradores diferentes (Art. 229 CPC): Prazo em dobro para autos físicos; NÃO se aplica a autos eletrônicos!\n' +
                '3. Tutelas Provisórias: Tutela de Urgência (cautelar ou antecipada — exige probabilidade do direito + perigo de dano/risco ao resultado útil) e Tutela de Evidência (independe de perigo de dano).',
              summary:
                'Dominar contagem de prazos no CPC, regras de autos eletrônicos, citação/intimação e tutelas provisórias.',
            },
            flashcards: [
              {
                front: 'Nos processos eletrônicos, litisconsortes com diferentes procuradores de escritórios distintos têm prazo em dobro no CPC?',
                back: 'Não! O Art. 229, § 2º do CPC estabelece que o prazo em dobro para litisconsortes com procuradores distintos NÃO se aplica aos processos em autos eletrônicos.',
                hint: 'Pegadinha recorrente da FCC!',
              },
              {
                front: 'A Tutela de Evidência (Art. 311 CPC) exige demonstração de perigo de dano ou risco ao resultado útil do processo?',
                back: 'Não! A tutela da evidência será concedida independentemente da demonstração de perigo de dano ou de risco ao resultado útil do processo.',
              },
            ],
            tasks: [
              {
                title: 'Revisar prazos do CPC (Arts. 218 a 235) e fazer 15 questões FCC',
                estimatedMinutes: 35,
                priority: 'high',
              },
            ],
          },
          {
            name: 'Noções de Direito Processual Penal (TRF-3)',
            color: '#475569',
            sourceFiles: ['CPP — Inquérito, Ação Penal, Competência e Prazos (TRF-3)'],
            note: {
              title: 'Processo Penal — Pontos Essenciais para Técnico TRF-3',
              cues: '- Inquérito Policial (características e prazos)\n- Ação Penal Pública vs Privada\n- Competência Federal Penal (Art. 109 CF + Súmulas)\n- Prisão em flagrante, preventiva e temporária',
              content:
                'Tópicos de maior incidência para Técnico Judiciário TRF-3:\n\n' +
                '1. Inquérito Policial (IP): Procedimento administrativo inquisitivo, escrito, sigiloso (não oponível ao advogado nos elementos já documentados — SV 14), dispensável, indisponível (autoridade policial não pode arquivar). Prazo na Justiça Federal (Lei 5.010/66): 15 dias preso (prorrogável por mais 15) e 30 dias solto.\n' +
                '2. Ação Penal: Pública incondicionada (regra, MP titular, denúncia); Pública condicionada à representação (prazo decadencial de 6 meses); Privada (queixa-crime, 6 meses do conhecimento da autoria).\n' +
                '3. Competência Penal Federal: Crimes contra bens, serviços ou interesses da União/autarquias/empresas públicas federais, crimes a bordo de navios/aeronaves (ressalvada competência militar) e crimes contra organização do trabalho.',
              summary:
                'Atenção especial aos prazos do IP na Justiça Federal (15+15 preso) e à Súmula Vinculante 14.',
            },
            flashcards: [
              {
                front: 'Qual o prazo para conclusão do Inquérito Policial na Justiça Federal quando o indiciado está preso?',
                back: '15 dias, prorrogável por mais 15 dias mediante pedido fundamentado da autoridade policial (Art. 66 da Lei 5.010/1966) — diferente dos 10 dias do CPP comum.',
                hint: 'Atenção: prova do TRF (Justiça Federal) cobra o prazo da Lei 5.010/66!',
              },
              {
                front: 'O Delegado de Polícia pode determinar o arquivamento dos autos do Inquérito Policial?',
                back: 'Não! Pelo Art. 17 do CPP, a autoridade policial não poderá mandar arquivar autos de inquérito (princípio da indisponibilidade).',
              },
            ],
            tasks: [
              {
                title: 'Comparar prazos de Inquérito Policial no CPP vs Justiça Federal (Lei 5.010/66)',
                estimatedMinutes: 30,
                priority: 'medium',
              },
            ],
          },
        ];

  return [...commonSubjects, ...areaSubjects];
}

export function getTrf3TopicSuggestions(
  subjectName: string,
  area: Trf3TechnicianArea
): string[] {
  const lower = subjectName.toLowerCase();

  if (lower.includes('portugu')) {
    return [
      'Concordância verbal e partícula "se" (padrão FCC)',
      'Uso da crase: casos proibidos e facultativos (FCC)',
      'Reescrita de frases e valor das conjunções (FCC)',
      'Regência verbal e pronome relativo com preposição',
    ];
  }
  if (lower.includes('lógic') || lower.includes('matem')) {
    return [
      'Negação de proposições e Leis de De Morgan',
      'Equivalências da condicional (Contrapositiva e Disjunção)',
      'Negação de quantificadores (Todo, Algum, Nenhum)',
      'Porcentagem, razão e regra de três composta (FCC)',
    ];
  }
  if (lower.includes('constitucional')) {
    return [
      'Arts. 106 a 110 CF — Justiça Federal e competência dos TRFs',
      'Art. 5º CF — Direitos fundamentais e remédios constitucionais',
      'Arts. 37 a 41 CF — Administração Pública e servidores',
      'Art. 109 CF — O que vai para a Justiça Federal vs Estadual',
    ];
  }
  if (lower.includes('administrativo')) {
    return [
      'Lei 8.112/1990 — Posse, exercício, PAD e prescrição',
      'Lei 14.133/2021 — Modalidades e dispensa/inexigibilidade',
      'Atos administrativos: requisitos, atributos e extinção',
      'Lei 8.429/1992 atualizada — Dolo específico e prazos na Improbidade',
    ];
  }
  if (lower.includes('processual civil') || lower.includes('cpc')) {
    return [
      'Contagem de prazos em dias úteis e prazo em dobro (Art. 219 e 229 CPC)',
      'Tutela provisória de urgência e de evidência (CPC)',
      'Citações, intimações e nulidades processuais',
      'Competência absoluta vs relativa e suspeição/impedimento',
    ];
  }
  if (lower.includes('processual penal') || lower.includes('cpp')) {
    return [
      'Inquérito Policial na Justiça Federal (Lei 5.010/66) e SV 14',
      'Ação Penal pública incondicionada, condicionada e privada',
      'Competência criminal da Justiça Federal (Art. 109 CF)',
      'Prisão em flagrante, preventiva e medidas cautelares',
    ];
  }
  if (
    lower.includes('regimento') ||
    lower.includes('trf-3') ||
    lower.includes('trf3') ||
    lower.includes('legislação') ||
    lower.includes('cnj')
  ) {
    return [
      'Regimento Interno TRF-3 — Plenário, Órgão Especial, Seções e Turmas',
      'Lei 11.416/2006 — Carreira dos Servidores do PJU e qualificações',
      'Resolução CNJ 400/2021 (Sustentabilidade) e 401/2021 (Acessibilidade)',
      'Ética no Serviço Público Federal e deveres do Técnico Judiciário',
    ];
  }
  if (
    lower.includes('segurança') ||
    lower.includes('cysa') ||
    lower.includes('sc-200') ||
    lower.includes('redes') ||
    lower.includes('ti') ||
    lower.includes('dados') ||
    lower.includes('software')
  ) {
    return [
      'Segurança da Informação, Criptografia Assimétrica e NIST 800-61 (TRF-3 TI)',
      'LGPD (Lei 13.709/2018) e Resolução CNJ 396/2021 (Segurança Cibernética)',
      'Banco de Dados Relacional, ACID e comandos SQL (FCC TI)',
      'Redes TCP/IP, Firewalls, Zero Trust e ITIL 4 (TRF-3 TI)',
    ];
  }

  return [
    `Pontos mais cobrados pela banca FCC nesta matéria (TRF-3 Técnico)`,
    `Pegadinhas de prova e prazos essenciais para Técnico Judiciário TRF-3`,
    `Questões comentadas estilo TRF-3 Técnico (${area === 'ti' ? 'Apoio Especializado TI' : 'Área Administrativa'})`,
  ];
}

export function getTargetTopicSuggestions(
  subjectName: string,
  target: TutorTargetConfig
): string[] {
  if (target.mode === 'concurso') {
    if (target.concursoPreset === 'custom') {
      const name = (target.customConcursoName ?? '').trim() || 'Concurso';
      return [
        `Tópicos de maior incidência de ${subjectName} (${name})`,
        `Pegadinhas e questões comentadas para ${name}`,
        `Resumo de regras, prazos e exceções em ${subjectName}`,
      ];
    }
    return getTrf3TopicSuggestions(
      subjectName,
      target.concursoPreset === 'trf3_ti' ? 'ti' : 'admin'
    );
  }

  if (target.mode === 'certificacao') {
    const cert = (target.certificationName ?? '').trim() || 'Certificação';
    const stage = findMicrosoftTrailStage(cert) ?? findMicrosoftTrailStage(subjectName);
    if (stage) {
      return stage.cadernoTopics;
    }
    return [
      `Domínios do exame ${cert} aplicados a ${subjectName}`,
      `Cenários práticos e troubleshooting para ${cert}`,
      `Pegadinhas de prova e termos oficiais da ${cert}`,
      `Simulado comentado estilo ${cert}`,
    ];
  }

  return [
    `Fundamentos essenciais de ${subjectName}`,
    `Conexões e exemplos práticos de ${subjectName}`,
    `Pontos principais dos seus materiais de ${subjectName}`,
  ];
}
