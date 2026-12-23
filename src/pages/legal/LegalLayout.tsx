// Shared layout for the privacy policy and terms. Both are drafts until a
// lawyer has reviewed them; the banner says so on the page.
import type { ReactNode } from 'react';
import Navigation from '../home/components/Navigation';
import Footer from '../home/components/Footer';
import SEOHead from '../../components/common/SEOHead';

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-10">
      <h2 className="text-xl font-semibold text-slate-900">{title}</h2>
      <div className="mt-3 space-y-3 text-[15px] leading-7 text-slate-700">{children}</div>
    </section>
  );
}

export default function LegalLayout({
  title,
  description,
  path,
  updated,
  children,
}: {
  title: string;
  description: string;
  path: string;
  updated: string;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen bg-white">
      <SEOHead title={`${title} | SigmaSenseAI`} description={description} canonicalPath={path} />
      <Navigation />
      <main className="mx-auto max-w-3xl px-4 pb-24 pt-32 sm:px-6">
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900" role="note">
          <strong>Draft for legal review.</strong> This page has not yet been reviewed by a lawyer. Text in [square brackets] is still to be confirmed.
        </div>
        <h1 className="mt-8 text-4xl font-semibold tracking-tight text-slate-900">{title}</h1>
        <p className="mt-2 text-sm text-slate-500">Last updated {updated}</p>
        {children}
      </main>
      <Footer />
    </div>
  );
}
