export const SUPPORTED_SITE_LANGUAGES = ['en', 'nl', 'es'] as const;
export type SiteLanguage = (typeof SUPPORTED_SITE_LANGUAGES)[number];

export function resolveSiteLanguage(locale: string): SiteLanguage {
  const short = locale.split('-')[0];
  if (short === 'nl' || short === 'es') return short;
  return 'en';
}

export const SITE_LANGUAGE_LABELS: Record<SiteLanguage, string> = {
  en: 'English',
  nl: 'Nederlands',
  es: 'Español',
};