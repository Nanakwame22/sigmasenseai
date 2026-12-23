import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import CPIHeader from './components/CPIHeader';
import OperationalDomains from './components/OperationalDomains';
import RealTimeFeed from './components/RealTimeFeed';
import WorkflowDecisionSupport from './components/WorkflowDecisionSupport';
import HealthcareIntegrations from './components/HealthcareIntegrations';
import CPIIntelligenceModels from './components/CPIIntelligenceModels';
import CPIAutomationWorkflows from './components/CPIAutomationWorkflows';
import PHIEncryptionStatus from '../../components/feature/PHIEncryptionStatus';

type Tab = 'command' | 'intelligence' | 'workflows' | 'integrations' | 'security';

const tabs: { id: Tab; label: string; icon: string; badge?: string; badgeColor?: string }[] = [
  { id: 'command', label: 'Command Center', icon: 'ri-radar-line', },
  { id: 'intelligence', label: 'Intelligence Models', icon: 'ri-brain-line', },
  { id: 'workflows', label: 'Workflows & Automation', icon: 'ri-git-branch-line', },
  { id: 'integrations', label: 'Integrations', icon: 'ri-links-line', },
  { id: 'security', label: 'HIPAA Security', icon: 'ri-shield-keyhole-line', },
];

export default function CPIPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get('tab');
  const initialTab = tabs.some((tab) => tab.id === requestedTab) ? requestedTab as Tab : 'command';
  const [activeTab, setActiveTab] = useState<Tab>(initialTab);

  useEffect(() => {
    if (requestedTab && tabs.some((tab) => tab.id === requestedTab)) {
      setActiveTab(requestedTab as Tab);
    } else if (!requestedTab) {
      setActiveTab('command');
    }
  }, [requestedTab]);

  const selectTab = (tab: Tab) => {
    setActiveTab(tab);
    if (tab === 'command') {
      setSearchParams({}, { replace: true });
    } else {
      setSearchParams({ tab }, { replace: true });
    }
  };

  return (
    <div className="-m-4 sm:-m-6 lg:-m-8 min-h-screen font-sans">
      <CPIHeader />

      <div className="sticky top-0 z-30 mt-4 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8">
          <nav aria-label="CPI sections" className="-mb-px flex items-center gap-1 overflow-x-auto [scrollbar-width:none]">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => selectTab(tab.id)}
                aria-current={activeTab === tab.id ? 'page' : undefined}
                className={`flex shrink-0 items-center gap-2 px-3 py-3.5 text-sm border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === tab.id
                    ? 'border-cyan-600 font-semibold text-slate-900'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                <i aria-hidden="true" className={`${tab.icon} text-base ${activeTab === tab.id ? 'text-cyan-700' : 'text-slate-400'}`}></i>
                <span>{tab.label}</span>
                {tab.badge && (
                  <span className={`text-xs font-semibold px-1.5 py-0.5 rounded-full ${
                    tab.id === 'security'
                      ? 'bg-ai-100 text-ai-700'
                      : 'bg-emerald-100 text-emerald-700'
                  }`}>
                    {tab.badge}
                  </span>
                )}
              </button>
            ))}
          </nav>
        </div>
      </div>

      <div className="max-w-[1600px] mx-auto px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        {activeTab === 'command' && (
          <div className="space-y-10">
            <OperationalDomains />
            <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
              <div className="xl:col-span-2">
                <RealTimeFeed />
              </div>
              <div className="xl:col-span-3">
                <WorkflowDecisionSupport />
              </div>
            </div>
          </div>
        )}

        {activeTab === 'intelligence' && <CPIIntelligenceModels />}
        {activeTab === 'workflows' && <CPIAutomationWorkflows />}
        {activeTab === 'integrations' && <HealthcareIntegrations />}

        {activeTab === 'security' && (
          <div className="max-w-2xl mx-auto space-y-6">
            {/* Section header */}
            <div className="flex items-center space-x-3 mb-2">
              <div className="w-10 h-10 flex items-center justify-center bg-ai-50 rounded-xl border border-ai-100">
                <i className="ri-shield-keyhole-line text-ai-600 text-xl"></i>
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-900">HIPAA Technical Safeguards</h2>
                <p className="text-sm text-slate-500">Field-level encryption &amp; PHI access controls</p>
              </div>
            </div>

            <PHIEncryptionStatus />

            {/* What's encrypted info card */}
            <div className="bg-white rounded-xl border border-slate-100 p-5">
              <h4 className="text-sm font-bold text-slate-800 mb-3 flex items-center space-x-2">
                <i className="ri-information-line text-slate-400"></i>
                <span>Encryption Architecture</span>
              </h4>
              <div className="space-y-3 text-xs text-slate-600 leading-relaxed">
                <p>
                  <strong className="text-slate-800">Algorithm:</strong> AES-256 symmetric encryption via PostgreSQL pgcrypto extension
                  (<code className="bg-slate-100 px-1 py-0.5 rounded font-mono">pgp_sym_encrypt</code>). Keys never stored in the database.
                </p>
                <p>
                  <strong className="text-slate-800">Key Management:</strong> Encryption key lives exclusively in Supabase Edge Function secrets
                  (<code className="bg-slate-100 px-1 py-0.5 rounded font-mono">PHI_ENCRYPTION_KEY</code>). Only the
                  <code className="bg-slate-100 px-1 py-0.5 rounded font-mono mx-1">phi-data-handler</code> edge function can encrypt/decrypt.
                  The frontend never sees the key.
                </p>
                <p>
                  <strong className="text-slate-800">Audit Trail:</strong> Every encrypt, decrypt, rotate, and read operation is logged to
                  <code className="bg-slate-100 px-1 py-0.5 rounded font-mono mx-1">phi_access_logs</code> with user identity and timestamp,
                  satisfying HIPAA §164.312(b).
                </p>
                <p>
                  <strong className="text-slate-800">Access Control:</strong> RLS policies restrict PHI access to authenticated organization members only.
                  The pgcrypto functions are restricted to service role.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

    </div>
  );
}
