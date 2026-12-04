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
];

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
