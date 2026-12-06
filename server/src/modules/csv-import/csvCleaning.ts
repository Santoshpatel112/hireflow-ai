const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeWhitespace(value: string | undefined | null): string {
  if (!value) return '';
  return value.replace(/\s+/g, ' ').trim();
}

export function normalizeEmail(value: string | undefined | null): string {
  return normalizeWhitespace(value).toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return EMAIL_REGEX.test(email);
}

export function normalizePhone(value: string | undefined | null): {
  normalized: string;
  valid: boolean;
} {
  const cleaned = normalizeWhitespace(value);
  if (!cleaned) {
    return { normalized: '', valid: true };
  }
  const digits = cleaned.replace(/[^\d+]/g, '');
  const numericOnly = digits.replace(/\+/g, '');
  if (numericOnly.length < 7 || numericOnly.length > 15) {
    return { normalized: cleaned, valid: false };
  }
  return { normalized: digits, valid: true };
}

export function normalizeSkills(value: string | undefined | null): string[] {
  const cleaned = normalizeWhitespace(value);
  if (!cleaned) return [];
  const parts = cleaned.split(/[,;|/]+/);
  const seen = new Set<string>();
  const skills: string[] = [];
  for (const part of parts) {
    const token = normalizeWhitespace(part);
    const key = token.toLowerCase();
    if (token && !seen.has(key)) {
      seen.add(key);
      skills.push(token);
    }
  }
  return skills;
}

export function parseExperienceYears(value: string | undefined | null): {
  years: number | null;
  valid: boolean;
} {
  const cleaned = normalizeWhitespace(value).toLowerCase();
  if (!cleaned) {
    return { years: 0, valid: true };
  }
  if (cleaned === 'fresher' || cleaned === 'entry') {
    return { years: 0, valid: true };
  }
  const match = cleaned.match(/^(\d+(?:\.\d+)?)\s*(?:\+|yrs?|years?)?$/i);
  if (!match || !match[1]) {
    return { years: null, valid: false };
  }
  const num = Number(match[1]);
  if (!Number.isFinite(num) || num < 0 || num > 60) {
    return { years: null, valid: false };
  }
  return { years: Math.round(num * 10) / 10, valid: true };
}

export function parseNoticePeriodDays(value: string | undefined | null): {
  days: number | null;
  valid: boolean;
} {
  const cleaned = normalizeWhitespace(value).toLowerCase();
  if (!cleaned) {
    return { days: 30, valid: true };
  }
  if (cleaned === 'immediate' || cleaned === 'imm' || cleaned === 'now') {
    return { days: 0, valid: true };
  }
  const numOnly = cleaned.match(/^(\d+)$/);
  if (numOnly && numOnly[1]) {
    const d = Number(numOnly[1]);
    return d >= 0 && d <= 365 ? { days: d, valid: true } : { days: null, valid: false };
  }
  const daysMatch = cleaned.match(/^(\d+)\s*(?:d|day|days)$/i);
  if (daysMatch && daysMatch[1]) {
    const d = Number(daysMatch[1]);
    return d >= 0 && d <= 365 ? { days: d, valid: true } : { days: null, valid: false };
  }
  const weeksMatch = cleaned.match(/^(\d+)\s*(?:w|wk|wks|week|weeks)$/i);
  if (weeksMatch && weeksMatch[1]) {
    const d = Number(weeksMatch[1]) * 7;
    return d >= 0 && d <= 365 ? { days: d, valid: true } : { days: null, valid: false };
  }
  const monthsMatch = cleaned.match(/^(\d+)\s*(?:m|mo|mos|month|months)$/i);
  if (monthsMatch && monthsMatch[1]) {
    const d = Number(monthsMatch[1]) * 30;
    return d >= 0 && d <= 365 ? { days: d, valid: true } : { days: null, valid: false };
  }
  return { days: null, valid: false };
}

export function sanitizeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const trimmedStart = str.replace(/^[\s]+/, '');
  const dangerousPrefixes = ['=', '+', '-', '@', '\t', '\r'];
  const escaped = dangerousPrefixes.some((p) => trimmedStart.startsWith(p)) ? `'${str}` : str;
  return `"${escaped.replace(/"/g, '""')}"`;
}

export function suggestColumnMapping(headers: string[]): Record<string, string> {
  const mapping: Record<string, string> = {};
  const aliases: Record<string, string[]> = {
    fullName: ['fullname', 'full name', 'name', 'candidate name', 'candidate'],
    email: ['email', 'email address', 'e mail', 'e-mail', 'mail'],
    phone: ['phone', 'mobile', 'phone number', 'contact', 'telephone'],
    skills: ['skills', 'tech stack', 'technologies', 'skillset'],
    experienceYears: ['experience', 'experienceyears', 'exp', 'years of experience', 'total exp'],
    currentCompany: ['company', 'current company', 'currentcompany', 'employer', 'organization'],
    noticePeriodDays: ['notice', 'notice period', 'noticeperiod', 'notice_period', 'availability'],
    expectedSalary: ['expected salary', 'expectedsalary', 'ctc', 'expected ctc'],
  };

  for (const header of headers) {
    const normalized = normalizeWhitespace(header).toLowerCase().replace(/[_-]+/g, ' ');
    for (const [targetField, list] of Object.entries(aliases)) {
      if (!Object.values(mapping).includes(targetField) && list.includes(normalized)) {
        mapping[header] = targetField;
        break;
      }
    }
  }
  return mapping;
}
