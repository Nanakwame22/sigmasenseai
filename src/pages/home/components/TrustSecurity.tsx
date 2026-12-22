import { useState } from 'react';

// Only statements that describe what the product does today. No
// certifications, audits, SLAs or contractual promises are claimed.
const complianceBadges = [
  { icon: 'ri-building-2-fill', label: 'Per-organization data isolation' },
  { icon: 'ri-eye-off-fill', label: 'Field-level PHI encryption' },
  { icon: 'ri-file-list-3-fill', label: 'PHI access logging' },
  { icon: 'ri-user-settings-fill', label: 'Role-based access' },
  { icon: 'ri-time-fill', label: '15-minute auto logoff' },
  { icon: 'ri-links-fill', label: 'FHIR connector' },
];

const securityPillars = [
  {
    icon: 'ri-building-2-fill',
    title: 'Organization-level isolation',
    description:
      'Every table is protected by database row-level security, so each organization can only read and change its own records. Server functions check the signed-in user and their organization before acting.',
    tag: 'Row-level security',
  },
  {
    icon: 'ri-shield-keyhole-fill',
    title: 'Encryption',
    description:
      'Data is encrypted in transit over HTTPS and at rest by the managed database. Sensitive patient fields can additionally be encrypted at the field level with pgcrypto.',
    tag: 'In transit & at rest',
  },
  {
    icon: 'ri-file-list-3-fill',
    title: 'Access and activity logs',
    description:
      'Access to encrypted patient fields is recorded, and key account and configuration activity is written to an audit log that administrators can review and filter.',
    tag: 'Audit trail',
  },
  {
    icon: 'ri-user-settings-fill',
    title: 'Role-based access',
    description:
      'Team members are invited with a role (admin, manager, analyst or viewer) that controls what they can see and change.',
    tag: 'Least privilege',
  },
  {
    icon: 'ri-time-fill',
    title: 'Automatic logoff',
    description:
      'Idle sessions show a warning and sign out automatically after 15 minutes, and the timeout is recorded in the audit log.',
    tag: 'Session control',
  },
  {
    icon: 'ri-links-fill',
    title: 'Standards-based integration',
    description:
      'A FHIR connector (tested against the Oracle Health sandbox), file uploads and API keys bring operational data in without manual re-entry.',
    tag: 'FHIR',
  },
];

const faqs = [
  {
    q: 'How is our data kept separate from other organizations?',
    a: 'Every table uses database row-level security tied to organization membership, so queries only return your organization\'s records. Server-side functions verify the signed-in user and their organization before reading or writing.',
  },
  {
    q: 'Is patient data encrypted?',
    a: 'Yes. Data is encrypted in transit (HTTPS) and at rest by the managed database, and sensitive patient fields can be encrypted at the field level with pgcrypto. Access to those fields is logged.',
  },
  {
    q: 'Do you have formal certifications such as SOC 2?',
    a: 'Not at this stage. If your security review needs specific documentation or agreements, contact us and we will tell you exactly what is and is not in place.',
  },
];

