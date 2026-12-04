import type { TopicMasteryRecord, TutorMessage, WeakPointRecord } from '../types/study.ts';

export type MicrosoftExamCode = 'AZ-900' | 'SC-200' | 'SC-300' | 'AZ-500' | 'SC-401' | 'SC-100';
export type SupportedExamCode = MicrosoftExamCode | 'C|SA';

export interface ExamDomainBlueprint {
  domain: string;
  weightLabel: string;
  weightPct: number;
  subtopics: string[];
}

export interface ExamBlueprint {
  code: SupportedExamCode;
  officialTitle: string;
  provider: 'Microsoft' | 'EC-Council';
  scenarioStyle: 'microsoft_csirt' | 'microsoft_role' | 'eccouncil_soc';
  domains: ExamDomainBlueprint[];
  fictitiousCompanies: readonly string[];
}

export const MICROSOFT_FICTITIOUS_COMPANIES = [
  'Contoso',
  'Woodgrove Bank',
  'Alpine Ski House',
  'Fabrikam',
  'Tailwind Traders',
  'Northwind Traders',
  'Litware',
  'Wingtip Toys',
  'Fourth Coffee',
  "Margie's Travel",
] as const;

export const ECCOUNCIL_FICTITIOUS_COMPANIES = [
  'Vanguard FinTech',
  'Meridian Health Systems',
  'Aegis Logistics',
  'Helios Energy Grid',
  'Kestrel Telecom',
  'Atlas Retail Group',
  'Boreal Cloud Corp',
  'Orion Maritime',
] as const;

