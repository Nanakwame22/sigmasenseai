// DRAFT terms of service. Needs legal review; bracketed text is to confirm.
import { Link } from 'react-router-dom';
import LegalLayout, { LegalSection } from './LegalLayout';

export default function TermsPage() {
  return (
    <LegalLayout
      title="Terms of service"
      description="The terms for using SigmaSenseAI."
      path="/terms"
      updated="23 December 2026"
    >
      <p className="mt-6 text-[15px] leading-7 text-slate-700">
        These terms are an agreement between [Company legal name] (&ldquo;SigmaSense&rdquo;, &ldquo;we&rdquo;) and the organization that creates a
        SigmaSense workspace (&ldquo;you&rdquo;). By creating an account or using the service you agree to them on behalf of your organization.
      </p>

      <LegalSection title="The service">
        <p>
          SigmaSense is software for monitoring operational metrics and running process-improvement work. It analyzes the data you provide and raises
          alerts, forecasts and suggestions. These are decision support for your team. They are not medical advice, and you remain responsible for
          clinical and operational decisions.
        </p>
      </LegalSection>

      <LegalSection title="Your account">
        <ul className="list-disc space-y-1 pl-5">
          <li>Keep sign-in details and API keys secure, and tell us promptly about any unauthorized use.</li>
          <li>Admins decide who joins the workspace and what they can do, and are responsible for their members' use.</li>
          <li>You must be authorized by your organization to accept these terms.</li>
        </ul>
      </LegalSection>

      <LegalSection title="Your data">
        <p>
          You own the data you put into SigmaSense. You give us permission to store and process it only to provide, secure and support the service, as
          described in our <Link to="/privacy" className="text-cyan-700 underline">privacy policy</Link>. You are responsible for having the right to
          share the data with us.
        </p>
        <p>
          [To be confirmed: you will not upload information that identifies patients (protected health information) unless a signed Business Associate
          Agreement between your organization and SigmaSense is in place.]
        </p>
      </LegalSection>

      <LegalSection title="Acceptable use">
        <p>Do not use SigmaSense to break the law, to access other organizations' data, to probe or disrupt the service, to send malicious data or software, or to resell the service without our written agreement.</p>
      </LegalSection>

      <LegalSection title="Plans, trial and payment">
        <p>
          New workspaces get a 14-day free trial without a card. Paid plans are billed in advance, monthly or yearly, through Stripe, at the prices shown
          when you subscribe. You can cancel at any time; access continues until the end of the paid period. [Refund policy to be confirmed.] If payment
          fails or a trial ends without a plan, the workspace becomes read-only until a plan is active.
        </p>
      </LegalSection>

      <LegalSection title="Availability and changes">
        <p>We work to keep SigmaSense available but do not guarantee uninterrupted service [unless a separate service-level agreement says otherwise]. We may improve or change features; we will tell admins in advance about changes that remove significant features.</p>
      </LegalSection>

      <LegalSection title="Ending the agreement">
        <p>You can close your workspace at any time. We may suspend or close an account that breaks these terms, after notice where possible. After closing, you can export your data for [30 days], after which it is deleted as described in the privacy policy.</p>
      </LegalSection>

      <LegalSection title="Warranties and liability">
        <p>
          [To be drafted by counsel: disclaimer of implied warranties; limits of liability, for example to the fees paid in the previous 12 months;
          exclusion of indirect damages; indemnities.]
        </p>
      </LegalSection>

      <LegalSection title="General">
        <p>These terms are governed by the laws of [jurisdiction]. If we change them we will update the date above and give admins at least [30 days'] notice of significant changes. Questions: [contact email], [postal address].</p>
      </LegalSection>
    </LegalLayout>
  );
}
