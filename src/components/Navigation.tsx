import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { Menu, X } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { DASHBOARD_ENABLED } from '../lib/dashboardFlag';
import { useSiteAuth } from '../context/SiteAuthContext';
import { LanguageSwitcher } from './LanguageSwitcher';
import type { SiteLanguage } from '../lib/siteLanguage';

interface NavigationProps {
  onLanguageChange: (lang: SiteLanguage) => void;
  currentLanguage: string;
}

export const Navigation: React.FC<NavigationProps> = ({ 
  onLanguageChange, 
  currentLanguage 
}) => {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const location = useLocation();

  // Scroll effect voor navigatie
  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 50);
    };

    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Taal wijzigen
  const handleLanguageChange = (lang: SiteLanguage) => {
    onLanguageChange(lang);
    setIsOpen(false);
  };

  const { authenticated } = useSiteAuth();

  const navItems = [
    { path: '/cv', label: t('nav.cv') },
    { path: '/portfolio', label: t('nav.portfolio') },
    { path: '/skills', label: t('nav.skills') },
    { path: '/journey', label: t('nav.journey') },
    { path: '/goals', label: t('nav.goals') },
    ...(authenticated ? [{ path: '/julia', label: t('nav.julia') }] : []),
    { path: '/mandelbrot', label: t('nav.mandelbrot') },
    { path: '/interests', label: t('nav.interests') },
    ...(authenticated && DASHBOARD_ENABLED ? [{ path: '/dashboard', label: t('nav.dashboard') }] : []),
  ];

  const isActive = (path: string) =>
    location.pathname === path || (path === '/dashboard' && location.pathname.startsWith('/dashboard/'));

  return (
    <motion.nav
      className={`fixed top-0 left-0 right-0 z-50 transition-all duration-300 ${
        scrolled 
          ? 'bg-dark-bg/95 backdrop-blur-md border-b border-white/10' 
          : 'bg-dark-bg/70 backdrop-blur-md'
      }`}
      initial={{ y: -100 }}
      animate={{ y: 0 }}
      transition={{ duration: 0.5 }}
    >
      <div className="container-custom px-4">
        <div className="flex items-center justify-between h-16">
          {/* Logo */}
          <motion.div
            className="text-2xl font-bold neon-text cursor-pointer"
            whileHover={{ scale: 1.05 }}
          >
            <Link to="/" className="text-inherit no-underline">
              Florian Thiers
            </Link>
          </motion.div>

          {/* Desktop Navigation */}
          <div className="hidden md:flex items-center space-x-8">
            {navItems.map((item) => (
              <motion.div
                key={item.path}
                whileHover={{ scale: 1.05 }}
              >
                <Link
                  to={item.path}
                  className={`text-white/80 hover:text-neon-green transition-colors duration-200 font-medium ${
                    isActive(item.path) ? 'text-neon-green' : ''
                  }`}
                >
                  {item.label}
                </Link>
              </motion.div>
            ))}
          </div>

          {/* Taal Switcher & Mobile Menu Button */}
          <div className="flex items-center space-x-4">
            <LanguageSwitcher
              currentLanguage={currentLanguage}
              onLanguageChange={handleLanguageChange}
            />

            {/* Mobile Menu Button */}
            <button
              className="md:hidden text-white/80 hover:text-neon-green transition-colors duration-200"
              onClick={() => setIsOpen(!isOpen)}
            >
              {isOpen ? <X size={24} /> : <Menu size={24} />}
            </button>
          </div>
        </div>

        {/* Mobile Navigation */}
        <motion.div
          className={`md:hidden overflow-hidden transition-all duration-300 ${
            isOpen ? 'max-h-[32rem] opacity-100' : 'max-h-0 opacity-0'
          }`}
        >
          <div className="py-4 space-y-2">
            {navItems.map((item) => (
              <Link
                key={item.path}
                to={item.path}
                className={`block w-full text-left px-4 py-2 text-white/80 hover:text-neon-green hover:bg-white/5 rounded-lg transition-all duration-200 ${
                  isActive(item.path) ? 'text-neon-green bg-white/10' : ''
                }`}
                onClick={() => setIsOpen(false)}
              >
                {item.label}
              </Link>
            ))}
          </div>
        </motion.div>
      </div>
    </motion.nav>
  );
};

