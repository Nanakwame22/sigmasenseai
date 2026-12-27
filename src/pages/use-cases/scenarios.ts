/**
 * Example scenarios for the Use Cases page.
 *
 * Each one follows a single made-up problem through the product, in the same
 * four steps. Every feature named here exists in the app (agents in
 * supabase/functions/run-agents, CPI checks, workspace pages). The hospitals,
 * plants and numbers are illustrations, not customer results: real results
 * belong on the Case Studies page.
 */

export interface ScenarioStep {
  title: string;
  text: string;
  /** Workspace pages or agents used in this step. */
  where: string[];
  detail: string;
}

export interface Scenario {
  /** Anchor id. The site navigation and footer link to these. */
  id: string;
  industry: string;
  icon: string;
  title: string;
  problem: string;
  metric: {
    name: string;
    unit: string;
    /** Readings so far, oldest first. */
    values: number[];
    /** Where the trend goes if nothing changes (drawn dashed). */
    projected?: number[];
    target: number;
    limit: number;
    /** 'upper' when a higher value is worse. */
    limitSide: 'upper' | 'lower';
    period: string;
  };
  /** What the agent files in the inbox in step 1. */
  notice: { agent: string; title: string; suggestion: string };
  steps: ScenarioStep[];
}

export const SCENARIOS: Scenario[] = [
  {
    id: 'healthcare',
    industry: 'Hospital quality',
    icon: 'ri-heart-pulse-line',
    title: 'Heart-failure readmissions are creeping up',
    problem:
      "A hospital's 30-day heart-failure readmission rate usually sits near 18%. The target is 15%, and above 20% the hospital is penalised. Over five weeks it has drifted up to 19.4%. That is still under the limit, so no alert has fired.",
    metric: {
      name: '30-day heart-failure readmissions',
      unit: '%',
      values: [17.8, 18.2, 17.9, 18.1, 18.6, 19.0, 19.4],
      projected: [19.8, 20.3],
      target: 15,
      limit: 20,
      limitSide: 'upper',
      period: 'Weekly',
    },
    notice: {
      agent: 'Early Warning',
      title: 'Readmissions are on course to cross 20%',
      suggestion: 'Suggested task: look into the rise in heart-failure readmissions',
    },
    steps: [
      {
        title: 'SigmaSense notices first',
        text: 'The Early Warning agent checks every metric each hour. It sees a steady rise, not noise, that will cross 20% within weeks if it continues, and files a notice with a suggested task.',
        where: ['AI Agents inbox', 'Action Tracker', 'CPI Command Center'],
        detail:
          'The check is statistical: a trend test, a test for a sustained shift, and control-chart rules. Nothing happens until someone approves the suggestion. Separately, the CPI readmission check counts high-risk patients so the care team can act on today’s patients, not only the trend. If the rate does cross 20%, an alert goes out by email or Slack.',
      },
      {
        title: 'Find the cause',
        text: 'The trend chart and benchmark comparison show how far off target the hospital is. Root Cause Analysis guides the team through likely causes, and Ask Sigma answers questions like “Which units had the most readmissions last month?”',
        where: ['Metrics', 'Benchmarking', 'Root Cause Analysis', 'Ask Sigma'],
        detail:
          'In this example the team finds two causes: discharge medicines aren’t reviewed with the patient, and many patients get no follow-up call in the first 48 hours. What-If Analysis estimates the effect of fixing each one before anything changes on the ward.',
      },
      {
        title: 'Fix it as a project',
        text: 'The team starts a DMAIC project from a template and works through Define, Measure, Analyze, Improve and Control. Each change becomes a task with an owner and a due date.',
        where: ['DMAIC Projects', 'Project Templates', 'Action Tracker'],
        detail:
          'The Project co-pilot agent notices when a phase is finished or stuck. The Follow-through agent flags overdue tasks, and when a task is marked done it checks whether the readmission rate actually moved, or says there isn’t enough data yet.',
      },
      {
        title: 'Make it stick',
        text: 'When the project reaches Control, the Sustain agent proposes a control plan: limits from recent data, how often to measure, what to do if the rate rises again, and six months of watching.',
        where: ['AI Agents inbox', 'DMAIC Projects', 'Audit Log'],
        detail:
          'Each week it compares recent results with the level the project reached. If the gain slips back by a meaningful, statistically tested amount, it proposes reopening the project. If six months pass with the gain intact, it says so. Every approval is recorded in the Audit Log.',
      },
    ],
  },
  {
    id: 'emergency-department',
    industry: 'Emergency department',
    icon: 'ri-first-aid-kit-line',
    title: 'Waits climb every evening',
    problem:
      'An emergency department aims to see patients within 30 minutes of arrival. Waiting time has started running long most evenings, and on busy nights it nears the 45-minute limit, when more people leave without being seen.',
    metric: {
      name: 'Average wait to see a clinician',
      unit: ' min',
      values: [28, 29, 31, 30, 33, 35, 37, 38],
      projected: [41, 44],
      target: 30,
      limit: 45,
      limitSide: 'upper',
      period: 'Daily',
    },
    notice: {
      agent: 'Early Warning',
      title: 'ED waits are on course to cross 45 minutes',
      suggestion: 'Suggested task: review evening triage staffing',
    },
    steps: [
      {
        title: 'SigmaSense notices first',
        text: 'The ED surge check watches patients in the department, people leaving without being seen, and waiting time. The Early Warning agent sees waits rising toward the limit and suggests a task before a bad night.',
        where: ['CPI Command Center', 'AI Agents inbox', 'Alerts'],
        detail:
          'If the wait does cross the limit, an alert goes to the people you choose by email or Slack. The Alert triage agent ranks open alerts so the urgent one isn’t lost among minor ones.',
      },
      {
        title: 'Find the cause',
        text: 'Anomaly Detection shows the long waits bunch between 6 and 10 pm. Root Cause Analysis points to triage staffing around shift change. Simulations test a staggered shift before anyone changes the rota.',
        where: ['Anomaly Detection', 'Root Cause Analysis', 'Simulations'],
        detail:
          'What-If Analysis compares options side by side, for example a staggered shift against an extra nurse at peak hours, so the team can pick the change with the most effect for the least disruption.',
      },
      {
        title: 'Fix it fast',
        text: 'The change is small, so the team runs a Kaizen event rather than a full project: a staggered evening shift and a rapid-triage nurse at peak hours. Tasks go into the Action Tracker.',
        where: ['Kaizen', 'Action Tracker', 'SOP Builder'],
        detail:
          'A hypothesis test then compares waits before and after the change, so the team knows the improvement is real and not just a quiet week. The new triage steps are written up as a standard procedure.',
      },
      {
        title: 'Make it stick',
        text: 'Control charts and the Early Warning agent keep watching evening waits. The Data steward agent warns if the ED feed stops, so nobody relies on stale numbers.',
        where: ['Control charts', 'AI Agents inbox', 'Dashboard'],
        detail:
          'The wait-time metric stays on the dashboard and in the daily or weekly digest email, so the department lead sees at a glance whether the change is holding.',
      },
    ],
  },
  {
    id: 'manufacturing',
    industry: 'Manufacturing quality',
    icon: 'ri-settings-5-line',
    title: 'A packaging line suddenly makes more defects',
    problem:
      'A packaging line usually runs at about 1.2% defective units, with an upper limit of 2.5%. One morning the rate jumps to 2.1%. It is still inside the limit, so a simple threshold would stay quiet, but it is unusual for this line.',
    metric: {
      name: 'Defective units',
      unit: '%',
      values: [1.2, 1.1, 1.3, 1.2, 1.1, 1.3, 1.2, 2.1, 2.0],
      target: 1,
      limit: 2.5,
      limitSide: 'upper',
      period: 'Daily',
    },
    notice: {
      agent: 'Early Warning',
      title: 'Defect rate is out of statistical control',
      suggestion: 'Suggested task: investigate the jump on the packaging line',
    },
    steps: [
      {
        title: 'SigmaSense notices first',
        text: 'The Early Warning agent checks each metric against its own control chart. A reading far outside the line’s normal range is flagged, even though the hard limit hasn’t been reached.',
        where: ['AI Agents inbox', 'Control charts'],
        detail:
          'This catches sudden jumps that a fixed threshold misses. The notice says which control-chart rule was broken and suggests a task to investigate.',
      },
      {
        title: 'Find the cause',
        text: 'Driver analysis shows which other measures moved with the defect rate, such as machine speed, material batch and shift. A fishbone and 5-whys session points to a new supplier’s packaging film.',
        where: ['Root Cause Analysis', 'Hypothesis Testing'],
        detail:
          'A hypothesis test compares defect rates on the old and new film, so the decision rests on evidence rather than a hunch.',
      },
      {
        title: 'Fix it as a project',
        text: 'A DMAIC project sets the fix: checks on incoming film and adjusted sealing settings. Each change is a task with an owner.',
        where: ['DMAIC Projects', 'Action Tracker'],
        detail:
          'The Follow-through agent chases overdue tasks and, once a task is done, checks whether the defect rate came back down.',
      },
      {
        title: 'Make it stick',
        text: 'The Sustain agent proposes a control plan with limits from recent data and a reaction plan, then watches the line for six months.',
        where: ['AI Agents inbox', 'Control charts'],
        detail:
          'If the defect rate drifts back up by a meaningful amount, it proposes reopening the project. It also flags plan items that have no owner or no reaction plan.',
      },
    ],
  },
  {
    id: 'supply-chain',
    industry: 'Supply chain',
    icon: 'ri-truck-line',
    title: 'On-time deliveries slip, and a data feed goes quiet',
    problem:
      'A distributor tracks on-time delivery across its suppliers, aiming for 95% with a lower limit of 90%. The overall figure is drifting down, and one supplier’s data feed stopped updating last week.',
    metric: {
      name: 'On-time delivery',
      unit: '%',
      values: [95.6, 95.2, 95.4, 94.6, 94.0, 93.2, 92.5],
      projected: [91.6, 90.7],
      target: 95,
      limit: 90,
      limitSide: 'lower',
      period: 'Weekly',
    },
    notice: {
      agent: 'Data steward',
      title: 'A supplier feed hasn’t updated in 8 days',
      suggestion: 'Suggested task: reconnect the supplier data feed',
    },
    steps: [
      {
        title: 'SigmaSense notices first',
        text: 'The Data steward agent flags the supplier feed that stopped updating, so the team fixes the gap before trusting the numbers. The Early Warning agent sees on-time delivery heading for its lower limit.',
        where: ['AI Agents inbox', 'ETL Pipelines', 'Data Integration'],
        detail:
          'Data arrives through file uploads, scheduled pipelines or the API. Each uploaded file gets an automatic quality check for missing values and odd rows.',
      },
      {
        title: 'Find the cause',
        text: 'KPI scorecards break the figure down by supplier and site. Anomaly Detection shows two suppliers account for most late orders, and forecasting shows where delivery is heading if nothing changes.',
        where: ['KPI Scorecards', 'Anomaly Detection', 'Advanced Forecasting'],
        detail:
          'Forecasts come with confidence bands, so the team can see how sure the projection is before acting on it.',
      },
      {
        title: 'Fix it as a project',
        text: 'A DMAIC project agrees new lead times and a weekly review with the two suppliers. What-If Analysis first compares options such as moving volume to a backup supplier.',
        where: ['DMAIC Projects', 'What-If Analysis', 'Action Tracker'],
        detail:
          'Tasks are shared with the people responsible, and the Follow-through agent flags anything that falls behind.',
      },
      {
        title: 'Make it stick',
        text: 'The Sustain agent sets up a control plan and checks each week whether on-time delivery holds. Leaders get the scorecards in the digest email.',
        where: ['AI Agents inbox', 'KPI Scorecards'],
        detail:
          'If delivery slips back, the agent proposes reopening the project instead of waiting for the next quarterly review to notice.',
      },
    ],
  },
];

/** Shorter notes for industries without a full scenario. Ids match the site navigation. */
export const ALSO_USED_FOR = [
  {
    id: 'financial',
    icon: 'ri-bank-line',
    industry: 'Financial services',
    text: 'Keep processing times and error rates steady with control charts and alerts. The audit log and role-based access support compliance reviews.',
  },
  {
    id: 'retail',
    icon: 'ri-store-2-line',
    industry: 'Retail',
    text: 'Forecast sales and demand, compare promotions or store layouts with A/B tests, and track store improvements with Kaizen and the Action Tracker.',
  },
  {
    id: 'technology',
    icon: 'ri-server-line',
    industry: 'Technology and SaaS',
    text: 'Watch latency and error rates on control charts, spot unusual behaviour early, and connect your tools with webhooks and API keys.',
  },
];
