import { useState } from 'react';

const complianceBadges = [
  { icon: 'ri-shield-check-fill', label: 'HIPAA Compliant', color: 'text-teal-600', bg: 'bg-teal-50 border-teal-100' },
  { icon: 'ri-lock-2-fill', label: 'SOC 2 Type II', color: 'text-slate-700', bg: 'bg-slate-50 border-slate-200' },
  { icon: 'ri-file-shield-2-fill', label: 'BAA Available', color: 'text-emerald-600', bg: 'bg-emerald-50 border-emerald-100' },
  { icon: 'ri-eye-off-fill', label: 'PHI Encrypted', color: 'text-teal-700', bg: 'bg-teal-50 border-teal-100' },
  { icon: 'ri-building-2-fill', label: 'HL7 / FHIR Ready', color: 'text-slate-700', bg: 'bg-slate-50 border-slate-200' },
  { icon: 'ri-award-fill', label: 'GDPR Aligned', color: 'text-emerald-600', bg: 'bg-emerald-50 border-emerald-100' },
];

const securityPillars = [
  {
    icon: 'ri-shield-keyhole-fill',
    title: 'End-to-End PHI Encryption',
    description:
      'All Protected Health Information is AES-256 encrypted at rest and TLS 1.3 in transit. Field-level encryption ensures PHI is never exposed in logs, caches, or analytics pipelines.',
    tag: 'HIPAA §164.312',
  },
  {
    icon: 'ri-user-settings-fill',
    title: 'Role-Based Access Control',
    description:
      'Granular RBAC with least-privilege defaults. Clinicians, analysts, and executives each see only what\'s appropriate. Access matrices align to NIST 800-53 and Joint Commission standards.',
    tag: 'Zero Trust Architecture',
  },
  {
    icon: 'ri-file-list-3-fill',
    title: 'Immutable Audit Logs',
    description:
      'Every data access, export, and configuration change is tamper-proof, time-stamped, and queryable. Ready for Joint Commission audits, OCR investigations, and internal compliance reviews.',
    tag: 'HIPAA §164.312(b)',
  },
  {
    icon: 'ri-server-fill',
    title: 'Healthcare-Grade Infrastructure',
    description:
      'Hosted on HIPAA-eligible cloud infrastructure with dedicated tenancy options. 99.9% uptime SLA, multi-region failover, and automated daily backups with point-in-time recovery.',
    tag: '99.9% Uptime SLA',
  },
  {
    icon: 'ri-team-fill',
    title: 'Business Associate Agreement',
    description:
      'We sign BAAs with every healthcare customer — no exceptions. Our legal team works directly with your Compliance Officer to ensure the agreement meets your organization\'s specific requirements.',
    tag: 'Sign BAA in under 24h',
  },
  {
    icon: 'ri-scan-fill',
    title: 'Continuous Vulnerability Management',
    description:
      'Automated SAST/DAST scans on every deployment, quarterly third-party penetration testing, and a responsible disclosure program. Vulnerabilities are triaged within 4 hours.',
    tag: 'Pen Tested Quarterly',
  },
];

const faqs = [
  {
    q: 'Can SigmaSense sign a BAA with our organization?',
    a: 'Yes — every healthcare customer receives a fully executed Business Associate Agreement before accessing the platform. Our legal and compliance teams turn around BAA signatures in under 24 hours.',
  },
  {
    q: 'Where is PHI stored and processed?',
    a: 'PHI is stored on HIPAA-eligible cloud infrastructure in the US by default, with EU and APAC region options for international health systems. Data never transits regions without your explicit configuration.',
  },
  {
    q: 'How does SigmaSense handle de-identification?',
    a: 'The platform supports both Safe Harbor and Expert Determination de-identification methods per HIPAA §164.514. Our PHI handler service can strip, tokenize, or pseudonymize identifiers automatically at the pipeline level.',
  },
  {
    q: 'What happens if there\'s a data breach?',
    a: 'Our incident response plan follows HHS guidelines with 60-day breach notification timelines. Customers receive direct notification from our Security Officer within 24 hours of any confirmed incident, well ahead of HIPAA\'s regulatory window.',
  },
];

export default function TrustSecurity() {
  const [openFaq, setOpenFaq] = useState<number | null>(null);

  return (
    <section id="security" className="site-section" aria-labelledby="security-title">
      <div className="wrap">
        <div className="trust-head">
          <h2 id="security-title" className="site-h2">Built for hospital security and compliance reviews.</h2>
          <p className="site-lead">
            SigmaSense handles protected health information, so HIPAA, SOC 2 and HL7/FHIR requirements shape every layer.
          </p>
          <ul className="trust-labels" aria-label="Compliance">
            {complianceBadges.map(b => <li key={b.label}>{b.label}</li>)}
          </ul>
        </div>

        <dl className="trust-list">
          {securityPillars.map(p => (
            <div key={p.title}>
              <dt>{p.title}</dt>
              <dd>
                {p.description}
                <span className="trust-ref">{p.tag}</span>
              </dd>
            </div>
          ))}
        </dl>

        <div className="trust-faq">
          <h3>Questions compliance teams ask</h3>
          <div>
            {faqs.map((faq, idx) => {
              const open = openFaq === idx;
              return (
                <div key={faq.q} className="trust-faq-item">
                  <button
                    type="button"
                    aria-expanded={open}
                    aria-controls={`faq-${idx}`}
                    onClick={() => setOpenFaq(open ? null : idx)}
                  >
                    <span>{faq.q}</span>
                    <span aria-hidden="true" className="trust-faq-sign">{open ? '−' : '+'}</span>
                  </button>
                  <p id={`faq-${idx}`} hidden={!open}>{faq.a}</p>
                </div>
              );
            })}
          </div>
          <p className="trust-contact">
            Need our security documentation or a BAA? <a className="text-link" href="#contact">Contact the team</a>.
          </p>
        </div>
      </div>
    </section>
  );
}
