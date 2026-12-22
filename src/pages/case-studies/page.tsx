import { Link } from 'react-router-dom';
import Navigation from '../home/components/Navigation';
import Footer from '../home/components/Footer';
import SEOHead from '../../components/common/SEOHead';

const SITE_URL = (import.meta.env.VITE_SITE_URL as string | undefined) || 'https://www.sigmasenseai.com';

const caseStudiesJsonLd = [
  {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: 'SigmaSenseAI Case Studies',
    url: `${SITE_URL}/case-studies`,
    publisher: { '@type': 'Organization', name: 'SigmaSenseAI', url: SITE_URL },
  },
];

// What a published case study will contain. Results are added only after
// they are measured and the organization involved has approved them.
const whatWeWillShare = [
  {
    icon: 'ri-focus-3-line',
    title: 'The starting problem',
    body: 'The process, the baseline measurements and why it mattered to the organization.',
  },
  {
    icon: 'ri-flow-chart',
    title: 'How the work was done',
    body: 'Which DMAIC phases, analyses and controls were used, and what the team changed.',
  },
  {
    icon: 'ri-line-chart-line',
    title: 'Measured results',
    body: 'Before-and-after figures from the organization\'s own data, with the time period they cover.',
  },
];

export default function CaseStudiesPage() {
  return (
    <div className="min-h-screen bg-white">
      <SEOHead
        title="SigmaSenseAI Case Studies"
        description="SigmaSenseAI case studies will be published here once results are measured and approved by the organizations involved."
        keywords="Six Sigma case studies, process improvement, DMAIC, healthcare analytics"
        canonicalPath="/case-studies"
        jsonLd={caseStudiesJsonLd}
      />
      <Navigation />

      {/* Hero */}
      <section className="relative pt-32 pb-16 overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-teal-50 via-white to-cyan-50"></div>
        <div className="relative max-w-3xl mx-auto px-6 text-center">
          <div className="inline-flex items-center space-x-2 bg-teal-100 text-teal-700 px-4 py-2 rounded-full text-sm font-semibold mb-6">
            <i className="ri-time-line" aria-hidden="true"></i>
            <span>Coming soon</span>
          </div>
          <h1 className="text-4xl sm:text-5xl font-bold text-gray-900 mb-6 leading-tight">Case studies</h1>
          <p className="text-xl text-gray-600 leading-relaxed">
            We are working with our first customers. Case studies will be published here once results are
            measured and approved by the organizations involved.
          </p>
        </div>
      </section>

      {/* What each case study will include */}
      <section className="py-16 bg-white">
        <div className="max-w-5xl mx-auto px-6">
          <h2 className="text-2xl font-semibold text-gray-900 text-center mb-10">What each case study will include</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {whatWeWillShare.map((item) => (
              <div key={item.title} className="rounded-2xl border border-gray-200 p-6">
                <div className="w-11 h-11 flex items-center justify-center rounded-xl bg-teal-50 mb-4">
                  <i className={`${item.icon} text-xl text-teal-600`} aria-hidden="true"></i>
                </div>
                <h3 className="text-lg font-semibold text-gray-900 mb-2">{item.title}</h3>
                <p className="text-gray-600 leading-relaxed">{item.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-20 bg-gray-50">
        <div className="max-w-3xl mx-auto px-6 text-center">
          <h2 className="text-3xl font-bold text-gray-900 mb-4">See it on your own process</h2>
          <p className="text-lg text-gray-600 mb-8 leading-relaxed">
            Start a trial with your data, or book a walkthrough and we will show you how the analysis works.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <Link
              to="/signup"
              className="whitespace-nowrap px-8 py-4 bg-gradient-to-r from-teal-600 to-cyan-600 text-white rounded-lg font-semibold hover:from-teal-700 hover:to-cyan-700 transition-all duration-200 shadow-lg cursor-pointer"
            >
              Start Free Trial
            </Link>
            <Link
              to="/#contact"
              className="whitespace-nowrap px-8 py-4 bg-white text-gray-900 rounded-lg font-semibold border-2 border-gray-300 hover:border-teal-600 hover:text-teal-600 transition-all duration-200 cursor-pointer"
            >
              Schedule a Demo
            </Link>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
}
