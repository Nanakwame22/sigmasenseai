import { Suspense, useState, useEffect } from 'react';
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import AskSigmaModal from '../feature/AskSigmaModal';
import NotificationDropdown from '../feature/NotificationDropdown';
import PageLoader from '../common/PageLoader';
import SessionTimeoutModal from '../common/SessionTimeoutModal';
import { useSessionTimeout } from '../../hooks/useSessionTimeout';
import AccessGate from '../security/AccessGate';
import { sessionTimeoutMinutes } from '../../services/accountSecurity';
import { PlanProvider } from '../../contexts/PlanContext';
import PlanBanner from '../feature/PlanBanner';
import { AGENT_INBOX_CHANGED, countInbox } from '../../services/agents';
import { useWorkspaceTheme, type ThemeChoice } from '../../services/theme';

interface Alert {
  id: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  message: string;
  is_read: boolean;
  created_at: string;
}

/**
 * Pages that work but have not yet been checked end to end against real
 * data. They get a "Beta" tag in the sidebar and a short note at the top of
 * the page. Remove a path here once the page has been reviewed.
 */
const BETA_PATHS = new Set([
  '/dashboard/kpi-aggregation',
  '/dashboard/ai-health',
  '/dashboard/clustering',
  '/dashboard/classification',
  '/dashboard/hypothesis-testing',
  '/dashboard/kaizen',
  '/dashboard/knowledge-library',
  '/dashboard/sop-builder',
  '/dashboard/data-quality',
  '/dashboard/data-cleaning',
  '/dashboard/data-mapping',
  '/dashboard/automation-rules',
]);

const BetaTag = () => (
  <span className="ml-auto shrink-0 rounded-full border border-amber-300 bg-amber-50 px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-amber-800">
    Beta
  </span>
);