export default function TrustSecurity() {
  const [openFaq, setOpenFaq] = useState<number | null>(null);

  return (
    <section id="security" className="pm-section bg-[#F8FAFC]">
      <div className="max-w-7xl mx-auto px-6 lg:px-12">

        {/* Header */}
        <div className="text-center mb-14 max-w-3xl mx-auto" data-reveal>
          <div className="pm-eyebrow mb-6">
            <i aria-hidden="true" className="ri-shield-check-line text-sm"></i>
            <span>Security</span>
          </div>
          <h2 className="pm-h2 mb-5">
            Built for healthcare. <span className="pm-accent text-cyan-700">Secured by design.</span>
          </h2>
          <p className="pm-lead max-w-2xl mx-auto">
            Clinical organizations handle sensitive data. These are the safeguards SigmaSense has in place today.
          </p>
        </div>

        {/* Compliance Badge Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-16" data-reveal>
          {complianceBadges.map((badge, idx) => (
            <div
              key={idx}
              className="flex flex-col items-center justify-center gap-2.5 p-5 rounded-2xl border border-slate-200 bg-white"
            >
              <div className={`w-10 h-10 flex items-center justify-center`}>
                <i aria-hidden="true" className={`${badge.icon} text-2xl text-cyan-700`}></i>
              </div>
              <span className="text-sm font-medium text-slate-800 text-center leading-tight">{badge.label}</span>
            </div>
          ))}
        </div>

        {/* Security Pillars Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 mb-16">
          {securityPillars.map((pillar, idx) => (
            <div
              key={idx}
              className="pm-card relative p-7 overflow-hidden"
              data-reveal
              style={{ ['--i' as string]: idx % 3 }}
            >
              <div className="relative">
                <div className="w-11 h-11 flex items-center justify-center bg-cyan-50 ring-1 ring-cyan-100 rounded-xl mb-5">
                  <i aria-hidden="true" className={`${pillar.icon} text-xl text-cyan-700`}></i>
                </div>
                <h3 className="text-lg font-semibold text-[#0B1F29] mb-2">{pillar.title}</h3>
                <p
                  className="text-[15px] text-slate-600 leading-relaxed mb-4"
                  dangerouslySetInnerHTML={{ __html: pillar.description }}
                />
                <span className="inline-block text-xs font-semibold text-cyan-800 bg-cyan-50 border border-cyan-100 px-3 py-1 rounded-full">
                  {pillar.tag}
                </span>
              </div>
            </div>
          ))}
        </div>

        {/* Social Proof / Trust Quote Banner */}
        <div className="relative bg-[#0A1419] ring-1 ring-white/10 rounded-3xl p-8 sm:p-10 mb-16 overflow-hidden shadow-[0_30px_60px_-30px_rgba(8,145,178,0.45)]" data-reveal>
          <div className="absolute inset-0 opacity-10">
            <div className="absolute top-0 left-0 w-64 h-64 bg-teal-400 rounded-full blur-3xl"></div>
            <div className="absolute bottom-0 right-0 w-64 h-64 bg-teal-400 rounded-full blur-3xl"></div>
          </div>
          <div className="relative flex flex-col lg:flex-row items-start lg:items-center gap-8">
            <div className="flex-shrink-0">
              <div className="w-16 h-16 flex items-center justify-center bg-teal-500/20 border border-teal-400/30 rounded-2xl">
                <i className="ri-hospital-fill text-3xl text-teal-300"></i>
              </div>
            </div>
            <div className="flex-1">
              <p className="text-lg text-white/90 leading-relaxed mb-2 font-semibold">
                Running a security review?
              </p>
              <p className="text-sm text-white/60">
                Contact us and we will walk your team through how SigmaSense handles data, access and logging.
              </p>
            </div>
            <div className="flex-shrink-0 flex flex-col sm:flex-row gap-3">
              <a
                href="#contact"
                className="pm-btn pm-btn--light"
              >
                <i aria-hidden="true" className="ri-mail-line"></i>
                Contact us
              </a>
            </div>
          </div>
        </div>

        {/* FAQ */}
        <div className="max-w-3xl mx-auto">
          <h3 className="text-2xl font-semibold tracking-[-0.01em] text-[#0B1F29] text-center mb-8">Common security questions</h3>
          <div className="space-y-3">
            {faqs.map((faq, idx) => (
              <div
                key={idx}
                className="border border-slate-200 rounded-2xl overflow-hidden bg-white"
              >
                <button
                  type="button"
                  aria-expanded={openFaq === idx}
                  aria-controls={`faq-panel-${idx}`}
                  onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                  className="w-full flex items-center justify-between px-6 py-5 min-h-[56px] text-left cursor-pointer hover:bg-slate-50 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-cyan-500"
                >
                  <span className="text-base font-medium text-slate-900 pr-4">{faq.q}</span>
                  <div className="w-5 h-5 flex items-center justify-center flex-shrink-0">
                    <i aria-hidden="true" className={`ri-${openFaq === idx ? 'subtract' : 'add'}-line text-cyan-700 text-lg`}></i>
                  </div>
                </button>
                {openFaq === idx && (
                  <div id={`faq-panel-${idx}`} className="px-6 pb-5">
                    <p className="text-[15px] text-slate-600 leading-relaxed">{faq.a}</p>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

      </div>
    </section>
  );
}
