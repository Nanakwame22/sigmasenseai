// DRAFT privacy policy, written from what the product actually does
// (services listed are the ones the code calls). Needs legal review.
import { Link } from 'react-router-dom';
import LegalLayout, { LegalSection } from './LegalLayout';

const SERVICES: Array<[string, string, string]> = [
  ['Supabase', 'Database, sign-in, file storage and server functions', 'United States (us-east-1)'],
  ['Vercel', 'Hosts the website and app', 'United States and global edge network'],
  ['Google', 'Sign-in, only if you choose "Continue with Google"', 'United States and global'],
  ['Stripe', 'Payments and invoices; card details go to Stripe, not to us', 'United States and global'],
  ['Resend', 'Alert emails and daily or weekly summaries', 'United States'],
  ['Twilio', 'Text-message alerts, only if your workspace turns them on', 'United States'],
  ['OpenAI', 'AI features: explaining alerts, answering questions about your data and investigating alerts. Receives metric names, numbers, dates and alert, project or action titles, not patient records', 'United States'],
];

export default function PrivacyPage() {
  return (
    <LegalLayout
      title="Privacy policy"
      description="How SigmaSenseAI collects, uses and protects information."
      path="/privacy"
      updated="24 December 2026"
    >
      <p className="mt-6 text-[15px] leading-7 text-slate-700">
        This policy explains what information [Company legal name] (&ldquo;SigmaSense&rdquo;, &ldquo;we&rdquo;) collects when you use
        sigmasenseai.com and the SigmaSense app, what we do with it, and the choices you have.
      </p>

      <LegalSection title="What we collect">
        <p><strong>Account details.</strong> Your name, email address, organization and role, and a password (stored only as a secure hash by our sign-in provider). If you sign in with Google we receive your name and email from Google.</p>
        <p><strong>Workspace data.</strong> Everything your organization puts into SigmaSense: metrics and their readings, alerts, improvement projects, files you upload, notes and settings. Your organization controls this data; we process it to provide the service.</p>
        <p><strong>Usage and security records.</strong> Sign-in times, actions recorded in your workspace's audit log, and technical logs (such as IP address and browser) kept to run and secure the service.</p>
        <p><strong>Billing details.</strong> Your plan and invoices. Card details are entered on Stripe and never reach our servers.</p>
        <p><strong>Contact and demo requests.</strong> If you fill in the contact or book-a-demo form on our website, we store what you enter (such as your name, work email, company and message) to reply to you.</p>
        <p>The website uses no advertising or analytics trackers. The app stores your sign-in session in your browser so you stay signed in; sessions end after 15 minutes without activity.</p>
      </LegalSection>

      <LegalSection title="Patient information">
        <p>[To be confirmed: during pilots SigmaSense is intended for aggregate operational metrics, such as wait times, counts and rates, not information that identifies patients. Do not upload patient-identifiable information unless your organization has a signed Business Associate Agreement with us.]</p>
      </LegalSection>

      <LegalSection title="How we use information">
        <ul className="list-disc space-y-1 pl-5">
          <li>To provide the service: store your data, run the checks and analyses you see, and send the alerts and summaries you ask for.</li>
          <li>To secure accounts, prevent misuse and fix problems.</li>
          <li>To bill your organization and send account messages, such as invoices and changes to these terms.</li>
        </ul>
        <p>We do not sell personal information, and we do not use your workspace data to train AI models.</p>
        <p>
          <strong>AI features.</strong> When someone in your workspace asks SigmaSense to explain an alert, answer a question or investigate an
          alert, our server sends the relevant metric names, numbers, dates and alert, project or action titles to OpenAI and shows the answer,
          marked as AI-generated. An investigation can propose actions, such as creating an action item; nothing is changed until a member of
          your workspace approves it. We ask
          OpenAI not to store these requests as application state. [To be confirmed with counsel: OpenAI's retention for abuse monitoring and
          its commitment not to train on API data.] AI answers are decision support and can be wrong; check them before acting. Workspace admins can
          turn AI off, set a daily limit, and choose whether new high-severity alerts are investigated automatically, in Organization settings.
        </p>
      </LegalSection>

      <LegalSection title="Services that process information for us">
        <p>We use these providers to run SigmaSense. Each receives only what it needs for its task.</p>
        <div className="overflow-x-auto">
          <table className="mt-2 w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-slate-500">
              <tr><th className="py-2 pr-4 font-medium">Provider</th><th className="py-2 pr-4 font-medium">What it does</th><th className="py-2 font-medium">Where</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {SERVICES.map(([name, what, where]) => (
                <tr key={name}><td className="py-2 pr-4 font-medium text-slate-900">{name}</td><td className="py-2 pr-4">{what}</td><td className="py-2">{where}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          Some features send data to services your organization chooses and sets up itself: Slack (alert messages), webhooks (event data sent to
          addresses you enter), and Oracle Health (if you connect it). Those services' own terms apply.
        </p>
      </LegalSection>

      <LegalSection title="How we protect information">
        <p>
          Each organization's data is separated at the database level, so members can only reach their own organization's records. Data is encrypted in
          transit and at rest, sensitive patient fields can be encrypted individually, API keys are stored only as fingerprints, and access to sensitive
          fields is logged. No system is perfectly secure; if a breach affects your information we will tell you [within the period required by law].
        </p>
      </LegalSection>

      <LegalSection title="How long we keep information">
        <p>We keep workspace data while your organization's account is open. After an account closes we delete or anonymize it within [30 days], unless the law requires us to keep it longer. Backups roll off within [an additional period].</p>
      </LegalSection>

      <LegalSection title="Your choices and rights">
        <p>You can update your profile in the app. Organization admins can export metrics and project data from the app (CSV, PDF or Excel) and can ask us to delete the workspace. Depending on where you live, you may have rights to access, correct, delete or move your personal information, or to object to how it is used. To use them, contact us at [privacy contact email]; we will answer within [30 days].</p>
      </LegalSection>

      <LegalSection title="Changes and contact">
        <p>If we change this policy we will update the date above and tell account admins about significant changes before they take effect.</p>
        <p>[Company legal name], [postal address]. Email: [privacy contact email]. See also our <Link to="/terms" className="text-cyan-700 underline">terms of service</Link>.</p>
      </LegalSection>
    </LegalLayout>
  );
}