const menuItems = [
  {
    label: 'HEALTHCARE — CPI',
    icon: 'ri-heart-pulse-line',
    submenu: [
      { label: 'CPI Command Center', path: '/dashboard/cpi', icon: 'ri-heart-pulse-line' },
      { label: 'Clinical Intelligence', path: '/dashboard/cpi?tab=intelligence', icon: 'ri-brain-line' },
      { label: 'Healthcare Workflows', path: '/dashboard/cpi?tab=workflows', icon: 'ri-git-branch-line' },
      { label: 'Health Integrations', path: '/dashboard/cpi?tab=integrations', icon: 'ri-links-line' },
    ],
  },
  {
    label: 'PERFORMANCE OVERVIEW',
    icon: 'ri-dashboard-line',
    submenu: [
      { label: 'Dashboard', path: '/dashboard', icon: 'ri-dashboard-line' },
      { label: 'Metrics', path: '/dashboard/metrics', icon: 'ri-line-chart-line' },
      { label: 'KPI Scorecards', path: '/dashboard/kpi-scorecards', icon: 'ri-bar-chart-box-line' },
      { label: 'KPI Manager', path: '/dashboard/kpi-aggregation', icon: 'ri-database-2-line' },
      { label: 'Benchmarking', path: '/dashboard/benchmarking', icon: 'ri-scales-line' },
    ],
  },
  {
    label: 'ANALYTICS & INSIGHTS',
    icon: 'ri-lightbulb-line',
    submenu: [
      { label: 'AI Agents', path: '/dashboard/agents', icon: 'ri-robot-2-line' },
      { label: 'AIM — Intelligence Engine', path: '/dashboard/aim', icon: 'ri-robot-line' },
      { label: 'AI Insights', path: '/dashboard/ai-insights', icon: 'ri-pulse-line' },
      { label: 'AI Health', path: '/dashboard/ai-health', icon: 'ri-shield-check-line' },
      { label: 'Advanced Forecasting', path: '/dashboard/advanced-forecasting', icon: 'ri-line-chart-line' },
      { label: 'Anomaly Detection', path: '/dashboard/anomaly-detection', icon: 'ri-alert-line' },
      { label: 'Root Cause Analysis', path: '/dashboard/root-cause', icon: 'ri-search-line' },
      { label: 'What-If Analysis', path: '/dashboard/what-if', icon: 'ri-question-line' },
      { label: 'Simulations', path: '/dashboard/simulations', icon: 'ri-play-circle-line' },
      { label: 'Clustering', path: '/dashboard/clustering', icon: 'ri-bubble-chart-line' },
      { label: 'Classification', path: '/dashboard/classification', icon: 'ri-node-tree' },
      { label: 'Hypothesis Testing', path: '/dashboard/hypothesis-testing', icon: 'ri-flask-line' },
    ],
  },
  {
    label: 'IMPROVEMENT PROJECTS',
    icon: 'ri-tools-line',
    submenu: [
      { label: 'DMAIC Projects', path: '/dashboard/dmaic', icon: 'ri-flow-chart' },
      { label: 'Kaizen', path: '/dashboard/kaizen', icon: 'ri-lightbulb-flash-line' },
      { label: 'Action Tracker', path: '/dashboard/action-tracker', icon: 'ri-task-line' },
      { label: 'Project Templates', path: '/dashboard/project-templates', icon: 'ri-file-copy-line' },
      { label: 'Knowledge Library', path: '/dashboard/knowledge-library', icon: 'ri-book-line' },
      { label: 'SOP Builder', path: '/dashboard/sop-builder', icon: 'ri-file-text-line' },
    ],
  },
  {
    label: 'DATA & AUTOMATIONS',
    icon: 'ri-database-line',
    submenu: [
      { label: 'Data Integration', path: '/dashboard/data-integration', icon: 'ri-links-line' },
      { label: 'ETL Pipelines', path: '/dashboard/etl-pipelines', icon: 'ri-git-branch-line' },
      { label: 'Data Quality', path: '/dashboard/data-quality', icon: 'ri-shield-check-line' },
      { label: 'Data Cleaning', path: '/dashboard/data-cleaning', icon: 'ri-eraser-line' },
      { label: 'Data Mapping', path: '/dashboard/data-mapping', icon: 'ri-map-pin-line' },
      { label: 'Automation Rules', path: '/dashboard/automation-rules', icon: 'ri-settings-3-line' },
      { label: 'API & Webhooks', path: '/dashboard/api-webhooks', icon: 'ri-code-s-slash-line' },
    ],
  },
  {
    label: 'ORGANIZATION',
    icon: 'ri-building-line',
    submenu: [
      { label: 'Organization Settings', path: '/dashboard/organization', icon: 'ri-building-line' },
      { label: 'Team Management', path: '/dashboard/team', icon: 'ri-team-line' },
      { label: 'Billing', path: '/dashboard/billing', icon: 'ri-bank-card-line' },
      { label: 'Alerts', path: '/dashboard/alerts', icon: 'ri-notification-line' },
      { label: 'Audit Log', path: '/dashboard/audit-log', icon: 'ri-file-list-line' },
    ],
  },
];

const queryVariantPaths = new Set(
  menuItems
    .flatMap((section) => section.submenu || [])
    .filter((item) => item.path.includes('?'))
    .map((item) => item.path.split('?')[0])
);

const matchesMenuPath = (itemPath: string, pathname: string, search: string) => {
  const [itemPathname, itemSearch = ''] = itemPath.split('?');
  if (pathname !== itemPathname) return false;
  if (itemSearch) return search === `?${itemSearch}`;
  return !queryVariantPaths.has(itemPathname) || !search;
};

/** Agent inbox items waiting for a decision; refreshes on inbox changes, on navigation and every two minutes. */
function useAgentInboxCount(orgId: string | null, pathname: string) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!orgId) { setCount(0); return; }
    let live = true;
    const refresh = () => { countInbox(orgId).then((n) => { if (live) setCount(n); }); };
    refresh();
    const timer = window.setInterval(refresh, 120_000);
    window.addEventListener(AGENT_INBOX_CHANGED, refresh);
    return () => { live = false; window.clearInterval(timer); window.removeEventListener(AGENT_INBOX_CHANGED, refresh); };
  }, [orgId, pathname]);
  return count;
}

