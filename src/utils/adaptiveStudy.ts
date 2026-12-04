import type {
  ErrorRootCause,
  MockExamAttempt,
  MockExamDomainBreakdown,
  TopicMasteryRecord,
  TutorMessage,
  WeakPointRecord,
} from '../types/study.ts';

export type MicrosoftExamCode = 'AZ-900' | 'SC-200' | 'SC-300' | 'AZ-500' | 'SC-401' | 'SC-100';
export type CompTIAExamCode = 'Security+' | 'CySA+';
export type SupportedExamCode = MicrosoftExamCode | 'C|SA' | CompTIAExamCode;

export interface ExamDomainBlueprint {
  domain: string;
  weightLabel: string;
  weightPct: number;
  subtopics: string[];
}

export interface ExamBlueprint {
  code: SupportedExamCode;
  officialTitle: string;
  provider: 'Microsoft' | 'EC-Council' | 'CompTIA';
  scenarioStyle: 'microsoft_csirt' | 'microsoft_role' | 'eccouncil_soc' | 'comptia_security';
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

export const COMPTIA_FICTITIOUS_COMPANIES = [
  'Northstar Financial',
  'Apex Manufacturing',
  'Cascade Health',
  'Vertex Cloud Systems',
  'Harbor Logistics',
  'Silverline Energy',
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

export const COMPTIA_EXAM_DOMAINS: Record<CompTIAExamCode, ExamDomainBlueprint[]> = {
  'Security+': [
    {
      domain: '1.0 General Security Concepts',
      weightLabel: '12%',
      weightPct: 12,
      subtopics: [
        'Tipos e funções de controles de segurança (Technical/Managerial/Operational/Physical e Preventive/Detective/Compensating)',
        'Zero Trust Architecture (Control Plane vs Data Plane, Policy Engine, Policy Enforcement Point) e Deception',
        'PKI, criptografia simétrica vs assimétrica, certificados digitais e gerenciamento de chaves',
      ],
    },
    {
      domain: '2.0 Threats, Vulnerabilities, and Mitigations',
      weightLabel: '22%',
      weightPct: 22,
      subtopics: [
        'Engenharia social, BEC, watering hole e ataques criptográficos/aplicacionais (SQLi, XSS, CSRF, SSRF)',
        'Tipos de vulnerabilidades (race condition, memory leak, zero-day, misconfiguration) e mitigação por segmentação/hardening',
        'Indicadores de comprometimento (IoCs) e movimentação pós-exploração em endpoints e rede',
      ],
    },
    {
      domain: '3.0 Security Architecture',
      weightLabel: '18%',
      weightPct: 18,
      subtopics: [
        'Modelos em nuvem, responsabilidade compartilhada, containers/serverless e infraestrutura como código (IaC)',
        'Segmentação de rede (VLAN, NAC, SD-WAN, SASE, Zero Trust Network Access) e alta disponibilidade (RTO/RPO/MTTR)',
      ],
    },
    {
      domain: '4.0 Security Operations',
      weightLabel: '28%',
      weightPct: 28,
      subtopics: [
        'Hardening de ativos, gerenciamento de vulnerabilidades (CVSS, validação vs falso positivo) e patch management',
        'Monitoramento SIEM/SOAR, EDR/XDR, DLP, IAM (SSO, SAML, OIDC, OAuth, PAM) e resposta a incidentes (NIST)',
        'Forense digital (cadeia de custódia, preservação de evidências voláteis e hashes)',
      ],
    },
    {
      domain: '5.0 Security Program Management and Oversight',
      weightLabel: '20%',
      weightPct: 20,
      subtopics: [
        'Governança de segurança, políticas (AUP, SLA/MOA/NDA), frameworks (NIST CSF 2.0, ISO 27001) e privacidade (GDPR/LGPD)',
        'Gestão de risco (SLE, ALE, ARO, qualitativo vs quantitativo), third-party risk e auditoria interna/externa',
      ],
    },
  ],
  'CySA+': [
    {
      domain: '1.0 Security Operations',
      weightLabel: '33%',
      weightPct: 33,
      subtopics: [
        'Arquitetura de monitoramento contínuo, ingestão e correlação de telemetria (SIEM, SOAR, EDR, NDR)',
        'Threat Hunting proativo (hipóteses baseadas em TTPs MITRE ATT&CK), análise de tráfego/DNS/HTTP e detecção de anomalias',
        'Enriquecimento com Threat Intelligence (STIX/TAXII, Diamond Model, feeds TLP) e redução de falsos positivos',
      ],
    },
    {
      domain: '2.0 Vulnerability Management',
      weightLabel: '30%',
      weightPct: 30,
      subtopics: [
        'Escopo de varreduras (credentialed vs non-credentialed, ativo vs passivo) e interpretação de métricas CVSS v3.1/v4.0',
        'Priorização baseada em risco (KEV/exploit ativo, criticidade de ativo, exposição na internet) e controles compensatórios',
        'Análise de saída de ferramentas (Nmap, Nessus, Qualys, Burp Suite, SAST/DAST/SBOM) e remediação coordenada',
      ],
    },
    {
      domain: '3.0 Incident Response and Management',
      weightLabel: '20%',
      weightPct: 20,
      subtopics: [
        'Fases de resposta a incidentes (NIST SP 800-61r2: Preparation, Detection & Analysis, Containment/Eradication/Recovery, Post-Incident)',
        'Contenção (isolamento de host, segmentação, revogação de tokens), preservação forense e ordem de volatilidade',
      ],
    },
    {
      domain: '4.0 Reporting and Communication',
      weightLabel: '17%',
      weightPct: 17,
      subtopics: [
        'Comunicação de vulnerabilidades e incidentes para públicos técnicos vs executivos (SLAs, KPIs, KRI, MTTD/MTTR)',
        'Planos de ação, rastreamento de remediação, tratamento de exceções formais e lições aprendidas',
      ],
    },
  ],
};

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
  'Security+': {
    code: 'Security+',
    officialTitle: 'CompTIA Security+ (SY0-701)',
    provider: 'CompTIA',
    scenarioStyle: 'comptia_security',
    domains: COMPTIA_EXAM_DOMAINS['Security+'],
    fictitiousCompanies: COMPTIA_FICTITIOUS_COMPANIES,
  },
  'CySA+': {
    code: 'CySA+',
    officialTitle: 'CompTIA CySA+ (CS0-003)',
    provider: 'CompTIA',
    scenarioStyle: 'comptia_security',
    domains: COMPTIA_EXAM_DOMAINS['CySA+'],
    fictitiousCompanies: COMPTIA_FICTITIOUS_COMPANIES,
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
  if (
    norm.includes('SY0701') ||
    norm.includes('SECURITYPLUS') ||
    rawUpper.includes('SECURITY+') ||
    /\bSEC\+/.test(rawUpper)
  ) {
    return 'Security+';
  }
  if (
    norm.includes('CS0003') ||
    norm.includes('CYSA') ||
    rawUpper.includes('CYSA+')
  ) {
    return 'CySA+';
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

  const allCompanies = [
    ...MICROSOFT_FICTITIOUS_COMPANIES,
    ...ECCOUNCIL_FICTITIOUS_COMPANIES,
    ...COMPTIA_FICTITIOUS_COMPANIES,
  ];

  const checkText = (txt?: string) => {
    if (!txt) return;
    const lower = txt.toLowerCase();
    for (const company of allCompanies) {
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

// ---------------------------------------------------------------------------
// FASE 4: Causas-Raiz, Pares Confundíveis, Distribuição de Blueprint e Relatório
// ---------------------------------------------------------------------------

export const ERROR_ROOT_CAUSE_META: Record<
  ErrorRootCause,
  {
    label: string;
    shortLabel: string;
    description: string;
    remedyHint: string;
  }
> = {
  conceito: {
    label: 'Lacuna de conceito',
    shortLabel: 'Conceito',
    description: 'Faltou dominar a arquitetura, pré-requisito ou comportamento nativo do serviço.',
    remedyHint: 'Revisar a fonte oficial no Tutor e criar flashcard do princípio central.',
  },
  pegadinha: {
    label: 'Pegadinha de enunciado',
    shortLabel: 'Pegadinha',
    description: 'Havia restrição sutil no enunciado (menor custo, menor esforço, ordem de ação ou exceção).',
    remedyHint: 'Destacar as restrições do cenário antes de ler as 4 alternativas.',
  },
  confusao_servicos: {
    label: 'Confusão entre serviços parecidos',
    shortLabel: 'Serviços parecidos',
    description: 'Trocou ferramentas ou políticas com nomes próximos (ex.: Defender for Endpoint × Cloud Apps, Analytics Rule × Automation Rule).',
    remedyHint: 'Comparar escopo, gatilho e plano de atuação na tabela "Não confunda".',
  },
  atencao: {
    label: 'Falta de atenção / pressa',
    shortLabel: 'Atenção',
    description: 'Sabia o conteúdo, mas leu rápido demais ou inverteu a alternativa correta.',
    remedyHint: 'Confirmar a pergunta final (ex.: NÃO, PRIMEIRO, MAIS ECONÔMICO) antes de marcar.',
  },
};

export interface ConfusableServicePair {
  examCode: SupportedExamCode;
  conceptA: string;
  conceptB: string;
  difference: string;
  examTrap: string;
}

export const CURATED_CONFUSABLE_SERVICE_PAIRS: Record<
  SupportedExamCode,
  ConfusableServicePair[]
> = {
  'SC-200': [
    {
      examCode: 'SC-200',
      conceptA: 'Microsoft Defender for Endpoint',
      conceptB: 'Microsoft Defender for Cloud Apps',
      difference:
        'Defender for Endpoint protege dispositivos/hosts (EDR, Live Response, isolamento de máquina, ASR). Defender for Cloud Apps é CASB para aplicativos SaaS, Shadow IT, governança OAuth e políticas de sessão em apps na nuvem.',
      examTrap:
        'Para bloquear download em app SaaS não gerenciado ou revogar app OAuth malicioso → Defender for Cloud Apps. Para isolar workstation ou coletar pacote de investigação de processo → Defender for Endpoint.',
    },
    {
      examCode: 'SC-200',
      conceptA: 'Sentinel Analytics Rule',
      conceptB: 'Sentinel Automation Rule',
      difference:
        'Analytics Rule detecta ameaças via KQL/Fusion/NRT e cria alertas/incidentes. Automation Rule reage a alertas/incidentes já gerados para triagem leve (mudar severidade, atribuir dono, fechar falso positivo) ou disparar Playbooks.',
      examTrap:
        'Se o cenário pede correlacionar logs em KQL para gerar incidente → Analytics Rule. Se o incidente já existe e precisa de triagem automática sem código ou acionar Logic App → Automation Rule.',
    },
    {
      examCode: 'SC-200',
      conceptA: 'Sentinel Basic / Auxiliary Logs',
      conceptB: 'Sentinel Analytics Logs',
      difference:
        'Analytics Logs habilitam regras de detecção agendadas/NRT, alertas e retenção interativa completa. Basic/Auxiliary Logs reduzem custo de ingestão para logs verbosos, mas têm consultas KQL limitadas e não rodam Analytics Rules completas.',
      examTrap:
        'Para reduzir custo de logs de alto volume usados apenas em hunting esporádico → Basic/Auxiliary Logs. Para detecção em tempo quase real → Analytics Logs.',
    },
  ],
  'SC-300': [
    {
      examCode: 'SC-300',
      conceptA: 'Entra Connect Sync',
      conceptB: 'Entra Cloud Sync',
      difference:
        'Entra Connect Sync usa servidor local com banco SQL/rules editor completo (suporta device writeback e filtragem complexa). Entra Cloud Sync usa agente leve na nuvem ideal para múltiplas florestas AD desconectadas.',
      examTrap:
        'Multi-floresta AD desconectada sem conectividade entre si → Entra Cloud Sync. Necessidade de Exchange hybrid writeback avançado ou sincronização de dispositivos híbridos complexa → Entra Connect Sync.',
    },
    {
      examCode: 'SC-300',
      conceptA: 'Sign-in Risk Policy',
      conceptB: 'User Risk Policy',
      difference:
        'Sign-in Risk avalia a probabilidade da tentativa atual de login ser ilegítima (pede MFA ou bloqueia sessão). User Risk indica conta comprometida (exige troca segura de senha ou remediação de credencial).',
      examTrap:
        'Credenciais vazadas na dark web → User Risk (exigir password change / revogar). IP anômalo em uma sessão específica → Sign-in Risk (exigir MFA forte).',
    },
  ],
  'AZ-500': [
    {
      examCode: 'AZ-500',
      conceptA: 'Private Endpoint (Private Link)',
      conceptB: 'Service Endpoint',
      difference:
        'Private Endpoint atribui um IP privado da sua VNet ao recurso PaaS (acessível inclusive via VPN/ExpressRoute on-premises). Service Endpoint roteia o tráfego para o IP público do serviço via backbone Azure sem dar IP privado.',
      examTrap:
        'Se usuários on-premises ou via VNet peering precisarem acessar Storage/SQL exclusivamente por IP privado sem exposição pública → Private Endpoint.',
    },
    {
      examCode: 'AZ-500',
      conceptA: 'Key Vault RBAC (Data Plane)',
      conceptB: 'Key Vault Access Policies (legado)',
      difference:
        'Azure RBAC permite granularidade por recurso/segredo individual via IAM do Azure e PIM. Access Policies aplicam permissões amplas no cofre inteiro.',
      examTrap:
        'Menor privilégio para acessar apenas UM segredo específico no Key Vault → Azure RBAC no plano de dados (modelo recomendado).',
    },
  ],
  'SC-401': [
    {
      examCode: 'SC-401',
      conceptA: 'Sensitivity Labels',
      conceptB: 'Retention Labels',
      difference:
        'Sensitivity Labels classificam e protegem confidencialidade (criptografia RMS, marca d’água, acesso externo). Retention Labels controlam ciclo de vida e conformidade (manter ou excluir após período / Imutabilidade Records).',
      examTrap:
        'Impedir que arquivo seja aberto fora da empresa → Sensitivity Label. Impedir que documento fiscal seja apagado por 5 anos → Retention Label.',
    },
    {
      examCode: 'SC-401',
      conceptA: 'Exact Data Match (EDM)',
      conceptB: 'Trainable Classifiers',
      difference:
        'EDM compara campos estruturados contra uma base tabular exata (CPFs, clientes reais da empresa) com baixíssimo falso positivo. Trainable Classifiers usam ML para identificar documentos não estruturados por contexto (contratos, código-fonte).',
      examTrap:
        'Detectar apenas clientes cadastrados no banco interno → EDM. Identificar minutas contratuais variadas sem padrão regex fixo → Trainable Classifier.',
    },
  ],
  'SC-100': [
    {
      examCode: 'SC-100',
      conceptA: 'Microsoft Defender CSPM',
      conceptB: 'Azure Policy',
      difference:
        'Defender CSPM avalia postura multi-cloud, Attack Path Analysis e risco contextual contínuo. Azure Policy impõe governança declarativa (Audit, Deny, DeployIfNotExists) na criação/alteração de recursos no Azure.',
      examTrap:
        'Bloquear deploy de VM sem tag ou com disco não criptografado → Azure Policy (Deny). Descobrir cadeia de ataque combinando vulnerabilidade + exposição externa → Defender CSPM.',
    },
    {
      examCode: 'SC-100',
      conceptA: 'Workspace Único (Single Sentinel)',
      conceptB: 'Multi-Workspace Sentinel',
      difference:
        'Workspace único simplifica correlação KQL, custo e gestão global. Multi-workspace só se justifica por soberania/residência de dados estrita (LGPD/GDPR regional) ou isolamento de tenants gerenciados (MSSP/Azure Lighthouse).',
      examTrap:
        'A arquitetura recomendada pela Microsoft prioriza o MENOR número de workspaces Sentinel possível; só fragmente por requisito legal ou fronteira de tenant.',
    },
  ],
  'AZ-900': [
    {
      examCode: 'AZ-900',
      conceptA: 'Azure Policy',
      conceptB: 'Azure RBAC',
      difference:
        'Azure Policy controla o QUE pode existir no recurso (ex.: regiões permitidas, SKUs de VM). Azure RBAC controla QUEM pode executar ações (Owner, Contributor, Reader).',
      examTrap:
        'Mesmo um Owner no RBAC é bloqueado por uma Azure Policy Deny ou por um Resource Lock CanNotDelete/ReadOnly.',
    },
    {
      examCode: 'AZ-900',
      conceptA: 'Azure Pricing Calculator',
      conceptB: 'Azure TCO Calculator',
      difference:
        'Pricing Calculator estima o custo mensal de serviços Azure configurados. TCO Calculator compara o custo atual do datacenter on-premises vs migração para o Azure.',
      examTrap:
        'Justificar economia de migrar servidores locais para a nuvem para diretoria → TCO Calculator. Orçar uma arquitetura nova específica no Azure → Pricing Calculator.',
    },
  ],
  'C|SA': [
    {
      examCode: 'C|SA',
      conceptA: 'STIX',
      conceptB: 'TAXII',
      difference:
        'STIX é o formato/linguagem estruturada JSON para descrever Threat Intelligence (IoCs, TTPs, atores). TAXII é o protocolo de transporte HTTPS usado para trocar pacotes STIX entre servidores e clientes.',
      examTrap:
        'O formato de representação dos dados de ameaça → STIX. O protocolo que transporta/distribui os feeds → TAXII.',
    },
    {
      examCode: 'C|SA',
      conceptA: 'Windows Event ID 4624 / 4625',
      conceptB: 'Windows Event ID 4648',
      difference:
        '4624/4625 registram logon bem-sucedido/falho na conta alvo. 4648 registra tentativa de logon usando credenciais explícitas (ex.: RunAs, script ou movimento lateral especificando outra conta).',
      examTrap:
        'Muitos 4625 seguidos de um 4624 = brute force com sucesso. Processo rodando como usuário A tentando autenticar explicitamente como usuário B = 4648.',
    },
  ],
  'Security+': [
    {
      examCode: 'Security+',
      conceptA: 'Assinatura Digital (Chave Privada do Remetente)',
      conceptB: 'Criptografia Assimétrica para Confidencialidade (Chave Pública do Destinatário)',
      difference:
        'Para assinar (autenticidade, integridade e não repúdio), cifra-se o hash com a CHAVE PRIVADA do remetente. Para enviar mensagem confidencial, cifra-se com a CHAVE PÚBLICA do destinatário.',
      examTrap:
        'Garantir não repúdio e integridade → assinar com chave privada do emissor. Garantir que só o receptor leia → cifrar com chave pública do receptor.',
    },
    {
      examCode: 'Security+',
      conceptA: 'Autenticação (OAuth 2.0 / OIDC) vs Autorização',
      conceptB: 'SAML 2.0',
      difference:
        'SAML 2.0 usa XML para SSO corporativo web. OAuth 2.0 foca em autorização delegada (tokens JWT/Bearer para APIs) e OpenID Connect (OIDC) adiciona a camada de autenticação sobre o OAuth 2.0.',
      examTrap:
        'Conceder acesso a API sem expor senha → OAuth 2.0. SSO moderno em apps móveis/SPA com token JSON → OIDC.',
    },
  ],
  'CySA+': [
    {
      examCode: 'CySA+',
      conceptA: 'CVSS Base Score',
      conceptB: 'CVSS Environmental / Threat Score',
      difference:
        'Base Score mede propriedades intrínsecas estáticas da CVE. Threat/Temporal e Environmental ajustam o risco pela existência de exploit ativo e criticidade/controles do ativo específico.',
      examTrap:
        'Uma CVE crítica sem exposição externa e atrás de controle compensatório pode ter prioridade menor que uma CVE alta com exploit ativo (KEV) em servidor exposto.',
    },
    {
      examCode: 'CySA+',
      conceptA: 'Credentialed Vulnerability Scan',
      conceptB: 'Non-Credentialed Scan',
      difference:
        'Scan autenticado (credentialed) acessa registros locais, pacotes instalados e configs internas com muito menos falsos negativos. Non-credentialed enxerga apenas a superfície de rede externa.',
      examTrap:
        'Para identificar patches faltantes de SO e softwares locais com precisão → Credentialed Scan.',
    },
  ],
};

export interface BlueprintSlotAllocation {
  domain: string;
  weightLabel: string;
  weightPct: number;
  count: number;
  subtopics: string[];
}

export function buildBlueprintExamDistribution(
  examCode: SupportedExamCode,
  totalQuestions: number
): BlueprintSlotAllocation[] {
  const blueprint = EXAM_BLUEPRINTS[examCode];
  const domains = blueprint.domains;
  const safeTotal = Math.max(1, Math.round(totalQuestions || 1));

  if (domains.length === 0) return [];

  const totalWeight = domains.reduce((sum, d) => sum + d.weightPct, 0) || 100;
  const exactQuotas = domains.map((d, index) => {
    const exact = (d.weightPct / totalWeight) * safeTotal;
    const base = safeTotal >= domains.length ? Math.max(1, Math.floor(exact)) : Math.floor(exact);
    return {
      index,
      domain: d,
      exact,
      base,
      remainder: exact - Math.floor(exact),
    };
  });

  // If min-1 floor caused sum > safeTotal (can happen when safeTotal == domains.length + small skew), trim largest base > 1
  let currentSum = exactQuotas.reduce((s, q) => s + q.base, 0);
  while (currentSum > safeTotal) {
    const candidate = [...exactQuotas]
      .filter((q) => q.base > 1)
      .sort((a, b) => a.exact - a.base - (b.exact - b.base))[0];
    if (!candidate) break;
    candidate.base -= 1;
    currentSum -= 1;
  }

  let remaining = safeTotal - currentSum;
  if (remaining > 0) {
    const byRemainder = [...exactQuotas].sort((a, b) => b.remainder - a.remainder);
    for (let i = 0; i < remaining; i++) {
      byRemainder[i % byRemainder.length].base += 1;
    }
  }

  return exactQuotas.map((q) => ({
    domain: q.domain.domain,
    weightLabel: q.domain.weightLabel,
    weightPct: q.domain.weightPct,
    count: q.base,
    subtopics: q.domain.subtopics,
  }));
}

export interface MockExamTrendPoint {
  attemptId: string;
  completedAt: string;
  scorePct: number;
  avgSecondsPerQuestion: number;
  totalQuestions: number;
}

export interface MockExamRecommendedTopic {
  topic: string;
  domain: string;
  reason: string;
  priorityScore: number;
}

export interface MockExamReportSummary {
  scorePct: number;
  correctCount: number;
  totalQuestions: number;
  avgSecondsPerQuestion: number;
  domainBreakdown: MockExamDomainBreakdown[];
  rootCauseCounts: Partial<Record<ErrorRootCause, number>>;
  previousScorePct: number | null;
  trendDeltaPct: number | null;
  trendDirection: 'up' | 'down' | 'flat' | 'first';
  attemptHistory: MockExamTrendPoint[];
  recommendedNextTopics: MockExamRecommendedTopic[];
}

export function computeMockExamReport(params: {
  attempt: MockExamAttempt;
  pastAttempts?: MockExamAttempt[];
  topicMastery?: TopicMasteryRecord[];
  weakPoints?: WeakPointRecord[];
}): MockExamReportSummary {
  const { attempt } = params;
  const examCode = extractExamCode(attempt.examCode) ?? attempt.examCode;
  const blueprint = extractExamCode(attempt.examCode)
    ? EXAM_BLUEPRINTS[extractExamCode(attempt.examCode)!]
    : null;

  const answerByIdx = new Map<number, (typeof attempt.answers)[number]>();
  for (const ans of attempt.answers ?? []) {
    answerByIdx.set(ans.questionIndex, ans);
  }

  const domainMap = new Map<
    string,
    { domain: string; weightPct: number; total: number; correct: number }
  >();
  if (blueprint) {
    for (const d of blueprint.domains) {
      domainMap.set(d.domain, {
        domain: d.domain,
        weightPct: d.weightPct,
        total: 0,
        correct: 0,
      });
    }
  }

  const rootCauseCounts: Partial<Record<ErrorRootCause, number>> = {};
  const topicPriorityMap = new Map<string, MockExamRecommendedTopic>();

  const questions = attempt.questions ?? [];
  let correctCount = 0;
  let totalAnswerSeconds = 0;
  let answeredCount = 0;

  questions.forEach((q, idx) => {
    const ans = answerByIdx.get(idx);
    const isCorrect = Boolean(ans?.isCorrect);
    if (isCorrect) correctCount += 1;
    if (ans && typeof ans.elapsedSeconds === 'number' && Number.isFinite(ans.elapsedSeconds)) {
      totalAnswerSeconds += Math.max(0, ans.elapsedSeconds);
      answeredCount += 1;
    }
    if (ans?.rootCause) {
      rootCauseCounts[ans.rootCause] = (rootCauseCounts[ans.rootCause] ?? 0) + 1;
    }

    const domKey = q.domain || 'Domínio Geral';
    const existingDom = domainMap.get(domKey) ?? {
      domain: domKey,
      weightPct:
        blueprint?.domains.find((d) => d.domain.toLowerCase() === domKey.toLowerCase())
          ?.weightPct ?? 25,
      total: 0,
      correct: 0,
    };
    existingDom.total += 1;
    if (isCorrect) existingDom.correct += 1;
    domainMap.set(domKey, existingDom);

    if (!isCorrect || ans?.withDoubt) {
      const subKey = normalizeTopicKey(q.subtopic || domKey);
      const weightBoost = existingDom.weightPct / 10;
      const errorBoost = !isCorrect ? 6 : 3;
      const prev = topicPriorityMap.get(subKey);
      const reason = !isCorrect
        ? `Erro no simulado (${domKey}${ans?.rootCause ? ` · ${ERROR_ROOT_CAUSE_META[ans.rootCause].shortLabel}` : ''})`
        : `Respondida com dúvida (${domKey})`;
      topicPriorityMap.set(subKey, {
        topic: q.subtopic || domKey,
        domain: domKey,
        reason,
        priorityScore: (prev?.priorityScore ?? 0) + errorBoost + weightBoost,
      });
    }
  });

  // Factor persistent mastery gaps & weak points matching same subject/cert
  for (const tm of params.topicMastery ?? []) {
    const recExam = extractExamCode(tm.certCode);
    const matchesExam =
      (recExam && recExam === examCode) ||
      (attempt.subjectId && tm.subjectId === attempt.subjectId);
    if (!matchesExam || (tm.mastered && tm.consecutiveCorrect >= 2)) continue;
    const subKey = normalizeTopicKey(tm.subtopic);
    if (!subKey) continue;
    const existing = topicPriorityMap.get(subKey);
    const boost = tm.wrongCount * 3 + tm.doubtCount * 2 + Math.max(0, 2 - tm.consecutiveCorrect);
    if (boost <= 0) continue;
    topicPriorityMap.set(subKey, {
      topic: existing?.topic || tm.subtopic,
      domain: existing?.domain || tm.domain,
      reason:
        existing?.reason ||
        `Gap acumulado (${tm.wrongCount} erro(s), ${tm.consecutiveCorrect}/2 seguidos)`,
      priorityScore: (existing?.priorityScore ?? 0) + boost,
    });
  }

  for (const wp of params.weakPoints ?? []) {
    if (wp.severity === 'resolved') continue;
    if (attempt.subjectId && wp.subjectId && wp.subjectId !== attempt.subjectId) continue;
    const subKey = normalizeTopicKey(wp.topic);
    if (!subKey) continue;
    const existing = topicPriorityMap.get(subKey);
    const boost = wp.severity === 'high' ? 4 : 2;
    topicPriorityMap.set(subKey, {
      topic: existing?.topic || wp.topic,
      domain: existing?.domain || attempt.subjectName,
      reason: existing?.reason || wp.evidence.slice(0, 90) || 'Ponto fraco em aberto',
      priorityScore: (existing?.priorityScore ?? 0) + boost,
    });
  }

  // Fallback if user aced 100% and had no gaps: suggest heaviest domain subtopics
  if (topicPriorityMap.size < 3 && blueprint) {
    const sortedDomains = [...blueprint.domains].sort((a, b) => b.weightPct - a.weightPct);
    for (const d of sortedDomains) {
      for (const st of d.subtopics) {
        const k = normalizeTopicKey(st);
        if (!topicPriorityMap.has(k)) {
          topicPriorityMap.set(k, {
            topic: st,
            domain: d.domain,
            reason: `Aprofundamento de domínio de maior peso (${d.weightLabel})`,
            priorityScore: d.weightPct / 20,
          });
        }
        if (topicPriorityMap.size >= 3) break;
      }
      if (topicPriorityMap.size >= 3) break;
    }
  }

  const domainBreakdown: MockExamDomainBreakdown[] = Array.from(domainMap.values())
    .filter((d) => d.total > 0)
    .map((d) => ({
      domain: d.domain,
      weightPct: d.weightPct,
      total: d.total,
      correct: d.correct,
      accuracyPct: Math.round((d.correct / d.total) * 100),
    }));

  const totalQuestions = Math.max(1, questions.length || attempt.totalQuestions || 1);
  const scorePct = Math.round((correctCount / totalQuestions) * 100);
  const avgSecondsPerQuestion =
    answeredCount > 0
      ? Math.round(totalAnswerSeconds / answeredCount)
      : Math.round((attempt.elapsedSeconds || 0) / totalQuestions);

  // Build chronological history for same examCode (including current attempt)
  const sameExamMap = new Map<string, MockExamAttempt>();
  for (const past of params.pastAttempts ?? []) {
    const pCode = extractExamCode(past.examCode) ?? past.examCode;
    if (pCode === examCode) {
      sameExamMap.set(past.id, past);
    }
  }
  sameExamMap.set(attempt.id, {
    ...attempt,
    scorePct,
    avgSecondsPerQuestion,
  });

  const chronological = Array.from(sameExamMap.values()).sort(
    (a, b) => Date.parse(a.completedAt || a.startedAt) - Date.parse(b.completedAt || b.startedAt)
  );
  const attemptHistory: MockExamTrendPoint[] = chronological.map((item) => ({
    attemptId: item.id,
    completedAt: item.completedAt || item.startedAt,
    scorePct: item.scorePct,
    avgSecondsPerQuestion: item.avgSecondsPerQuestion,
    totalQuestions: item.totalQuestions,
  }));

  const currentIdx = chronological.findIndex((item) => item.id === attempt.id);
  const previousAttempt = currentIdx > 0 ? chronological[currentIdx - 1] : null;
  const previousScorePct = previousAttempt ? previousAttempt.scorePct : null;
  const trendDeltaPct = previousScorePct !== null ? scorePct - previousScorePct : null;
  const trendDirection: MockExamReportSummary['trendDirection'] =
    trendDeltaPct === null
      ? 'first'
      : trendDeltaPct > 0
        ? 'up'
        : trendDeltaPct < 0
          ? 'down'
          : 'flat';

  const recommendedNextTopics = Array.from(topicPriorityMap.values())
    .sort((a, b) => b.priorityScore - a.priorityScore)
    .slice(0, 3);

  return {
    scorePct,
    correctCount,
    totalQuestions,
    avgSecondsPerQuestion,
    domainBreakdown,
    rootCauseCounts,
    previousScorePct,
    trendDeltaPct,
    trendDirection,
    attemptHistory,
    recommendedNextTopics,
  };
}


