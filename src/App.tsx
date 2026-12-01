import { useState, useEffect, lazy, Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import './i18n';
import { Navigation } from './components/Navigation';
import { resolveSiteLanguage, type SiteLanguage } from './components/LanguageSwitcher';
import { OrbitLayout } from './components/orbit/OrbitLayout';
import { HomePage } from './pages/HomePage';
import { LinksPage } from './pages/LinksPage';
import { PortfolioPage } from './pages/PortfolioPage';
import { SkillsPage } from './pages/SkillsPage';
import { JourneyPage } from './pages/JourneyPage';
import { GoalsPage } from './pages/GoalsPage';
import { InterestsPage } from './pages/InterestsPage';
import { MindComputerPage } from './pages/MindComputerPage';
import { CarlJungPage } from './pages/philosophers/CarlJungPage';
import { WilliamJamesPage } from './pages/philosophers/WilliamJamesPage';
import { SigmundFreudPage } from './pages/philosophers/SigmundFreudPage';
import { AlanTuringPage } from './pages/philosophers/AlanTuringPage';
import { ItzhakBentovPage } from './pages/philosophers/ItzhakBentovPage';
import { SubstancesPage } from './pages/topics/SubstancesPage';
import { MeditationPage } from './pages/topics/MeditationPage';
import { QuantumPage } from './pages/topics/QuantumPage';
import { AIConsciousnessPage } from './pages/topics/AIConsciousnessPage';
import { NeuralNetworksPage } from './pages/topics/NeuralNetworksPage';
import { ConsciousnessExpansionPage } from './pages/topics/ConsciousnessExpansionPage';
import { MusicPage } from './pages/MusicPage';
import { SportsPage } from './pages/SportsPage';
import { DapoFlowStarPage } from './pages/sports/DapoFlowStarPage';
import { DancingPage } from './pages/sports/DancingPage';
import { CultivationPage } from './pages/CultivationPage';
import { CookingPage } from './pages/CookingPage';
import { GardenDesignPage } from './pages/GardenDesignPage';
import { BeleggenPage } from './pages/BeleggenPage';
import { MandelbrotPage } from './pages/MandelbrotPage';
import { JuliaPage } from './pages/JuliaPage';
import { JuliaUsagePage } from './pages/JuliaUsagePage';
import { OpsUsagePage } from './pages/OpsUsagePage';
import { StockPage } from './pages/StockPage';
import { LifeRhythmPage } from './pages/LifeRhythmPage';
import { CvPage } from './pages/CvPage';
import { Footer } from './components/Footer';
import { ScrollToTop } from './components/ScrollToTop';
import { ScrollToTopButton } from './components/ScrollToTopButton';
import { PrivateRoute } from './components/PrivateRoute';
import { SiteAuthProvider } from './context/SiteAuthContext';
import { LoginPage } from './pages/LoginPage';
import { DASHBOARD_ENABLED } from './lib/dashboardFlag';

const DashboardRoutes = lazy(() => import('./pages/DashboardRoutes'));
const VideoPage = import.meta.env.DEV ? lazy(() => import('./pages/VideoPage')) : null;

function AppShell() {
  const { i18n } = useTranslation();
  const location = useLocation();
  const [currentLanguage, setCurrentLanguage] = useState<SiteLanguage>(() =>
    resolveSiteLanguage(i18n.language),
  );

  const handleLanguageChange = (lang: SiteLanguage) => {
    void i18n.changeLanguage(lang);
    setCurrentLanguage(lang);
  };

  useEffect(() => {
    setCurrentLanguage(resolveSiteLanguage(i18n.language));
  }, [i18n.language]);

  const videoStudio = import.meta.env.DEV && location.pathname === '/video';

  return (
    <div className="App relative">
      {!videoStudio && (
        <Navigation
          onLanguageChange={handleLanguageChange}
          currentLanguage={currentLanguage}
        />
      )}

      <main className={videoStudio ? 'relative z-10 h-svh overflow-hidden' : 'relative z-10'}>
        <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/links" element={<LinksPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route
              path="/julia"
              element={
                <PrivateRoute>
                  <JuliaPage />
                </PrivateRoute>
              }
            />
            {DASHBOARD_ENABLED && (
              <Route
                path="/dashboard/*"
                element={
                  <PrivateRoute>
                    <Suspense fallback={null}>
                      <DashboardRoutes />
                    </Suspense>
                  </PrivateRoute>
                }
              />
            )}

            <Route element={<OrbitLayout />}>
              <Route path="/cv" element={<CvPage />} />
              <Route path="/portfolio" element={<PortfolioPage />} />
              <Route path="/skills" element={<SkillsPage />} />
              <Route path="/journey" element={<JourneyPage />} />
              <Route path="/goals" element={<GoalsPage />} />
              <Route path="/mandelbrot" element={<MandelbrotPage />} />
              <Route
                path="/ops/usage"
                element={
                  <PrivateRoute>
                    <OpsUsagePage />
                  </PrivateRoute>
                }
              />
              <Route
                path="/julia/usage"
                element={
                  <PrivateRoute>
                    <JuliaUsagePage />
                  </PrivateRoute>
                }
              />
              <Route
                path="/life-rhythm"
                element={
                  <PrivateRoute>
                    <LifeRhythmPage />
                  </PrivateRoute>
                }
              />
              <Route path="/interests" element={<InterestsPage />} />
              <Route path="/mind-computer" element={<MindComputerPage />} />
              <Route path="/philosopher/carl-jung" element={<CarlJungPage />} />
              <Route path="/philosopher/william-james" element={<WilliamJamesPage />} />
              <Route path="/philosopher/sigmund-freud" element={<SigmundFreudPage />} />
              <Route path="/philosopher/alan-turing" element={<AlanTuringPage />} />
              <Route path="/philosopher/itzhak-bentov" element={<ItzhakBentovPage />} />
              <Route
                path="/topics/substances"
                element={
                  <PrivateRoute>
                    <SubstancesPage />
                  </PrivateRoute>
                }
              />
              <Route path="/topics/meditation" element={<MeditationPage />} />
              <Route path="/topics/quantum" element={<QuantumPage />} />
              <Route path="/topics/ai-consciousness" element={<AIConsciousnessPage />} />
              <Route path="/topics/neural-networks" element={<NeuralNetworksPage />} />
              <Route path="/topics/consciousness-expansion" element={<ConsciousnessExpansionPage />} />
              <Route path="/music" element={<MusicPage />} />
              <Route path="/sports" element={<SportsPage />} />
              <Route path="/sports/dapo-flow-star" element={<DapoFlowStarPage />} />
              <Route path="/sports/dancing" element={<DancingPage />} />
              <Route
                path="/cultivation"
                element={
                  <PrivateRoute>
                    <CultivationPage />
                  </PrivateRoute>
                }
              />
              <Route
                path="/cooking"
                element={
                  <PrivateRoute>
                    <CookingPage />
                  </PrivateRoute>
                }
              />
              <Route
                path="/stock"
                element={
                  <PrivateRoute>
                    <StockPage />
                  </PrivateRoute>
                }
              />
              <Route
                path="/garden-designer"
                element={
                  <PrivateRoute>
                    <GardenDesignPage />
                  </PrivateRoute>
                }
              />
              <Route
                path="/beleggen"
                element={
                  <PrivateRoute>
                    <BeleggenPage />
                  </PrivateRoute>
                }
              />
            </Route>
            {VideoPage && (
              <Route
                path="/video"
                element={
                  <Suspense fallback={null}>
                    <VideoPage />
                  </Suspense>
                }
              />
            )}
          </Routes>
        </main>

        {!videoStudio && <Footer />}
        {!videoStudio && <ScrollToTopButton />}
      </div>
  );
}

function App() {
  return (
    <SiteAuthProvider>
      <Router>
        <ScrollToTop />
        <AppShell />
      </Router>
    </SiteAuthProvider>
  );
}

export default App;