export default function DashboardLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, organization, signOut } = useAuth();
  const waiting = useAgentInboxCount(organization?.id ?? null, location.pathname);
  const theme = useWorkspaceTheme();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  // Below the lg breakpoint the sidebar is an off-canvas drawer.
  const [isCompact, setIsCompact] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 1023px)').matches);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1023px)');
    const onChange = () => { setIsCompact(mq.matches); if (!mq.matches) setMobileNavOpen(false); };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  useEffect(() => { setMobileNavOpen(false); }, [location.pathname, location.search]);
  useEffect(() => {
    if (!mobileNavOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMobileNavOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [mobileNavOpen]);
  // On small screens the drawer always shows full labels.
  const expanded = isCompact || sidebarOpen;
  const [openSubmenu, setOpenSubmenu] = useState<Record<string, boolean>>({
    'HEALTHCARE — CPI': true,
    'PERFORMANCE OVERVIEW': false,
    'ANALYTICS & INSIGHTS': false,
    'IMPROVEMENT PROJECTS': false,
    'DATA & AUTOMATIONS': false,
    'ORGANIZATION': false,
  });
  const [showAskSigma, setShowAskSigma] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);

  // HIPAA: sign out after the workspace's idle timeout (Organization →
  // Security), with a warning two minutes before.
  const timeoutMinutes = sessionTimeoutMinutes(organization?.settings);
  const { showWarning, remainingTime, stayLoggedIn } = useSessionTimeout({
    timeoutDuration: timeoutMinutes * 60 * 1000,
    warningDuration: Math.min(2, timeoutMinutes / 2) * 60 * 1000,
    onTimeout: () => navigate('/auth/login'),
  });

  const handleLogout = async () => {
    await signOut();
    navigate('/auth/login');
  };

  const toggleSubmenu = (label: string) => {
    setOpenSubmenu(prev => ({ ...prev, [label]: !prev[label] }));
  };

  const currentItem = menuItems
    .flatMap((s) => s.submenu || [])
    .find((item) => matchesMenuPath(item.path, location.pathname, location.search));
  const isAIM = location.pathname === '/dashboard/aim' || location.pathname.startsWith('/aim');

  return (
    <PlanProvider>
    <div className="flex h-screen bg-page">
      {/* ── Dark Premium Sidebar ── */}
      {isCompact && mobileNavOpen && (
        <div
          aria-hidden="true"
          onClick={() => setMobileNavOpen(false)}
          className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[1px] lg:hidden"
        />
      )}
      <aside
        id="workspace-sidebar"
        aria-label="Workspace navigation"
        className={`bg-white border-r border-slate-200 flex flex-col overflow-hidden ${
          isCompact
            ? `fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] shadow-xl transition-transform duration-300 ${mobileNavOpen ? 'translate-x-0' : '-translate-x-full'}`
            : `relative transition-[width] duration-300 ${sidebarOpen ? 'w-64' : 'w-[72px]'}`
        }`}
      >
        {/* Logo Header */}
        <div className={`flex items-center h-14 border-b border-slate-200 shrink-0 ${expanded ? 'px-4 justify-between' : 'px-0 justify-center'}`}>
          {expanded && (
            <Link to="/" className="flex items-center gap-3 min-w-0">
              <img src="/favicon.svg" alt="" className="w-8 h-8 shrink-0" />
              <span className="text-[17px] font-semibold text-brand-900 tracking-tight leading-none truncate">sigmaSense<span className="text-cyan-700">AI</span></span>
            </Link>
          )}
          {!expanded && (
            <Link to="/" className="w-8 h-8 block" aria-label="SigmaSense home">
              <img src="/favicon.svg" alt="" className="w-8 h-8" />
            </Link>
          )}
          {expanded && (
            <button
              onClick={() => (isCompact ? setMobileNavOpen(false) : setSidebarOpen(false))}
              aria-label={isCompact ? 'Close menu' : 'Collapse sidebar'}
              className="text-slate-500 hover:text-slate-900 transition-colors w-9 h-9 grid place-items-center rounded-lg hover:bg-slate-100 cursor-pointer shrink-0"
            >
              <i aria-hidden="true" className={`${isCompact ? 'ri-close-line' : 'ri-menu-fold-line'} text-lg`}></i>
            </button>
          )}
        </div>

        {/* Collapsed toggle */}
        {!expanded && (
          <button
            onClick={() => setSidebarOpen(true)}
            aria-label="Expand sidebar"
            className="mx-auto mt-3 text-slate-500 hover:text-slate-900 transition-colors w-10 h-10 grid place-items-center rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <i aria-hidden="true" className="ri-menu-unfold-line text-lg"></i>
          </button>
        )}

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-0.5 scrollbar-hide">
          {menuItems.map((section) => (
            <div key={section.label} className="mb-1">
              {/* Section Header */}
              <button
                onClick={() => toggleSubmenu(section.label)}
                aria-expanded={!!openSubmenu[section.label]}
                aria-label={expanded ? undefined : section.label}
                title={expanded ? undefined : section.label}
                className={`w-full flex items-center px-2.5 pt-3 pb-1.5 rounded-lg transition-colors cursor-pointer group ${
                  expanded ? 'justify-between' : 'justify-center py-2.5'
                } hover:bg-slate-50`}
              >
                {expanded ? (
                  <>
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[12.5px] font-semibold text-slate-500 truncate">{section.label.charAt(0) + section.label.slice(1).toLowerCase()}</span>
                    </div>
                    <i aria-hidden="true" className={`ri-arrow-${openSubmenu[section.label] ? 'down' : 'right'}-s-line text-sm text-slate-400 shrink-0`}></i>
                  </>
                ) : (
                  <i aria-hidden="true" className={`${section.icon} text-slate-500 text-lg`}></i>
                )}
              </button>

              {/* Submenu Items */}
              {openSubmenu[section.label] && (
                <div className={`${expanded ? 'mt-0.5 space-y-0.5' : 'hidden'}`}>
                  {section.submenu?.map((item) => {
                    const isActive = matchesMenuPath(item.path, location.pathname, location.search);
                    return (
                      <Link
                        key={item.label}
                        to={item.path}
                        onClick={() => setMobileNavOpen(false)}
                        aria-current={isActive ? 'page' : undefined}
                        className={`relative flex items-center gap-3 pl-3 pr-2.5 min-h-[38px] rounded-lg text-[14px] transition-colors cursor-pointer group focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600 ${
                          isActive
                            ? 'bg-cyan-50 text-cyan-900 font-medium'
                            : 'text-slate-700 hover:text-slate-900 hover:bg-slate-100'
                        }`}
                      >
                        {isActive && (
                          <span aria-hidden="true" className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-cyan-600"></span>
                        )}
                        <i aria-hidden="true" className={`${item.icon} text-[16px] w-4 text-center shrink-0 ${isActive ? 'text-cyan-700' : 'text-slate-400 group-hover:text-slate-600'}`}></i>
                        <span className="truncate">{item.label}</span>
                        {item.path === '/dashboard/agents' && waiting > 0 && (
                          <span className="ml-auto rounded-full bg-cyan-700 px-1.5 py-0.5 text-[11px] font-semibold leading-none text-white tabular-nums">
                            {waiting > 99 ? '99+' : waiting}
                            <span className="sr-only"> waiting for a decision</span>
                          </span>
                        )}
                        {BETA_PATHS.has(item.path) && expanded && <BetaTag />}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
        </nav>

        {/* User Profile */}
        <div className="p-3 border-t border-slate-200 shrink-0">
          <div className={`flex items-center gap-3 p-2 rounded-xl ${!expanded && 'justify-center'}`}>
            <div aria-hidden="true" className="w-8 h-8 bg-cyan-700 rounded-lg flex items-center justify-center text-white font-semibold text-sm shrink-0">
              {user?.email?.[0].toUpperCase() || 'U'}
            </div>
            {expanded && (
              <div className="flex-1 min-w-0">
                <p className="text-[13px] font-medium text-slate-900 truncate leading-snug">
                  {user?.email?.split('@')[0] || 'Account'}
                </p>
                <p className="text-xs text-slate-500 truncate leading-snug">{user?.email || 'Signed in'}</p>
              </div>
            )}
            {expanded && (
              <button
                onClick={handleLogout}
                className="text-slate-400 hover:text-red-600 transition-colors w-9 h-9 grid place-items-center rounded-lg hover:bg-red-50 cursor-pointer shrink-0"
                title="Sign out"
                aria-label="Sign out"
              >
                <i aria-hidden="true" className="ri-logout-box-line text-base"></i>
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* ── Main Content ── */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Topbar — frosted glass */}
        <header className="bg-white/90 backdrop-blur border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between h-14 shrink-0 relative z-10">
          <div className="flex items-center gap-3 min-w-0">
            {isCompact && (
              <button
                onClick={() => setMobileNavOpen(true)}
                aria-label="Open menu"
                aria-controls="workspace-sidebar"
                aria-expanded={mobileNavOpen}
                className="-ml-1 w-10 h-10 grid place-items-center rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0"
              >
                <i aria-hidden="true" className="ri-menu-line text-xl"></i>
              </button>
            )}
            {currentItem && !isCompact && (
              <div aria-hidden="true" className="w-8 h-8 rounded-lg bg-cyan-50 ring-1 ring-cyan-100 grid place-items-center shrink-0">
                <i className={`${currentItem.icon} text-cyan-700 text-base`}></i>
              </div>
            )}
            <div>
              <h1 className="text-[17px] font-semibold text-brand-900 leading-tight tracking-[-0.01em] truncate">
                {currentItem?.label || 'Dashboard'}
              </h1>
              {isAIM && (
                <div className="flex items-center gap-1.5">
                  <span aria-hidden="true" className="w-1.5 h-1.5 bg-emerald-500 rounded-full"></span>
                  <span className="text-xs text-slate-500">Live data</span>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Ask Sigma */}
            <button
              onClick={() => setShowAskSigma(true)}
              aria-label="Ask Sigma"
              className="flex items-center gap-2 h-9 px-3.5 bg-cyan-700 hover:bg-cyan-800 text-white text-sm font-semibold rounded-full transition-colors cursor-pointer whitespace-nowrap focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-600"
            >
              <i aria-hidden="true" className="ri-sparkling-line text-base"></i>
              <span className="hidden sm:inline">Ask Sigma</span>
            </button>

            {/* Light / dark switch (the account menu also has Light, Dark and System) */}
            <button
              type="button"
              onClick={() => theme.choose(theme.mode === 'dark' ? 'light' : 'dark')}
              aria-label={theme.mode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme.mode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="w-9 h-9 flex items-center justify-center rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-600"
            >
              <i aria-hidden="true" className={`${theme.mode === 'dark' ? 'ri-sun-line' : 'ri-moon-line'} text-lg`}></i>
            </button>

            {/* Notifications */}
            <NotificationDropdown />

            {/* User Avatar */}
            <div className="relative">
              <button
                onClick={() => setShowUserMenu(!showUserMenu)}
                aria-label="Account menu" aria-haspopup="menu" aria-expanded={showUserMenu} className="w-9 h-9 bg-cyan-700 hover:bg-cyan-800 rounded-full flex items-center justify-center text-white font-semibold transition-colors cursor-pointer text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-600"
              >
                {user?.email?.[0].toUpperCase() || 'U'}
              </button>

              {showUserMenu && (
                <div role="menu" className="absolute right-0 mt-2 w-60 bg-white rounded-xl shadow-[0_16px_40px_-12px_rgba(11,31,41,0.25)] border border-slate-200 py-2 z-50">
                  <div className="px-4 py-3 border-b border-border">
                    <p className="text-sm font-semibold text-brand-900 truncate">
                      {user?.email?.split('@')[0] || 'User'}
                    </p>
                    <p className="text-xs text-brand-400 truncate">{user?.email}</p>
                  </div>
                  <Link
                    to="/dashboard/organization"
                    className="flex items-center px-4 py-2.5 text-sm text-brand-700 hover:bg-background transition-colors cursor-pointer"
                    onClick={() => setShowUserMenu(false)}
                  >
                    <i className="ri-settings-line mr-3 text-lg"></i>
                    Organization Settings
                  </Link>
                  <Link
                    to="/dashboard/account"
                    className="flex items-center px-4 py-2.5 text-sm text-brand-700 hover:bg-background transition-colors cursor-pointer"
                    onClick={() => setShowUserMenu(false)}
                  >
                    <i className="ri-shield-user-line mr-3 text-lg"></i>
                    Account Security
                  </Link>
                  <Link
                    to="/dashboard/team"
                    className="flex items-center px-4 py-2.5 text-sm text-brand-700 hover:bg-background transition-colors cursor-pointer"
                    onClick={() => setShowUserMenu(false)}
                  >
                    <i className="ri-team-line mr-3 text-lg"></i>
                    Team Management
                  </Link>
                  <Link
                    to="/dashboard/billing"
                    className="flex items-center px-4 py-2.5 text-sm text-brand-700 hover:bg-background transition-colors cursor-pointer"
                    onClick={() => setShowUserMenu(false)}
                  >
                    <i className="ri-bank-card-line mr-3 text-lg"></i>
                    Billing
                  </Link>
                  <div className="border-t border-border my-2"></div>
                  <div className="px-4 py-2">
                    <p id="theme-label" className="mb-1.5 text-xs font-medium text-slate-500">Appearance</p>
                    <div role="radiogroup" aria-labelledby="theme-label" className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1">
                      {([['light', 'Light', 'ri-sun-line'], ['dark', 'Dark', 'ri-moon-line'], ['system', 'System', 'ri-computer-line']] as [ThemeChoice, string, string][]).map(([value, label, icon]) => (
                        <button
                          key={value}
                          type="button"
                          role="radio"
                          aria-checked={theme.choice === value}
                          onClick={() => theme.choose(value)}
                          className={`flex min-h-[32px] items-center justify-center gap-1 rounded-md text-xs font-medium transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600 ${
                            theme.choice === value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <i aria-hidden="true" className={icon}></i>{label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="border-t border-border my-2"></div>
                  <button
                    onClick={handleLogout}
                    className="w-full flex items-center px-4 py-2.5 text-sm text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                  >
                    <i className="ri-logout-box-line mr-3 text-lg"></i>
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main id="workspace-main" className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 bg-page">
          <PlanBanner />
          {BETA_PATHS.has(location.pathname) && (
            <div role="note" className="mb-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <i aria-hidden="true" className="ri-flask-line mt-0.5 text-amber-600"></i>
              <p>
                <strong className="font-semibold">Beta.</strong> This page works, but we are still checking it against real data. Double-check
                its results before acting on them, and tell us if something looks off.
              </p>
            </div>
          )}
          <Suspense fallback={<PageLoader />}>
            <AccessGate onSignOut={handleLogout}>
              <Outlet />
            </AccessGate>
          </Suspense>
        </main>
      </div>

      {/* Ask Sigma Modal */}
      {showAskSigma && <AskSigmaModal isOpen={showAskSigma} onClose={() => setShowAskSigma(false)} />}

      {/* HIPAA: Session Timeout Warning Modal */}
      {showWarning && (
        <SessionTimeoutModal
          remainingTime={remainingTime}
          onStayLoggedIn={stayLoggedIn}
        />
      )}
    </div>
    </PlanProvider>
  );
}