export const MICROSOFT_EXAM_DOMAINS: Record<MicrosoftExamCode, ExamDomainBlueprint[]> = {
  'SC-200': [
    {
      domain: 'Operações de Segurança, Postura e Custos (Sentinel & Exposure)',
      weightLabel: '20-25%',
      weightPct: 25,
      subtopics: [
        'Métrica nativa _IsBillable e ingestão Basic/Auxiliary vs Analytics Logs no Microsoft Sentinel',
        'Gerenciamento de exposição e Attack Path em Microsoft Defender Vulnerability Management / Exposure Management',
        'Attack Surface Reduction (ASR) e regras de mitigação de pós-exploração',
        'Content Hub, Data Collection Rules (DCR) e transformações em tempo de ingestão no Sentinel',
      ],
    },
    {
      domain: 'Investigação e Contenção no Portal Unificado Defender XDR',
      weightLabel: '25-30%',
      weightPct: 30,
      subtopics: [
        'Contenção de credenciais: revogação de sessões/refresh tokens vs redefinição simples de senha',
        'ZAP (Zero-hour Auto Purge) e investigação de phishing/AiTM no Defender for Office 365',
        'Isolamento de host, Live Response e coleta de pacote de investigação no Defender for Endpoint',
        'Attack Disruption automático e Unified RBAC no Portal Unificado do Microsoft Defender XDR',
      ],
    },
    {
      domain: 'Detecção e Automação SOAR no Microsoft Sentinel',
      weightLabel: '25-30%',
      weightPct: 25,
      subtopics: [
        'Analytics Rules: Scheduled vs NRT (Near-Real-Time) vs Fusion e prevenção de duplicidade de incidentes',
        'Automation Rules (triagem e resposta leve) vs Playbooks Logic Apps (orquestração complexa)',
        'Watchlists, UEBA e correlação multi-estágio com matriz MITRE ATT&CK',
      ],
    },
    {
      domain: 'Threat Hunting (KQL) e Microsoft Security Copilot',
      weightLabel: '20-25%',
      weightPct: 20,
      subtopics: [
        'Otimização KQL (where antes de summarize/join, project, parse, make-series) em tabelas DeviceProcessEvents e SigninLogs',
        'Promptbooks do Microsoft Security Copilot para sumarização de incidentes, análise de scripts e hunting KQL',
        'Correlação entre IdentityLogonEvents, EmailEvents e DeviceNetworkEvents em movimentação lateral',
      ],
    },
  ],
  'SC-300': [
    {
      domain: 'Implementação de Identidades no Microsoft Entra ID',
      weightLabel: '20-25%',
      weightPct: 25,
      subtopics: [
        'Entra Connect Sync vs Entra Cloud Sync em cenários multi-floresta desconectadas e Password Hash Sync',
        'Políticas modernas de Authentication Methods (FIDO2/Passkeys, CBA) vs políticas legadas de MFA/SSPR',
        'Workload Identities, Service Principals, App Registrations e permissões delegadas vs de aplicação',
      ],
    },
    {
      domain: 'Conditional Access e Zero Trust de Identidade',
      weightLabel: '25-30%',
      weightPct: 30,
      subtopics: [
        'Ordem de avaliação de políticas de Conditional Access, Grant Controls, Authentication Strength e contas Break-Glass',
        'Continuous Access Evaluation (CAE) e Session Controls para revogação quase instantânea de tokens',
        'Token Protection, proteção contra AiTM phishing e exclusões seguras em políticas corporativas',
      ],
    },
    {
      domain: 'Microsoft Entra ID Protection e Resposta a Comprometimento',
      weightLabel: '20-25%',
      weightPct: 20,
      subtopics: [
        'Sign-in Risk vs User Risk: contenção imediata (Revoke Sessions + Disable/Require Password Change) vs descarte de risco',
        'Investigação de vazamento de credenciais, Impossible Travel e consentimento ilícito de aplicativos OAuth',
      ],
    },
    {
      domain: 'PIM e Governança de Identidades (Entra ID Governance)',
      weightLabel: '25-30%',
      weightPct: 25,
      subtopics: [
        'Privileged Identity Management (PIM): Eligible vs Active, exigência de MFA, aprovação e janela máxima de ativação',
        'Entitlement Management (Access Packages), Access Reviews automatizadas e Lifecycle Workflows',
      ],
    },
  ],
  'AZ-500': [
    {
      domain: 'Identidade e Acesso em Recursos Azure',
      weightLabel: '15-20%',
      weightPct: 20,
      subtopics: [
        'Azure RBAC vs Entra ID Roles e escopo de herança (Management Group → Subscription → Resource Group)',
        'Managed Identities (System-Assigned vs User-Assigned) e PIM for Azure Resources em pipelines e VMs',
      ],
    },
    {
      domain: 'Segurança de Rede no Azure',
      weightLabel: '25-30%',
      weightPct: 28,
      subtopics: [
        'Private Endpoint (Private Link, IP privado na VNet) vs Service Endpoint em Storage/Key Vault/SQL',
        'Azure Firewall Premium (IDPS, TLS Inspection, FQDN) vs NSG/ASG vs Application Gateway WAF',
        'Azure Bastion, UDR (User-Defined Routes) com NVA e proteção contra DDoS',
      ],
    },
    {
      domain: 'Segurança de Computação, Storage, AKS e Key Vault',
      weightLabel: '25-30%',
      weightPct: 26,
      subtopics: [
        'Azure Key Vault: RBAC no plano de dados vs Access Policies legadas, Soft Delete e Purge Protection',
        'Azure Storage: SAS de delegação de usuário (Entra ID) vs Account Keys e Customer-Managed Keys (CMK)',
        'Segurança de AKS (Workload Identity, Azure Policy for AKS, Private Cluster) e Confidential Computing',
      ],
    },
    {
      domain: 'Postura em Nuvem (CSPM) e Microsoft Defender for Cloud',
      weightLabel: '25-30%',
      weightPct: 26,
      subtopics: [
        'Defender CSPM: Attack Path Analysis, Cloud Security Explorer e remediação de Secure Score',
        'Planos CWPP (Defender for Servers/Storage/Containers), JIT VM Access e conector contínuo para Sentinel',
      ],
    },
  ],
  'SC-401': [
    {
      domain: 'Classificação e Descoberta de Dados no Microsoft Purview',
      weightLabel: '25-30%',
      weightPct: 27,
      subtopics: [
        'Sensitive Information Types (SITs) vs Exact Data Match (EDM) vs Trainable Classifiers para dados não estruturados',
        'Content Explorer, Activity Explorer e descoberta de dados em Shadow AI / endpoints',
      ],
    },
    {
      domain: 'Sensitivity Labels e Criptografia RMS',
      weightLabel: '25-30%',
      weightPct: 27,
      subtopics: [
        'Ordem de prioridade de Sensitivity Labels, conflito entre rótulo manual e auto-rotulagem e escopos (Files, Groups & Sites)',
        'Double Key Encryption (DKE), marcações dinâmicas e proteção de reuniões/containers no Teams',
      ],
    },
    {
      domain: 'Data Loss Prevention (DLP) e Adaptive Protection',
      weightLabel: '25-30%',
      weightPct: 28,
      subtopics: [
        'Políticas DLP no Exchange, SharePoint, Teams e Endpoint DLP — validação obrigatória em Simulation Mode antes do bloqueio',
        'Adaptive Protection integrando Insider Risk Management com políticas dinâmicas de DLP e Conditional Access',
        'Correlação de incidentes e alertas de DLP do Purview no Portal Unificado do Microsoft Defender XDR',
      ],
    },
    {
      domain: 'Ciclo de Vida, Retenção, eDiscovery e Insider Risk',
      weightLabel: '15-20%',
      weightPct: 18,
      subtopics: [
        'Precedência em conflitos de Retention Policies vs Retention Labels (Retenção vence Exclusão, maior período vence) e Records Management',
        'eDiscovery Premium (Legal Hold, Review Sets) e investigação preservando privacidade no Insider Risk Management',
      ],
    },
  ],
  'SC-100': [
    {
      domain: 'Arquitetura Zero Trust e Frameworks Corporativos',
      weightLabel: '25-30%',
      weightPct: 28,
      subtopics: [
        'Integração Zero Trust ponta a ponta unindo Entra ID (SC-300), Defender XDR/Sentinel (SC-200), AZ-500 e Purview (SC-401)',
        'Microsoft Cloud Security Benchmark (MCSB) e Cloud Adoption Framework (CAF) Secure Methodology em Landing Zones',
      ],
    },
    {
      domain: 'Defesa contra Ransomware e Resiliência Operacional',
      weightLabel: '25-30%',
      weightPct: 27,
      subtopics: [
        'Enterprise Access Model (Tiering moderno), proteção do plano de controle e isolamento contra movimentação lateral',
        'Imutabilidade de backups (WORM, Multi-user Authorization / Resource Guard) e contenção automatizada via Attack Disruption',
      ],
    },
    {
      domain: 'Governança Multi-Cloud e Segurança de Infraestrutura Híbrida',
      weightLabel: '25-30%',
      weightPct: 27,
      subtopics: [
        'Microsoft Defender for Cloud Multi-Cloud (AWS/GCP), Azure Arc e federação de identidades (Workload Identity Federation)',
        'Arquitetura de rede hub-and-spoke segura, inspeção centralizada e microsegmentação para cargas críticas',
      ],
    },
    {
      domain: 'Design de Segurança de Aplicações, Dados e Operações SOC',
      weightLabel: '15-20%',
      weightPct: 18,
      subtopics: [
        'Arquitetura de SIEM/XDR em escala corporativa (multi-workspace vs workspace único, retenção e custos Sentinel)',
        'Design de proteção de dados e IA corporativa com Microsoft Purview, Security Copilot e controle de acesso adaptativo',
      ],
    },
  ],
  'AZ-900': [
    {
      domain: 'Conceitos de Nuvem e Responsabilidade Compartilhada',
      weightLabel: '25-30%',
      weightPct: 28,
      subtopics: [
        'Modelo de Responsabilidade Compartilhada em IaaS, PaaS e SaaS (identidade, dados e rede vs hardware físico)',
        'CapEx vs OpEx, nuvem híbrida, elasticidade vs escalabilidade e alta disponibilidade',
      ],
    },
    {
      domain: 'Arquitetura e Serviços Principais do Azure',
      weightLabel: '35-40%',
      weightPct: 38,
      subtopics: [
        'Regiões, Availability Zones, Region Pairs e SLA composto',
        'Hierarquia de escopo (Management Groups → Subscriptions → Resource Groups → Resources) e serviços de rede/computação',
      ],
    },
    {
      domain: 'Gerenciamento, Governança e Segurança Base',
      weightLabel: '30-35%',
      weightPct: 34,
      subtopics: [
        'Azure Policy vs Azure RBAC vs Resource Locks (CanNotDelete e ReadOnly mesmo para Owner)',
        'Azure Pricing Calculator vs TCO Calculator, Azure Cost Management, Azure Advisor e Service Health',
      ],
    },
  ],
};

