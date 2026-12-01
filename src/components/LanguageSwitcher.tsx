import React from 'react';
import { motion } from 'framer-motion';
import { Globe } from 'lucide-react';

const SUPPORTED_SITE_LANGUAGES = ['en', 'nl', 'es'] as const;
export type SiteLanguage = (typeof SUPPORTED_SITE_LANGUAGES)[number];

export function resolveSiteLanguage(locale: string): SiteLanguage {
  const short = locale.split('-')[0];
  if (short === 'nl' || short === 'es') return short;
  return 'en';
}

const LANGUAGE_LABELS: Record<SiteLanguage, string> = {
  en: 'English',
  nl: 'Nederlands',
  es: 'Español',
};

export interface LanguageSwitcherProps {
  currentLanguage: string;
  onLanguageChange: (lang: SiteLanguage) => void;
  /** Show ISO code next to globe on `sm`+ breakpoints (default true). */
  showCodeOnWide?: boolean;
  className?: string;
}

export const LanguageSwitcher: React.FC<LanguageSwitcherProps> = ({
  currentLanguage,
  onLanguageChange,
  showCodeOnWide = true,
  className = '',
}) => {
  const active = resolveSiteLanguage(currentLanguage);

  return (
    <motion.div className={`relative group ${className}`} whileHover={{ scale: 1.05 }}>
      <button
        type="button"
        className="flex items-center space-x-2 text-white/80 hover:text-neon-green transition-colors duration-200"
        aria-haspopup="listbox"
        aria-label={LANGUAGE_LABELS[active]}
      >
        <Globe size={20} />
        {showCodeOnWide ? (
          <span className="hidden sm:block font-medium">{active.toUpperCase()}</span>
        ) : null}
      </button>

      <div
        role="listbox"
        className="absolute top-full right-0 mt-2 min-w-[9.5rem] bg-dark-secondary border border-white/10 rounded-lg shadow-xl opacity-0 invisible group-hover:opacity-100 group-hover:visible group-focus-within:opacity-100 group-focus-within:visible transition-all duration-200 z-50"
      >
        {SUPPORTED_SITE_LANGUAGES.map((lang) => (
          <button
            key={lang}
            type="button"
            role="option"
            aria-selected={active === lang}
            className={`block w-full px-4 py-2 text-left hover:bg-white/5 transition-colors duration-200 first:rounded-t-lg last:rounded-b-lg ${
              active === lang ? 'text-neon-green' : 'text-white/80'
            }`}
            onClick={() => onLanguageChange(lang)}
          >
            {LANGUAGE_LABELS[lang]}
          </button>
        ))}
      </div>
    </motion.div>
  );
};