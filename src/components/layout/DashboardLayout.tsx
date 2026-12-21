import { Suspense, useState, useEffect } from 'react';
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import AskSigmaModal from '../feature/AskSigmaModal';
import NotificationDropdown from '../feature/NotificationDropdown';
import PageLoader from '../common/PageLoader';
import SessionTimeoutModal from '../common/SessionTimeoutModal';
import { useSessionTimeout } from '../../hooks/useSessionTimeout';

interface Alert {
  id: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  message: string;
  is_read: boolean;
  created_at: string;
}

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

export default function DashboardLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, organization, signOut } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(true);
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

  // HIPAA: Session timeout — warn at 13 min, logout at 15 min
  const { showWarning, remainingTime, stayLoggedIn } = useSessionTimeout({
    timeoutDuration: 15 * 60 * 1000,
    warningDuration: 2 * 60 * 1000,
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
    <div className="flex h-screen bg-[#F7F6F2]">
      {/* ── Dark Premium Sidebar ── */}
      <aside
        className={`bg-[#14181A] transition-[width] duration-300 flex flex-col relative overflow-hidden ${
          sidebarOpen ? 'w-64' : 'w-[72px]'
        }`}
      >
        {/* Logo Header */}
        <div className={`flex items-center border-b border-[#2A3134] shrink-0 ${sidebarOpen ? 'px-5 py-4 justify-between' : 'px-0 py-4 justify-center'}`}>
          {sidebarOpen && (
            <Link to="/" className="flex items-center gap-3 min-w-0">
              <img src="/favicon.svg" alt="" className="w-8 h-8 shrink-0" />
              <span className="text-[17px] font-semibold text-white tracking-tight leading-none">sigmaSense<span className="text-[#7FB3AB]">AI</span></span>
            </Link>
          )}
          {!sidebarOpen && (
            <Link to="/" className="w-8 h-8 block" aria-label="SigmaSense home">
              <img src="/favicon.svg" alt="" className="w-8 h-8" />
            </Link>
          )}
          {sidebarOpen && (
            <button
              onClick={() => setSidebarOpen(false)}
              aria-label="Collapse sidebar"
              className="text-[#A3A9A6] hover:text-white transition-colors p-1.5 hover:bg-white/10 cursor-pointer shrink-0"
            >
              <i className="ri-menu-fold-line text-lg"></i>
            </button>
          )}
        </div>

        {/* Collapsed toggle */}
        {!sidebarOpen && (
          <button
            onClick={() => setSidebarOpen(true)}
            aria-label="Expand sidebar"
            className="mx-auto mt-3 text-[#A3A9A6] hover:text-white transition-colors p-2 hover:bg-white/10 cursor-pointer"
          >
            <i className="ri-menu-unfold-line text-lg"></i>
          </button>
        )}

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-0.5 scrollbar-hide">
          {menuItems.map((section) => (
            <div key={section.label} className="mb-1">
              {/* Section Header */}
              <button
                onClick={() => toggleSubmenu(section.label)}
                aria-expanded={!!openSubmenu[section.label]}
                aria-label={sidebarOpen ? undefined : section.label}
                title={sidebarOpen ? undefined : section.label}
                className={`w-full flex items-center px-2.5 pt-3 pb-1.5 transition-colors cursor-pointer group ${
                  sidebarOpen ? 'justify-between' : 'justify-center'
                } hover:bg-white/5`}
              >
                {sidebarOpen ? (
                  <>
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[13px] font-semibold text-[#A3A9A6] truncate">{section.label.charAt(0) + section.label.slice(1).toLowerCase()}</span>
                    </div>
                    <i aria-hidden="true" className={`ri-arrow-${openSubmenu[section.label] ? 'down' : 'right'}-s-line text-sm text-[#5E686B] shrink-0`}></i>
                  </>
                ) : (
                  <i aria-hidden="true" className={`${section.icon} text-[#A3A9A6] text-base`}></i>
                )}
              </button>

              {/* Submenu Items */}
              {openSubmenu[section.label] && (
                <div className={`${sidebarOpen ? 'mt-0.5 space-y-0.5' : 'hidden'}`}>
                  {section.submenu?.map((item) => {
                    const isActive = matchesMenuPath(item.path, location.pathname, location.search);
                    return (
                      <Link
                        key={item.label}
                        to={item.path}
                        aria-current={isActive ? 'page' : undefined}
                        className={`relative flex items-center gap-3 pl-3 pr-2.5 py-2 text-[14px] transition-colors cursor-pointer group ${
                          isActive
                            ? 'bg-white/[0.08] text-white font-medium'
                            : 'text-[#C9CDCB] hover:text-white hover:bg-white/[0.05]'
                        }`}
                      >
                        {isActive && (
                          <span aria-hidden="true" className="absolute left-0 top-1.5 bottom-1.5 w-[3px] bg-[#7FB3AB]"></span>
                        )}
                        <i aria-hidden="true" className={`${item.icon} text-[15px] w-4 text-center shrink-0 ${isActive ? 'text-[#7FB3AB]' : 'text-[#8A928F] group-hover:text-[#C9CDCB]'}`}></i>
                        <span className="truncate">{item.label}</span>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
        </nav>

        {/* User Profile */}
        <div className="p-3 border-t border-[#2A3134] shrink-0">
          <div className={`flex items-center gap-3 p-2 ${!sidebarOpen && 'justify-center'}`}>
            <div className="w-8 h-8 bg-[#0F5C55] flex items-center justify-center text-white font-semibold text-sm shrink-0" aria-hidden="true">
              {user?.email?.[0].toUpperCase() || 'U'}
            </div>
            {sidebarOpen && (
              <div className="flex-1 min-w-0">
                <p className="text-[13px] font-medium text-white truncate leading-snug">
                  {user?.email?.split('@')[0] || 'Account'}
                </p>
                <p className="text-xs text-[#A3A9A6] truncate leading-snug">{user?.email || 'Signed in'}</p>
              </div>
            )}
            {sidebarOpen && (
              <button
                onClick={handleLogout}
                className="text-[#A3A9A6] hover:text-white transition-colors p-1.5 hover:bg-white/10 cursor-pointer shrink-0"
                title="Sign out"
                aria-label="Sign out"
              >
                <i className="ri-logout-box-line text-base"></i>
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* ── Main Content ── */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Topbar — frosted glass */}
        <header className="bg-[#FBFAF6] border-b border-[#DDD6C8] px-6 flex items-center justify-between h-14 shrink-0 relative z-10">
          <div className="flex items-center gap-3">
            {currentItem && (
              <i aria-hidden="true" className={`${currentItem.icon} text-lg text-[#0F5C55] shrink-0`}></i>
            )}
            <div>
              <h1 className="text-[17px] font-semibold text-[#14181A] leading-tight">
                {currentItem?.label || 'Dashboard'}
              </h1>
              {isAIM && (
                <div className="flex items-center gap-1.5">
                  <span aria-hidden="true" className="w-1.5 h-1.5 bg-[#0F5C55] rounded-full"></span>
                  <span className="text-xs text-[#3A4346]">Live data</span>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Ask Sigma */}
            <button
              onClick={() => setShowAskSigma(true)}
              className="flex items-center gap-2 px-3.5 py-2 bg-[#14181A] text-[#FBFAF6] text-sm font-medium hover:bg-[#22292C] transition-colors cursor-pointer whitespace-nowrap"
            >
              <i aria-hidden="true" className="ri-sparkling-line text-base"></i>
              <span>Ask Sigma</span>
            </button>

            {/* Notifications */}
            <NotificationDropdown />

            {/* User Avatar */}
            <div className="relative">
              <button
                onClick={() => setShowUserMenu(!showUserMenu)}
                aria-label="Account menu" aria-expanded={showUserMenu} className="w-8 h-8 bg-[#0F5C55] flex items-center justify-center text-white font-semibold hover:bg-[#1F7A70] transition-colors cursor-pointer text-sm"
              >
                {user?.email?.[0].toUpperCase() || 'U'}
              </button>

              {showUserMenu && (
                <div className="absolute right-0 mt-2 w-56 bg-white rounded-xl shadow-elevation-4 border border-border py-2 z-50">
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
                    to="/dashboard/team"
                    className="flex items-center px-4 py-2.5 text-sm text-brand-700 hover:bg-background transition-colors cursor-pointer"
                    onClick={() => setShowUserMenu(false)}
                  >
                    <i className="ri-team-line mr-3 text-lg"></i>
                    Team Management
                  </Link>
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
        <main className="flex-1 overflow-y-auto p-6 bg-[#F0F4F8]">
          <Suspense fallback={<PageLoader />}>
            <Outlet />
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
  );
}