export const ECCOUNCIL_CSA_DOMAINS: ExamDomainBlueprint[] = [
  {
    domain: 'Security Operations and Management',
    weightLabel: '15%',
    weightPct: 15,
    subtopics: [
      'Papéis e escalonamento SOC (L1 Triage, L2 Investigation, L3 Threat Hunting & CSIRT)',
      'Métricas SOC (MTTD, MTTR, taxa de falsos positivos/negativos e SLAs de severidade)',
      'Integração People, Processes & Technology (SIEM, SOAR, EDR, NDR)',
    ],
  },
  {
    domain: 'Understanding Cyber Threats, IoCs, and Attack Methodology',
    weightLabel: '20%',
    weightPct: 20,
    subtopics: [
      'Identificação de IoCs (IP/domínio C2, hash, User-Agent, mutex, persistence registry keys)',
      'Cyber Kill Chain e mapeamento de TTPs no MITRE ATT&CK (Credential Dumping, Lateral Movement)',
      'Detecção de ataques web/rede e endpoint: SQLi/XSS, Password Spraying, Phishing/BEC e Fileless/LotL',
    ],
  },
  {
    domain: 'Incidents, Events, and Logging',
    weightLabel: '20%',
    weightPct: 20,
    subtopics: [
      'Análise de Windows Event Logs críticos (4624, 4625, 4648, 4688, 4698, 4720, 1102) e Sysmon (Event IDs 1, 3, 7, 11)',
      'Inspeção de logs Linux (auth.log, syslog, auditd) e telemetria de Firewall, Proxy, DNS e HTTP status codes',
      'Coleta centralizada, normalização de logs, sincronização NTP/UTC e retenção forense',
    ],
  },
  {
    domain: 'Incident Detection with SIEM',
    weightLabel: '20%',
    weightPct: 20,
    subtopics: [
      'Arquitetura SIEM: agentes/collectors, parsing/regex, indexação e regras de correlação multi-fonte',
      'Baseline comportamental vs detecção baseada em assinaturas e redução de alert fatigue / falsos positivos',
      'Casos de uso SIEM para brute force bem-sucedido (4625 seguido de 4624), data exfiltration e privilege escalation',
    ],
  },
  {
    domain: 'Enhanced Incident Detection with Threat Intelligence',
    weightLabel: '10%',
    weightPct: 10,
    subtopics: [
      'Tipos de Threat Intelligence (Strategic, Tactical, Operational, Technical) para o analista SOC',
      'Padrões STIX/TAXII, Threat Feeds e enriquecimento automático de alertas no SIEM sem gerar falsos positivos',
    ],
  },
  {
    domain: 'Incident Response',
    weightLabel: '15%',
    weightPct: 15,
    subtopics: [
      'Ciclo de Resposta a Incidentes (Preparation → Detection/Triage → Containment → Eradication → Recovery → Post-Incident)',
      'Ordem de volatilidade (memória RAM, conexões ativas, processos antes de disco) e preservação da cadeia de custódia',
      'Critérios de contenção imediata vs escalonamento SOC L1→L2→CSIRT e documentação formal de incidentes',
    ],
  },
];

