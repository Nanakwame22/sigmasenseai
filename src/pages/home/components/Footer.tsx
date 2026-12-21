import { Link } from 'react-router-dom';

export default function Footer() {
  const currentYear = new Date().getFullYear();

  const footerLinks = {
    platform: [
      { label: 'AIM — Actionable Intelligence', href: '/dashboard/aim' },
      { label: 'CPI — Clinical Process Intelligence', href: '/dashboard/cpi' },
      { label: 'DMAIC Digital Workspace', href: '/dashboard/dmaic' },
      { label: 'Live Metrics & Dashboard', href: '/dashboard/metrics' },
      { label: 'AI Root Cause Analysis', href: '/dashboard/root-cause' },
      { label: 'Action Tracker', href: '/dashboard/action-tracker' },
      { label: 'Predictive Simulations', href: '/dashboard/simulations' },
      { label: 'Data Integration Hub', href: '/dashboard/data-integration' }
    ],
    useCases: [
      { label: 'Healthcare Operations', href: '/use-cases#healthcare' },
      { label: 'Manufacturing & Quality', href: '/use-cases#manufacturing' },
      { label: 'Supply Chain & Logistics', href: '/use-cases#supply-chain' },
      { label: 'Finance & Banking', href: '/use-cases#finance' },
      { label: 'Retail & E-Commerce', href: '/use-cases#retail' },
      { label: 'SaaS & IT Operations', href: '/use-cases#saas' }
    ],
    teams: [
      { label: 'Clinical Operations Teams', href: '#' },
      { label: 'Quality Improvement Teams', href: '#' },
      { label: 'Healthcare Leadership', href: '#' },
      { label: 'Data & Analytics Teams', href: '#' },
      { label: 'Enterprise Ops Teams', href: '#' }
    ],
    resources: [
      { label: 'Documentation & Guides', href: '#' },
      { label: 'SigmaSense Academy', href: '#' },
      { label: 'Case Studies', href: '/case-studies' },
      { label: 'Whitepapers & Research', href: '#' },
      { label: 'Webinars & Training', href: '#' },
      { label: 'Blog & Insights', href: '#' },
      { label: 'Contact Support', href: '#' },
      { label: "What's New", href: '#' }
    ],
    company: [
      { label: 'About Us', href: '#' },
      { label: 'Careers', href: '#' },
      { label: 'Contact Sales', href: '#contact' },
      { label: 'Become a Partner', href: '#' },
      { label: 'Expert Directory', href: '#' }
    ],
    methodologies: [
      { label: 'DMAIC Framework', href: '#' },
      { label: 'Lean Six Sigma', href: '#' },
      { label: 'Kaizen Events', href: '#' },
      { label: 'Control Charts (SPC)', href: '#' },
      { label: 'Root Cause Analysis', href: '#' },
      { label: 'SOP Builder', href: '#' },
      { label: 'KPI Scorecards', href: '#' }
    ],
    deploymentOptions: [
      { label: 'Enterprise', href: '#pricing' },
      { label: 'Small & Midsize', href: '#pricing' },
      { label: 'Healthcare Systems', href: '#' },
      { label: 'ROI Calculator', href: '#' }
    ]
  };

  const scrollToSection = (id: string) => {
    if (id.startsWith('#')) {
      const element = document.getElementById(id.substring(1));
      if (element) {
        element.scrollIntoView({ behavior: 'smooth' });
      }
    }
  };

  return (
    <footer className="relative isolate overflow-hidden bg-[#061016] text-white">
      <div className="pm-container pt-10 pb-6">
        {/* Background Pattern */}
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute -top-40 left-[10%] w-[520px] h-[520px] bg-cyan-500/10 rounded-full blur-3xl"></div>
          <div className="absolute -bottom-40 right-[5%] w-[520px] h-[520px] bg-emerald-500/10 rounded-full blur-3xl"></div>
        </div>

        {/* Main Footer Content */}
        <div className="py-14 grid grid-cols-1 min-[420px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-x-8 gap-y-10 lg:gap-12 [&_li]:min-w-0 [&_a]:break-words">
          {/* Platform Links */}
          <div>
            <h4 className="text-sm font-semibold text-white mb-4">Platform</h4>
            <ul className="space-y-2.5">
              {footerLinks.platform.map((link, idx) => (
                <li key={idx}>
                  <a href={link.href} className="text-sm text-white/70 hover:text-white focus-visible:text-white transition-colors cursor-pointer">
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Use Cases + Teams */}
          <div>
            <h4 className="text-sm font-semibold text-white mb-4">Use Cases</h4>
            <ul className="space-y-2.5">
              {footerLinks.useCases.map((link, idx) => (
                <li key={idx}>
                  <a href={link.href} className="text-sm text-white/70 hover:text-white focus-visible:text-white transition-colors cursor-pointer">
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>

            <h4 className="text-xs font-bold text-white/90 mb-4 mt-8 uppercase tracking-wider">Teams</h4>
            <ul className="space-y-2.5">
              {footerLinks.teams.map((link, idx) => (
                <li key={idx}>
                  <a href={link.href} className="text-sm text-white/70 hover:text-white focus-visible:text-white transition-colors cursor-pointer">
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Methodologies + Plans */}
          <div>
            <h4 className="text-sm font-semibold text-white mb-4">Methodologies</h4>
            <ul className="space-y-2.5">
              {footerLinks.methodologies.map((link, idx) => (
                <li key={idx}>
                  <a href={link.href} className="text-sm text-white/70 hover:text-white focus-visible:text-white transition-colors cursor-pointer">
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>

            <h4 className="text-xs font-bold text-white/90 mb-4 mt-8 uppercase tracking-wider">Plans</h4>
            <ul className="space-y-2.5">
              {footerLinks.deploymentOptions.map((link, idx) => (
                <li key={idx}>
                  <a href={link.href} className="text-sm text-white/70 hover:text-white focus-visible:text-white transition-colors cursor-pointer">
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Resources Links */}
          <div>
            <h4 className="text-sm font-semibold text-white mb-4">Resources</h4>
            <ul className="space-y-2.5">
              {footerLinks.resources.map((link, idx) => (
                <li key={idx}>
                  <a href={link.href} className="text-sm text-white/70 hover:text-white focus-visible:text-white transition-colors cursor-pointer">
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Company Links */}
          <div>
            <h4 className="text-sm font-semibold text-white mb-4">Company</h4>
            <ul className="space-y-2.5">
              {footerLinks.company.map((link, idx) => (
                <li key={idx}>
                  {link.href.startsWith('#') ? (
                    <button
                      onClick={() => scrollToSection(link.href)}
                      className="text-sm text-white/70 hover:text-white focus-visible:text-white transition-colors cursor-pointer text-left"
                    >
                      {link.label}
                    </button>
                  ) : (
                    <a href={link.href} className="text-sm text-white/70 hover:text-white focus-visible:text-white transition-colors cursor-pointer">
                      {link.label}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </div>

          {/* Newsletter / CTA Column */}
          <div>
            <h4 className="text-sm font-semibold text-white mb-4">Stay Updated</h4>
            <p className="text-sm text-white/60 mb-4 leading-relaxed">
              Get the latest on healthcare process improvement and product updates.
            </p>
            <div className="space-y-2">
              <label htmlFor="footer-email" className="sr-only">Email address</label>
              <input
                id="footer-email"
                type="email"
                autoComplete="email"
                placeholder="Enter your email"
                className="w-full px-4 min-h-[44px] text-base bg-white/[0.06] border border-white/15 rounded-full text-white placeholder-white/45 focus:outline-none focus:ring-2 focus:ring-cyan-400 transition-shadow"
              />
              <button type="button" className="pm-btn pm-btn--light w-full !min-h-[44px]">
                Subscribe
              </button>
            </div>
            <div className="flex items-center space-x-3 mt-6">
              <a href="#" aria-label="SigmaSense on LinkedIn" className="w-11 h-11 flex items-center justify-center bg-white/[0.06] hover:bg-white/[0.12] rounded-full transition-colors cursor-pointer">
                <i aria-hidden="true" className="ri-linkedin-fill text-sm text-white/80"></i>
              </a>
              <a href="#" aria-label="SigmaSense on X (Twitter)" className="w-11 h-11 flex items-center justify-center bg-white/[0.06] hover:bg-white/[0.12] rounded-full transition-colors cursor-pointer">
                <i aria-hidden="true" className="ri-twitter-x-line text-sm text-white/80"></i>
              </a>
              <a href="#" aria-label="SigmaSense on YouTube" className="w-11 h-11 flex items-center justify-center bg-white/[0.06] hover:bg-white/[0.12] rounded-full transition-colors cursor-pointer">
                <i aria-hidden="true" className="ri-youtube-line text-sm text-white/80"></i>
              </a>
            </div>
          </div>
        </div>

        {/* Compliance Badge Strip */}
        <div className="border-t border-white/10 py-6 mb-0">
          <div className="flex flex-wrap items-center justify-center gap-4">
            {[
              { icon: 'ri-shield-check-fill', label: 'HIPAA Compliant' },
              { icon: 'ri-lock-2-fill', label: 'SOC 2 Type II' },
              { icon: 'ri-file-shield-2-fill', label: 'BAA Available' },
              { icon: 'ri-eye-off-fill', label: 'PHI Encrypted' },
              { icon: 'ri-database-2-fill', label: 'HL7 / FHIR Ready' },
              { icon: 'ri-global-fill', label: 'GDPR Aligned' },
            ].map((badge, idx) => (
              <div key={idx} className="flex items-center gap-1.5 bg-white/5 border border-white/10 rounded-full px-3.5 py-1.5">
                <div className="w-4 h-4 flex items-center justify-center">
                  <i className={`${badge.icon} text-xs text-teal-300`}></i>
                </div>
                <span className="text-xs text-white/60 font-medium whitespace-nowrap">{badge.label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="border-t border-white/20 py-8">
          <div className="flex flex-col md:flex-row items-center justify-between gap-4 text-center md:text-left">
            <div className="flex items-center space-x-2">
              <Link to="/" className="flex items-center space-x-2 group cursor-pointer">
                <img src="/favicon.svg" alt="" className="w-8 h-8" />
                <span className="text-base font-bold text-white">SigmaSense</span>
              </Link>
            </div>

            <div className="text-sm text-white/80">
              ©{currentYear} SigmaSense. All rights reserved
            </div>

            <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
              <a 
                href="#" 
                className="text-sm text-white/80 hover:text-white transition-colors cursor-pointer"
              >
                Privacy Program
              </a>
              <span className="w-1 h-1 bg-white/40 rounded-full"></span>
              <a 
                href="#" 
                className="text-sm text-white/80 hover:text-white transition-colors cursor-pointer"
              >
                Legal
              </a>
              <span className="w-1 h-1 bg-white/40 rounded-full"></span>
              <a 
                href="#" 
                className="text-sm text-white/80 hover:text-white transition-colors cursor-pointer"
              >
                Security
              </a>
              <span className="w-1 h-1 bg-white/40 rounded-full"></span>
              <a 
                href="https://readdy.ai/?origin=logo" 
                target="_blank" 
                rel="noopener noreferrer"
                className="text-sm text-white/80 hover:text-white transition-colors cursor-pointer"
              >
                Powered by Readdy
              </a>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
