export interface NomenclatureReplacement {
  deprecatedTerm: string;
  officialTerm: string;
}

interface NomenclatureRule {
  pattern: RegExp;
  deprecatedLabel: string;
  replacement: string;
}

const MICROSOFT_NOMENCLATURE_RULES: NomenclatureRule[] = [
  {
    pattern: /\bAzure\s+Active\s+Directory\b/gi,
    deprecatedLabel: 'Azure Active Directory',
    replacement: 'Microsoft Entra ID',
  },
  {
    pattern: /\bAzure\s+AD\s+Connect\b/gi,
    deprecatedLabel: 'Azure AD Connect',
    replacement: 'Microsoft Entra Connect',
  },
  {
    pattern: /\bAzure\s+AD\s+Protection\b/gi,
    deprecatedLabel: 'Azure AD Protection',
    replacement: 'Microsoft Entra ID Protection',
  },
  {
    pattern: /\bAzure\s+AD\b/gi,
    deprecatedLabel: 'Azure AD',
    replacement: 'Microsoft Entra ID',
  },
  {
    pattern: /\bAAD\b/g,
    deprecatedLabel: 'AAD',
    replacement: 'Microsoft Entra ID',
  },
  {
    pattern: /\bMicrosoft\s+365\s+Defender\b/gi,
    deprecatedLabel: 'Microsoft 365 Defender',
    replacement: 'Microsoft Defender XDR',
  },
  {
    pattern: /\bM365\s+Defender\b/gi,
    deprecatedLabel: 'M365 Defender',
    replacement: 'Microsoft Defender XDR',
  },
  {
    pattern: /\bAzure\s+Sentinel\b/gi,
    deprecatedLabel: 'Azure Sentinel',
    replacement: 'Microsoft Sentinel',
  },
  {
    pattern: /\bAzure\s+Security\s+Center\b/gi,
    deprecatedLabel: 'Azure Security Center',
    replacement: 'Microsoft Defender for Cloud',
  },
  {
    pattern: /\bMicrosoft\s+Cloud\s+App\s+Security\b/gi,
    deprecatedLabel: 'Microsoft Cloud App Security',
    replacement: 'Microsoft Defender for Cloud Apps',
  },
  {
    pattern: /\bMCAS\b/g,
    deprecatedLabel: 'MCAS',
    replacement: 'Microsoft Defender for Cloud Apps',
  },
  {
    pattern: /\bMicrosoft\s+Monitoring\s+Agent\b/gi,
    deprecatedLabel: 'Microsoft Monitoring Agent',
    replacement: 'Azure Monitor Agent (AMA)',
  },
  {
    pattern: /\b(?:agente\s+MMA|MMA\s+agent|Log\s+Analytics\s+agent\s*\(MMA\))\b/gi,
    deprecatedLabel: 'MMA',
    replacement: 'Azure Monitor Agent (AMA)',
  },
  {
    pattern: /\bprotection\.office\.com\b/gi,
    deprecatedLabel: 'protection.office.com',
    replacement: 'security.microsoft.com (Portal Unificado Microsoft Defender)',
  },
  {
    pattern: /\bcompliance\.microsoft\.com\b/gi,
    deprecatedLabel: 'compliance.microsoft.com',
    replacement: 'purview.microsoft.com (Portal do Microsoft Purview)',
  },
  {
    pattern: /\bsecuritycenter\.windows\.com\b/gi,
    deprecatedLabel: 'securitycenter.windows.com',
    replacement: 'security.microsoft.com (Portal Unificado Microsoft Defender)',
  },
  {
    pattern: /\baad\.portal\.azure\.com\b/gi,
    deprecatedLabel: 'aad.portal.azure.com',
    replacement: 'entra.microsoft.com (Centro de administração Microsoft Entra)',
  },
  {
    pattern: /\bendpoint\.microsoft\.com\b/gi,
    deprecatedLabel: 'endpoint.microsoft.com',
    replacement: 'intune.microsoft.com (Centro de administração Microsoft Intune)',
  },
];

export const CANONICAL_MICROSOFT_PORTALS = [
  'security.microsoft.com',
  'entra.microsoft.com',
  'purview.microsoft.com',
  'portal.azure.com',
  'intune.microsoft.com',
  'learn.microsoft.com',
  'securitycopilot.microsoft.com',
  'defender.microsoft.com',
  'admin.microsoft.com',
] as const;

const CANONICAL_PORTAL_SET = new Set<string>(CANONICAL_MICROSOFT_PORTALS);