export const EXAM_BLUEPRINTS: Record<SupportedExamCode, ExamBlueprint> = {
  'SC-200': {
    code: 'SC-200',
    officialTitle: 'Microsoft Security Operations Analyst (SC-200)',
    provider: 'Microsoft',
    scenarioStyle: 'microsoft_csirt',
    domains: MICROSOFT_EXAM_DOMAINS['SC-200'],
    fictitiousCompanies: MICROSOFT_FICTITIOUS_COMPANIES,
  },
  'C|SA': {
    code: 'C|SA',
    officialTitle: 'EC-Council Certified SOC Analyst (C|SA 312-39 v2)',
    provider: 'EC-Council',
    scenarioStyle: 'eccouncil_soc',
    domains: ECCOUNCIL_CSA_DOMAINS,
    fictitiousCompanies: ECCOUNCIL_FICTITIOUS_COMPANIES,
  },
  'AZ-900': {
    code: 'AZ-900',
    officialTitle: 'Microsoft Azure Fundamentals (AZ-900)',
    provider: 'Microsoft',
    scenarioStyle: 'microsoft_role',
    domains: MICROSOFT_EXAM_DOMAINS['AZ-900'],
    fictitiousCompanies: MICROSOFT_FICTITIOUS_COMPANIES,
  },
  'SC-300': {
    code: 'SC-300',
    officialTitle: 'Microsoft Identity and Access Administrator (SC-300)',
    provider: 'Microsoft',
    scenarioStyle: 'microsoft_role',
    domains: MICROSOFT_EXAM_DOMAINS['SC-300'],
    fictitiousCompanies: MICROSOFT_FICTITIOUS_COMPANIES,
  },
  'AZ-500': {
    code: 'AZ-500',
    officialTitle: 'Microsoft Azure Security Engineer Associate (AZ-500)',
    provider: 'Microsoft',
    scenarioStyle: 'microsoft_role',
    domains: MICROSOFT_EXAM_DOMAINS['AZ-500'],
    fictitiousCompanies: MICROSOFT_FICTITIOUS_COMPANIES,
  },
  'SC-401': {
    code: 'SC-401',
    officialTitle: 'Microsoft Information Security Administrator (SC-401)',
    provider: 'Microsoft',
    scenarioStyle: 'microsoft_role',
    domains: MICROSOFT_EXAM_DOMAINS['SC-401'],
    fictitiousCompanies: MICROSOFT_FICTITIOUS_COMPANIES,
  },
  'SC-100': {
    code: 'SC-100',
    officialTitle: 'Microsoft Cybersecurity Architect (SC-100)',
    provider: 'Microsoft',
    scenarioStyle: 'microsoft_role',
    domains: MICROSOFT_EXAM_DOMAINS['SC-100'],
    fictitiousCompanies: MICROSOFT_FICTITIOUS_COMPANIES,
  },
};

export function extractMicrosoftExamCode(input: string): MicrosoftExamCode | null {
  const norm = String(input ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '');

  if (norm.includes('SC200')) return 'SC-200';
  if (norm.includes('SC300')) return 'SC-300';
  if (norm.includes('AZ500')) return 'AZ-500';
  if (norm.includes('SC401')) return 'SC-401';
  if (norm.includes('SC100')) return 'SC-100';
  if (norm.includes('AZ900')) return 'AZ-900';
  return null;
}

