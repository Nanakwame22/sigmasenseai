import { Link } from 'react-router-dom';

/*
 * Only links with a real destination are listed. The previous footer had ~25
 * "#" placeholder links and a newsletter form with no submit handler; those
 * were removed rather than shown as features that don't exist yet.
 */
const columns: { title: string; links: { label: string; to: string }[] }[] = [
  {
    title: 'Product',
    links: [
      { label: 'Product tour', to: '/product-tour' },
      { label: 'CPI, clinical process intelligence', to: '/dashboard/cpi' },
      { label: 'AIM, actionable intelligence', to: '/dashboard/aim' },
      { label: 'DMAIC workspace', to: '/dashboard/dmaic' },
      { label: 'Live metrics', to: '/dashboard/metrics' },
      { label: 'Root cause analysis', to: '/dashboard/root-cause' },
      { label: 'Simulations', to: '/dashboard/simulations' },
      { label: 'Data integration', to: '/dashboard/data-integration' },
    ],
  },
  {
    title: 'Use cases',
    links: [
      { label: 'Healthcare operations', to: '/use-cases#healthcare' },
      { label: 'Manufacturing and quality', to: '/use-cases#manufacturing' },
      { label: 'Supply chain and logistics', to: '/use-cases#supply-chain' },
      { label: 'Finance and banking', to: '/use-cases#finance' },
      { label: 'Retail and e-commerce', to: '/use-cases#retail' },
      { label: 'SaaS and IT operations', to: '/use-cases#saas' },
    ],
  },
  {
    title: 'Company',
    links: [
      { label: 'Case studies', to: '/case-studies' },
      { label: 'Pricing', to: '/#pricing' },
      { label: 'Security and compliance', to: '/#security' },
      { label: 'Contact sales', to: '/#contact' },
      { label: 'Sign in', to: '/auth/login' },
    ],
  },
];

function FooterLink({ to, children }: { to: string; children: React.ReactNode }) {
  const hash = to.startsWith('/#') ? to.slice(1) : null;
  if (hash) {
    return (
      <a
        href={to}
        onClick={e => {
          const el = document.getElementById(hash.slice(1));
          if (el) {
            e.preventDefault();
            el.scrollIntoView({ behavior: 'smooth', block: 'start' });
            history.replaceState(null, '', hash);
          }
        }}
      >
        {children}
      </a>
    );
  }
  return <Link to={to}>{children}</Link>;
}

export default function Footer() {
  const year = new Date().getFullYear();
  return (
    <footer className="site-footer">
      <div className="wrap">
        <div className="site-footer-top">
          <div className="site-footer-brand">
            <Link to="/" className="site-footer-name">sigmaSense<span>AI</span></Link>
            <p>Six Sigma process improvement for hospital operations teams.</p>
          </div>
          {columns.map(col => (
            <nav key={col.title} aria-label={col.title} className="site-footer-col">
              <h2>{col.title}</h2>
              <ul>
                {col.links.map(l => (
                  <li key={l.label}><FooterLink to={l.to}>{l.label}</FooterLink></li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <div className="site-footer-bottom">
          <span>© {year} SigmaSense. All rights reserved.</span>
          <a href="https://readdy.ai/?origin=logo" target="_blank" rel="noopener noreferrer">Powered by Readdy</a>
        </div>
      </div>
    </footer>
  );
}