// Avoid altering URLs inside text while normalizing prose
const URL_TOKEN_REGEX = /(https?:\/\/[^\s)>"']+)/gi;

export function findDeprecatedMicrosoftTerms(text: string): string[] {
  if (!text) return [];
  const stripped = text.replace(URL_TOKEN_REGEX, ' ');
  const found = new Set<string>();
  for (const rule of MICROSOFT_NOMENCLATURE_RULES) {
    rule.pattern.lastIndex = 0;
    if (rule.pattern.test(stripped)) {
      found.add(rule.deprecatedLabel);
    }
  }
  return Array.from(found);
}

export function normalizeMicrosoftNomenclature(text: string): {
  text: string;
  replacements: NomenclatureReplacement[];
} {
  if (!text) return { text: '', replacements: [] };

  const replacements: NomenclatureReplacement[] = [];
  const seenLabels = new Set<string>();

  const parts = text.split(URL_TOKEN_REGEX);
  const normalizedParts = parts.map((segment, idx) => {
    // Odd indices are captured URLs; preserve them intact
    if (idx % 2 === 1) return segment;
    let out = segment;
    for (const rule of MICROSOFT_NOMENCLATURE_RULES) {
      rule.pattern.lastIndex = 0;
      if (rule.pattern.test(out)) {
        rule.pattern.lastIndex = 0;
        out = out.replace(rule.pattern, rule.replacement);
        if (!seenLabels.has(rule.deprecatedLabel)) {
          seenLabels.add(rule.deprecatedLabel);
          replacements.push({
            deprecatedTerm: rule.deprecatedLabel,
            officialTerm: rule.replacement,
          });
        }
      }
    }
    // Collapse accidental double "Microsoft Microsoft Entra ID"
    out = out.replace(/\bMicrosoft\s+Microsoft\s+/g, 'Microsoft ');
    return out;
  });

  return {
    text: normalizedParts.join(''),
    replacements,
  };
}

export function findSuspectMicrosoftArtifacts(text: string): string[] {
  if (!text) return [];
  const suspects = new Set<string>();

  // 1. Check Microsoft domain hosts mentioned outside official portal/docs whitelist
  const domainRegex = /\b([a-z0-9-]+\.microsoft\.com|[a-z0-9-]+\.azure\.com)\b/gi;
  for (const match of text.matchAll(domainRegex)) {
    const host = (match[1] ?? '').toLowerCase();
    if (!host) continue;
    if (
      !CANONICAL_PORTAL_SET.has(host) &&
      host !== 'microsoft.com' &&
      host !== 'azure.microsoft.com' &&
      host !== 'portal.azure.com' &&
      host !== 'myapplications.microsoft.com' &&
      host !== 'mysignins.microsoft.com'
    ) {
      suspects.add(`Portal não confirmado: ${host}`);
    }
  }

  // 2. Check obviously fabricated/non-existent Microsoft licensing SKUs
  const suspectSkuRegex =
    /\b(?:Microsoft\s+365\s+E[1246789]|Entra\s+ID\s+P[345]|Defender\s+(?:Enterprise|Ultimate|Pro)\s+Plan)\b/gi;
  for (const match of text.matchAll(suspectSkuRegex)) {
    if (match[0]) {
      suspects.add(`SKU não reconhecido: ${match[0]}`);
    }
  }

  return Array.from(suspects);
}

export interface GroundingValidationResult {
  normalizedText: string;
  replacements: NomenclatureReplacement[];
  suspectTerms: string[];
  groundingStatus: 'verified' | 'unverified';
  unverifiedWarning?: string;
}

export function validateMicrosoftGroundingAndTerminology(
  text: string,
  options: { officialSourcesCount: number }
): GroundingValidationResult {
  const { text: normalizedText, replacements } = normalizeMicrosoftNomenclature(text);
  const suspectTerms = findSuspectMicrosoftArtifacts(normalizedText);
  const hasSources = options.officialSourcesCount > 0;
  const groundingStatus: 'verified' | 'unverified' =
    hasSources && suspectTerms.length === 0 ? 'verified' : 'unverified';

  let unverifiedWarning: string | undefined;
  if (!hasSources) {
    unverifiedWarning =
      'Conteúdo não verificado: nenhuma documentação oficial foi vinculada a esta resposta. Confirme serviços, SKUs e portais no Microsoft Learn antes da prova.';
  } else if (suspectTerms.length > 0) {
    unverifiedWarning = `Conteúdo marcado como não verificado por citar termo/portal fora da lista canônica (${suspectTerms.join(', ')}).`;
  }

  return {
    normalizedText,
    replacements,
    suspectTerms,
    groundingStatus,
    unverifiedWarning,
  };
}