export function extractExamCode(input: string): SupportedExamCode | null {
  const msCode = extractMicrosoftExamCode(input);
  if (msCode) return msCode;

  const rawUpper = String(input ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
  const norm = rawUpper.replace(/[^A-Z0-9]+/g, '');

  if (
    norm.includes('31239') ||
    norm.includes('CERTIFIEDSOCANALYST') ||
    /\bC\|?SA\b/.test(rawUpper)
  ) {
    return 'C|SA';
  }
  return null;
}

export function resolveAdaptiveCertKey(params: {
  certName?: string;
  subjectName?: string;
  targetLabel?: string;
  subjectId?: string;
}): string {
  const fromCert = extractExamCode(params.certName ?? '');
  if (fromCert) return fromCert;
  const fromSubj = extractExamCode(params.subjectName ?? '');
  if (fromSubj) return fromSubj;
  const fromLabel = extractExamCode(params.targetLabel ?? '');
  if (fromLabel) return fromLabel;
  if (params.certName?.trim()) return params.certName.trim();
  if (params.subjectId?.trim()) return `subj:${params.subjectId.trim()}`;
  return params.targetLabel?.trim() || 'geral';
}

export interface AdaptiveQuestionSlot {
  slotIndex: number;
  focusType: 'gap' | 'domain_review';
  domain: string;
  subtopic: string;
  focusLabel: string;
  streakProgress?: string;
  preferredCompany: string;
  evidenceHint?: string;
}

interface GapCandidate {
  domain: string;
  subtopic: string;
  score: number;
  consecutiveCorrect: number;
  lastCompanyUsed?: string;
  evidenceHint: string;
}

function normalizeTopicKey(value: string): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function extractRecentCompaniesFromMessages(messages: TutorMessage[] = []): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  const recent = messages.slice(-12);

  const checkText = (txt?: string) => {
    if (!txt) return;
    const lower = txt.toLowerCase();
    for (const company of MICROSOFT_FICTITIOUS_COMPANIES) {
      if (lower.includes(company.toLowerCase()) && !seen.has(company)) {
        seen.add(company);
        found.push(company);
      }
    }
  };

  for (const msg of recent) {
    if (msg.guidedQuestion?.scenarioCompany && !seen.has(msg.guidedQuestion.scenarioCompany)) {
      seen.add(msg.guidedQuestion.scenarioCompany);
      found.push(msg.guidedQuestion.scenarioCompany);
    }
    checkText(msg.guidedQuestion?.question);
    if (Array.isArray(msg.guidedQuestions)) {
      for (const q of msg.guidedQuestions) {
        if (q.scenarioCompany && !seen.has(q.scenarioCompany)) {
          seen.add(q.scenarioCompany);
          found.push(q.scenarioCompany);
        }
        checkText(q.question);
      }
    }
  }
  return found;
}

export function buildWeightedBlueprintSubtopicPool(
  domains: ExamDomainBlueprint[],
  rotationOffset = 0
): Array<{ domain: string; subtopic: string; weightLabel: string }> {
  if (domains.length === 0) return [];
  // Expand domains proportionally to their exam weight (1 slot per ~10% weight) so heavier domains appear proportionally more often
  const expandedSequence: Array<{ domainIdx: number; bp: ExamDomainBlueprint }> = [];
  const tickets = domains.map((bp, domainIdx) => ({
    domainIdx,
    bp,
    slots: Math.max(1, Math.round(bp.weightPct / 10)),
  }));
  const maxSlots = Math.max(...tickets.map((t) => t.slots));
  for (let round = 0; round < maxSlots; round++) {
    for (let i = 0; i < tickets.length; i++) {
      const shiftedIdx = (i + rotationOffset) % tickets.length;
      const item = tickets[shiftedIdx];
      if (round < item.slots) {
        expandedSequence.push({ domainIdx: item.domainIdx, bp: item.bp });
      }
    }
  }

  const subCounters = new Map<number, number>();
  return expandedSequence.map(({ domainIdx, bp }) => {
    const used = subCounters.get(domainIdx) ?? 0;
    const subtopic = bp.subtopics[used % bp.subtopics.length] ?? bp.domain;
    subCounters.set(domainIdx, used + 1);
    return {
      domain: bp.domain,
      subtopic,
      weightLabel: bp.weightLabel,
    };
  });
}

export function buildAdaptiveQuestionPlan(params: {
  certKey: string;
  subjectId?: string;
  subjectName?: string;
  questionCount: number;
  topicMastery?: TopicMasteryRecord[];
  weakPoints?: WeakPointRecord[];
  weakCards?: Array<{ front: string; back: string; hardCount?: number }>;
  recentCompanies?: string[];
  totalPriorAttempts?: number;
}): {
  examCode: SupportedExamCode | null;
  slots: AdaptiveQuestionSlot[];
  activeGapCount: number;
  masteredGapCount: number;
} {
  const examCode =
    extractExamCode(params.certKey) ?? extractExamCode(params.subjectName ?? '');
  const blueprint = examCode ? EXAM_BLUEPRINTS[examCode] : null;
  const blueprints = blueprint?.domains ?? null;
  const companyPool = blueprint?.fictitiousCompanies ?? MICROSOFT_FICTITIOUS_COMPANIES;
  const questionCount = Math.max(1, Math.min(6, Math.round(params.questionCount || 1)));

  const relevantMastery = (params.topicMastery ?? []).filter((rec) => {
    const recExam = extractExamCode(rec.certCode);
    if (examCode && recExam) return recExam === examCode;
    if (params.subjectId && rec.subjectId) return rec.subjectId === params.subjectId;
    return normalizeTopicKey(rec.certCode) === normalizeTopicKey(params.certKey);
  });

  const gapMap = new Map<string, GapCandidate>();
  let masteredGapCount = 0;

  // 1. Add unresolved / struggling items from persisted topicMastery
  for (const rec of relevantMastery) {
    if (rec.mastered && rec.consecutiveCorrect >= 2) {
      masteredGapCount += 1;
      continue;
    }
    const needsReinforcement =
      !rec.mastered || rec.wrongCount > 0 || rec.doubtCount > 0 || rec.consecutiveCorrect < 2;
    if (!needsReinforcement) continue;

    const key = normalizeTopicKey(rec.subtopic);
    const score =
      rec.gapWeight * 2 +
      rec.wrongCount * 5 +
      rec.doubtCount * 4 +
      Math.max(0, 2 - rec.consecutiveCorrect) * 2;
    gapMap.set(key, {
      domain: rec.domain || (blueprints?.[0]?.domain ?? 'Domínio da Certificação'),
      subtopic: rec.subtopic,
      score,
      consecutiveCorrect: rec.consecutiveCorrect,
      lastCompanyUsed: rec.lastCompanyUsed,
      evidenceHint: `${rec.wrongCount} erro(s), ${rec.doubtCount} dúvida(s), sequência ${rec.consecutiveCorrect}/2`,
    });
  }

  // 2. Add unresolved WeakPoints ("Analisar meus pontos fracos" + chat errors)
  const relevantWeakPoints = (params.weakPoints ?? []).filter(
    (wp) =>
      wp.severity !== 'resolved' &&
      (!params.subjectId || !wp.subjectId || wp.subjectId === params.subjectId)
  );
  for (const wp of relevantWeakPoints) {
    const key = normalizeTopicKey(wp.topic);
    if (!key) continue;
    const existing = gapMap.get(key);
    const wpBoost = wp.severity === 'high' ? 9 : 6;
    if (existing) {
      existing.score += wpBoost;
      existing.evidenceHint = `${existing.evidenceHint} · Diagnóstico: ${wp.evidence.slice(0, 90)}`;
    } else {
      gapMap.set(key, {
        domain: blueprints?.[0]?.domain ?? (params.subjectName || 'Diagnóstico de Pontos Fracos'),
        subtopic: wp.topic,
        score: wpBoost,
        consecutiveCorrect: 0,
        evidenceHint: wp.evidence.slice(0, 120) || 'Mapeado em Pontos Fracos',
      });
    }
  }

  // 3. Add struggling flashcards (hardCount > 0)
  const strugglingCards = (params.weakCards ?? []).filter((c) => (c.hardCount ?? 0) > 0);
  for (const card of strugglingCards.slice(0, 8)) {
    const cleanFront = String(card.front ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 88);
    if (!cleanFront) continue;
    const key = normalizeTopicKey(cleanFront);
    const existing = gapMap.get(key);
    const cardScore = 4 + (card.hardCount ?? 1) * 2;
    if (existing) {
      existing.score += cardScore;
    } else {
      gapMap.set(key, {
        domain: blueprints?.[0]?.domain ?? (params.subjectName || 'Revisão Espaçada'),
        subtopic: cleanFront,
        score: cardScore,
        consecutiveCorrect: 0,
        evidenceHint: `Flashcard marcado como difícil ${card.hardCount ?? 1}x`,
      });
    }
  }

  const rankedGaps = Array.from(gapMap.values()).sort((a, b) => b.score - a.score);
  const recentSet = new Set(
    (params.recentCompanies ?? []).map((c) => c.trim().toLowerCase()).filter(Boolean)
  );

  const pickNextCompany = (avoidCompany?: string): string => {
    const avoidLower = avoidCompany?.trim().toLowerCase();
    for (const company of companyPool) {
      const lower = company.toLowerCase();
      if (lower !== avoidLower && !recentSet.has(lower)) {
        recentSet.add(lower);
        return company;
      }
    }
    for (const company of companyPool) {
      if (company.toLowerCase() !== avoidLower) {
        return company;
      }
    }
    return companyPool[0];
  };

  // Determine 70/30 allocation
  const totalAttempts =
    typeof params.totalPriorAttempts === 'number'
      ? params.totalPriorAttempts
      : relevantMastery.reduce((acc, r) => acc + r.attempts, 0);

  let gapSlotCount = 0;
  if (rankedGaps.length > 0) {
    if (questionCount === 1) {
      // Exact 70/30 cycle across consecutive single questions (slots 0..6 = gap, 7..9 = domain review)
      gapSlotCount = totalAttempts % 10 < 7 ? 1 : 0;
    } else {
      gapSlotCount = Math.max(1, Math.round(questionCount * 0.7));
    }
  }

  // Build weighted domain-review pool proportional to official blueprint percentages
  const domainPool: Array<{ domain: string; subtopic: string }> = blueprints
    ? buildWeightedBlueprintSubtopicPool(blueprints, totalAttempts % blueprints.length).map(
        ({ domain, subtopic }) => ({ domain, subtopic })
      )
    : [
        {
          domain: params.subjectName || params.certKey,
          subtopic: `Cenário prático aplicado de ${params.subjectName || params.certKey}`,
        },
      ];

  const slots: AdaptiveQuestionSlot[] = [];
  let domainPoolIdx = 0;

  for (let i = 0; i < questionCount; i++) {
    const isGapSlot = i < gapSlotCount && rankedGaps.length > 0;
    if (isGapSlot) {
      const gap = rankedGaps[i % rankedGaps.length];
      const company = pickNextCompany(gap.lastCompanyUsed);
      slots.push({
        slotIndex: i,
        focusType: 'gap',
        domain: gap.domain,
        subtopic: gap.subtopic,
        focusLabel: `Foco em Gap Identificado: ${gap.subtopic}`,
        streakProgress: `${Math.min(2, gap.consecutiveCorrect)}/2 acertos seguidos para dominar`,
        preferredCompany: company,
        evidenceHint: gap.evidenceHint,
      });
    } else {
      const item = domainPool[domainPoolIdx % domainPool.length];
      domainPoolIdx += 1;
      const company = pickNextCompany();
      slots.push({
        slotIndex: i,
        focusType: 'domain_review',
        domain: item.domain,
        subtopic: item.subtopic,
        focusLabel: 'Revisão Geral de Domínio',
        preferredCompany: company,
      });
    }
  }

  return {
    examCode,
    slots,
    activeGapCount: rankedGaps.length,
    masteredGapCount,
  };
}

export function formatAdaptivePlanForPrompt(plan: {
  examCode: SupportedExamCode | null;
  slots: AdaptiveQuestionSlot[];
  activeGapCount: number;
}): string {
  if (plan.slots.length === 0) return '';

  const blueprint = plan.examCode ? EXAM_BLUEPRINTS[plan.examCode] : null;
  const blueprintWeightsText = blueprint
    ? `\nPesos oficiais do blueprint (${blueprint.officialTitle}): ${blueprint.domains
        .map((d) => `${d.domain} (${d.weightLabel})`)
        .join(' | ')}.`
    : '';

  const slotLines = plan.slots
    .map((slot, idx) => {
      const kind =
        slot.focusType === 'gap'
          ? `GAP PRIORITÁRIO (70%) — Atacar até atingir 2 acertos seguidos (${slot.streakProgress ?? '0/2'})`
          : `REVISÃO GERAL DE DOMÍNIO (30%)`;
      return (
        `- Questão ${idx + 1}: [${kind}] | Empresa obrigatória: "${slot.preferredCompany}" | ` +
        `Domínio: "${slot.domain}" | Subtópico alvo: "${slot.subtopic}" | ` +
        `Campo focusType: "${slot.focusType}" | Campo focusLabel: "${slot.focusLabel}"` +
        (slot.evidenceHint ? ` | Motivo do gap: ${slot.evidenceHint}` : '')
      );
    })
    .join('\n');

  return (
    `PLANO ADAPTATIVO 70/30 ATIVO (${plan.examCode ?? 'Certificação'} · ${plan.activeGapCount} gap(s) em aberto):${blueprintWeightsText}\n` +
    `${slotLines}\n` +
    `REGRA DE VARIAÇÃO: Use exatamente a empresa fictícia atribuída a cada questão e varie o ângulo técnico do incidente para que o aluno domine o conceito na prática, não por decoreba.`
  );
}

export function getAdaptiveGapSummary(params: {
  certKey: string;
  subjectId?: string;
  subjectName?: string;
  topicMastery?: TopicMasteryRecord[];
  weakPoints?: WeakPointRecord[];
  weakCards?: Array<{ front: string; back: string; hardCount?: number }>;
}): {
  examCode: SupportedExamCode | null;
  activeGaps: Array<{
    subtopic: string;
    domain: string;
    consecutiveCorrect: number;
    wrongCount: number;
    doubtCount: number;
    source: 'simulado' | 'weak_point' | 'flashcard';
  }>;
  masteredCount: number;
  totalTracked: number;
} {
  const examCode =
    extractExamCode(params.certKey) ?? extractExamCode(params.subjectName ?? '');

  const relevantMastery = (params.topicMastery ?? []).filter((rec) => {
    const recExam = extractExamCode(rec.certCode);
    if (examCode && recExam) return recExam === examCode;
    if (params.subjectId && rec.subjectId) return rec.subjectId === params.subjectId;
    return normalizeTopicKey(rec.certCode) === normalizeTopicKey(params.certKey);
  });

  const masteredCount = relevantMastery.filter(
    (r) => r.mastered && r.consecutiveCorrect >= 2
  ).length;

  const activeMap = new Map<
    string,
    {
      subtopic: string;
      domain: string;
      consecutiveCorrect: number;
      wrongCount: number;
      doubtCount: number;
      source: 'simulado' | 'weak_point' | 'flashcard';
      score: number;
    }
  >();

  for (const r of relevantMastery) {
    if (r.mastered && r.consecutiveCorrect >= 2) continue;
    if (r.wrongCount === 0 && r.doubtCount === 0 && r.consecutiveCorrect >= 2) continue;
    const key = normalizeTopicKey(r.subtopic);
    activeMap.set(key, {
      subtopic: r.subtopic,
      domain: r.domain,
      consecutiveCorrect: r.consecutiveCorrect,
      wrongCount: r.wrongCount,
      doubtCount: r.doubtCount,
      source: 'simulado',
      score: r.gapWeight + r.wrongCount * 3 + r.doubtCount * 2,
    });
  }

  for (const wp of params.weakPoints ?? []) {
    if (wp.severity === 'resolved') continue;
    if (params.subjectId && wp.subjectId && wp.subjectId !== params.subjectId) continue;
    const key = normalizeTopicKey(wp.topic);
    if (!key || activeMap.has(key)) continue;
    activeMap.set(key, {
      subtopic: wp.topic,
      domain: params.subjectName || examCode || 'Diagnóstico',
      consecutiveCorrect: 0,
      wrongCount: wp.severity === 'high' ? 2 : 1,
      doubtCount: 0,
      source: 'weak_point',
      score: wp.severity === 'high' ? 8 : 5,
    });
  }

  for (const card of params.weakCards ?? []) {
    if ((card.hardCount ?? 0) <= 0) continue;
    const cleanFront = card.front.replace(/\s+/g, ' ').trim().slice(0, 72);
    const key = normalizeTopicKey(cleanFront);
    if (!key || activeMap.has(key)) continue;
    activeMap.set(key, {
      subtopic: cleanFront,
      domain: 'Flashcards difíceis',
      consecutiveCorrect: 0,
      wrongCount: 0,
      doubtCount: card.hardCount ?? 1,
      source: 'flashcard',
      score: 3 + (card.hardCount ?? 1),
    });
  }

  const activeGaps = Array.from(activeMap.values())
    .sort((a, b) => b.score - a.score)
    .map(({ score: _score, ...rest }) => rest);

  return {
    examCode,
    activeGaps,
    masteredCount,
    totalTracked: relevantMastery.length,
  };
}

export interface BlueprintDomainCoverage {
  domain: string;
  weightLabel: string;
  weightPct: number;
  subtopics: string[];
  attempts: number;
  correctCount: number;
  wrongCount: number;
  activeGaps: number;
  masteredSubtopics: number;
  accuracyPct: number | null;
}

export function getBlueprintCoverage(params: {
  certKey: string;
  subjectId?: string;
  subjectName?: string;
  topicMastery?: TopicMasteryRecord[];
  weakPoints?: WeakPointRecord[];
}): {
  blueprint: ExamBlueprint | null;
  domains: BlueprintDomainCoverage[];
} {
  const examCode =
    extractExamCode(params.certKey) ?? extractExamCode(params.subjectName ?? '');
  if (!examCode) {
    return { blueprint: null, domains: [] };
  }

  const blueprint = EXAM_BLUEPRINTS[examCode];
  const relevantMastery = (params.topicMastery ?? []).filter((rec) => {
    const recExam = extractExamCode(rec.certCode);
    if (recExam) return recExam === examCode;
    if (params.subjectId && rec.subjectId) return rec.subjectId === params.subjectId;
    return normalizeTopicKey(rec.certCode) === normalizeTopicKey(params.certKey);
  });

  const domains: BlueprintDomainCoverage[] = blueprint.domains.map((bp) => {
    const normDomain = normalizeTopicKey(bp.domain);
    const normSubs = bp.subtopics.map((s) => normalizeTopicKey(s));

    const matched = relevantMastery.filter((rec) => {
      const recDom = normalizeTopicKey(rec.domain);
      const recSub = normalizeTopicKey(rec.subtopic);
      if (recDom && (recDom === normDomain || recDom.includes(normDomain) || normDomain.includes(recDom))) {
        return true;
      }
      return normSubs.some((ns) => ns && recSub && (ns.includes(recSub) || recSub.includes(ns)));
    });

    const attempts = matched.reduce((s, r) => s + r.attempts, 0);
    const correctCount = matched.reduce((s, r) => s + r.correctCount, 0);
    const wrongCount = matched.reduce((s, r) => s + r.wrongCount, 0);
    const activeGaps = matched.filter(
      (r) => !(r.mastered && r.consecutiveCorrect >= 2) && (r.wrongCount > 0 || r.doubtCount > 0)
    ).length;
    const masteredSubtopics = matched.filter(
      (r) => r.mastered && r.consecutiveCorrect >= 2
    ).length;

    return {
      domain: bp.domain,
      weightLabel: bp.weightLabel,
      weightPct: bp.weightPct,
      subtopics: bp.subtopics,
      attempts,
      correctCount,
      wrongCount,
      activeGaps,
      masteredSubtopics,
      accuracyPct: attempts > 0 ? Math.round((correctCount / attempts) * 100) : null,
    };
  });

  return { blueprint, domains };
}

