/**
 * Example scenarios for the Use Cases page.
 *
 * Each one follows a single made-up problem through the product, in the same
 * four steps. Every feature named here exists in the app (agents in
 * supabase/functions/run-agents, CPI checks, workspace pages). The hospitals,
 * plants and numbers are illustrations, not customer results: real results
 * belong on the Case Studies page.
 */

export type CategoryId = 'healthcare' | 'manufacturing' | 'supply-chain' | 'financial' | 'retail' | 'technology' | 'service';

/** Display order of the groups on the page. */
export const CATEGORIES: { id: CategoryId; label: string; icon: string }[] = [
  { id: 'healthcare', label: 'Healthcare', icon: 'ri-heart-pulse-line' },
  { id: 'manufacturing', label: 'Manufacturing', icon: 'ri-settings-5-line' },
  { id: 'supply-chain', label: 'Supply chain', icon: 'ri-truck-line' },
  { id: 'financial', label: 'Financial services', icon: 'ri-bank-line' },
  { id: 'retail', label: 'Retail', icon: 'ri-store-2-line' },
  { id: 'technology', label: 'Technology', icon: 'ri-server-line' },
  { id: 'service', label: 'Customer service', icon: 'ri-customer-service-2-line' },
];

export interface ScenarioStep {
  title: string;
  text: string;
  /** Workspace pages or agents used in this step. */
  where: string[];
  detail: string;
}

export interface Scenario {
  /** Page address: /use-cases/<id>. */
  id: string;
  category: CategoryId;
  industry: string;
  icon: string;
  /** Describes the scenario's photo (public/use-cases/<id>-1200.webp). */
  photoAlt: string;
  title: string;
  /** One line shown before the scenario is opened. */
  summary: string;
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
    id: 'readmissions',
    category: 'healthcare',
    industry: 'Hospital quality',
    icon: 'ri-heart-pulse-line',
    photoAlt: 'A doctor talking with a patient sitting up in a hospital bed',
    title: 'Heart-failure readmissions are creeping up',
    summary: '30-day readmissions drift toward the penalty limit, and the app flags it weeks before the breach.',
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
    category: 'healthcare',
    industry: 'Emergency department',
    icon: 'ri-first-aid-kit-line',
    photoAlt: 'A patient resting in a hospital bed beside a monitor',
    title: 'Waits climb every evening',
    summary: 'Evening waits creep toward 45 minutes; a quick Kaizen fixes triage staffing at shift change.',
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
    id: 'packaging-defects',
    category: 'manufacturing',
    industry: 'Manufacturing quality',
    icon: 'ri-settings-5-line',
    photoAlt: 'Engineers working on a busy production line',
    title: 'A packaging line suddenly makes more defects',
    summary: "A sudden jump inside the limit is caught by control-chart rules and traced to a new supplier's film.",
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
    id: 'on-time-delivery',
    category: 'supply-chain',
    industry: 'Supply chain',
    icon: 'ri-truck-line',
    photoAlt: 'A white lorry driving along a road through green fields',
    title: 'On-time deliveries slip, and a data feed goes quiet',
    summary: "Delivery performance slides while one supplier's feed stops updating, so the numbers can't be trusted.",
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
  {
    id: 'infections',
    category: 'healthcare',
    industry: 'Infection prevention',
    icon: 'ri-shield-cross-line',
    photoAlt: 'A clinician in scrubs checking a monitor',
    title: 'Central-line infections rise in the ICU',
    summary: 'A run of high weeks is spotted as a sustained shift, traced to night-shift line care, and fixed with a standard bundle.',
    problem:
      'An intensive care unit tracks bloodstream infections from central lines per 1,000 line days. It normally sits near 0.9, with a target of 0.8 and a limit of 2.0. For the last three weeks it has been well above its usual level, though still under the limit.',
    metric: {
      name: 'Central-line infections per 1,000 line days',
      unit: '',
      values: [0.9, 0.8, 1.0, 0.9, 0.8, 1.3, 1.4, 1.6],
      target: 0.8,
      limit: 2,
      limitSide: 'upper',
      period: 'Weekly',
    },
    notice: {
      agent: 'Early Warning',
      title: 'Central-line infections show a sustained shift upward',
      suggestion: 'Suggested task: review line-care practice in the ICU',
    },
    steps: [
      {
        title: 'SigmaSense notices first',
        text: 'Several weeks in a row on the bad side of the usual level often comes before a breach. The Early Warning agent spots this sustained shift and suggests a review.',
        where: ['AI Agents inbox', 'Metrics'],
        detail:
          'Benchmark figures, typed in or pulled from a published data source through a pipeline, show how the unit compares with similar hospitals.',
      },
      {
        title: 'Find the cause',
        text: 'Root Cause Analysis guides a 5-whys review with the infection prevention team. Line-care checklist completion has dropped on night shifts since a staffing change.',
        where: ['Root Cause Analysis', 'Hypothesis Testing', 'Benchmarking'],
        detail:
          'A hypothesis test compares infection rates on day and night shifts, so the team targets the right shift instead of retraining everyone.',
      },
      {
        title: 'Fix it as a project',
        text: 'A DMAIC project brings in a standard line-care bundle and a night-shift champion. Each change becomes a task with an owner.',
        where: ['DMAIC Projects', 'SOP Builder', 'Action Tracker'],
        detail:
          'The bundle is written up as a standard procedure. The Follow-through agent chases overdue tasks and checks whether the rate falls once they are done.',
      },
      {
        title: 'Make it stick',
        text: 'The Sustain agent proposes a control plan for the infection rate and watches it for six months, proposing to reopen the project if the gain slips.',
        where: ['AI Agents inbox', 'Control charts', 'Audit Log'],
        detail:
          'Every approval and change is kept in the Audit Log, which helps with accreditation and infection-control reviews.',
      },
    ],
  },
  {
    id: 'lab-results',
    category: 'healthcare',
    industry: 'Laboratory',
    icon: 'ri-test-tube-line',
    photoAlt: 'Rows of blood sample tubes with colourful caps',
    title: 'Critical lab results wait too long to be seen',
    summary: 'Unacknowledged critical results are escalated after 30 minutes, and the cause turns out to be a shared inbox at handover.',
    problem:
      'A hospital aims to have 98% of critical lab results acknowledged by a clinician within 30 minutes, and treats anything under 95% as unsafe. The share has been slipping for a week.',
    metric: {
      name: 'Critical results acknowledged within 30 min',
      unit: '%',
      values: [98.6, 98.3, 98.5, 97.8, 97.2, 96.6, 96.1],
      projected: [95.5, 94.9],
      target: 98,
      limit: 95,
      limitSide: 'lower',
      period: 'Daily',
    },
    notice: {
      agent: 'Early Warning',
      title: 'Critical-result acknowledgement is on course to fall below 95%',
      suggestion: 'Suggested task: find where critical results are being missed',
    },
    steps: [
      {
        title: 'SigmaSense notices first',
        text: 'The CPI lab escalation check flags any critical result still unacknowledged after 30 minutes, so today’s patients are covered. The Early Warning agent sees the overall share sliding.',
        where: ['CPI Command Center', 'AI Agents inbox', 'Alerts'],
        detail:
          'Escalations and alerts go to the people you choose by email or Slack. The check can be paused and resumed from the CPI page.',
      },
      {
        title: 'Find the cause',
        text: 'Anomaly Detection shows the misses bunch at shift handover and at weekends. Root Cause Analysis finds results going to a shared inbox that nobody owns at handover.',
        where: ['Anomaly Detection', 'Root Cause Analysis', 'Ask Sigma'],
        detail:
          'Ask Sigma answers follow-up questions in plain English, such as “Which units had the most late acknowledgements this week?”',
      },
      {
        title: 'Fix it fast',
        text: 'A Kaizen event routes critical results to a named clinician, with a backup who is alerted if there is no response. Tasks go into the Action Tracker.',
        where: ['Kaizen', 'Action Tracker', 'SOP Builder'],
        detail:
          'The new routing and handover steps are written up as a standard procedure, so new staff follow the same process.',
      },
      {
        title: 'Make it stick',
        text: 'Control charts and the Early Warning agent keep watching the acknowledgement rate. The Data steward agent warns if the lab feed stops.',
        where: ['Control charts', 'AI Agents inbox', 'Dashboard'],
        detail:
          'The rate sits on the dashboard and in the digest email, so the lab manager sees each morning whether the change is holding.',
      },
    ],
  },
  {
    id: 'downtime',
    category: 'manufacturing',
    industry: 'Maintenance',
    icon: 'ri-tools-line',
    photoAlt: 'Workers in hard hats repairing large machinery',
    title: 'Unplanned downtime keeps creeping up',
    summary: 'Stoppages trend toward the weekly limit; driver analysis points to one machine and a new maintenance plan brings them down.',
    problem:
      'A bottling plant allows 4 hours of unplanned downtime a week, with a limit of 8. Over six weeks it has risen from about 4 to 6.4 hours.',
    metric: {
      name: 'Unplanned downtime per week',
      unit: ' h',
      values: [4.1, 3.8, 4.3, 4.9, 5.6, 6.4],
      projected: [7.1, 7.9],
      target: 4,
      limit: 8,
      limitSide: 'upper',
      period: 'Weekly',
    },
    notice: {
      agent: 'Early Warning',
      title: 'Unplanned downtime is on course to pass 8 hours a week',
      suggestion: 'Suggested task: find which stoppages are driving the rise',
    },
    steps: [
      {
        title: 'SigmaSense notices first',
        text: 'The Early Warning agent sees a steady rise that will pass the weekly limit within about two months and suggests a task to look into it.',
        where: ['AI Agents inbox', 'Action Tracker'],
        detail:
          'Downtime readings can come from a spreadsheet, a scheduled pipeline or the API, so the plant doesn’t need to change how it records stoppages.',
      },
      {
        title: 'Find the cause',
        text: 'Driver analysis shows downtime moving with one filler machine and with gaps in its maintenance. A 5-whys session finds the service interval was stretched to save time.',
        where: ['Root Cause Analysis', 'Anomaly Detection'],
        detail:
          'Anomaly Detection highlights the unusually long stoppages, so the team looks at those first.',
      },
      {
        title: 'Fix it as a project',
        text: 'A DMAIC project restores the service interval and adds a weekly check on the filler. Each change is a task with an owner.',
        where: ['DMAIC Projects', 'Action Tracker', 'SOP Builder'],
        detail:
          'The Project co-pilot agent notices when a phase is finished or stuck, and the Follow-through agent checks whether downtime fell once each task was done.',
      },
      {
        title: 'Make it stick',
        text: 'The Sustain agent proposes a control plan for weekly downtime and watches it for six months.',
        where: ['AI Agents inbox', 'Control charts'],
        detail:
          'If downtime drifts back up by a meaningful amount, it proposes reopening the project. It also flags plan items without an owner or a reaction plan.',
      },
    ],
  },
  {
    id: 'inventory',
    category: 'supply-chain',
    industry: 'Inventory',
    icon: 'ri-archive-stack-line',
    photoAlt: 'Long aisles of tall shelves in a warehouse',
    title: 'Fast-moving items keep running out',
    summary: 'Order fill rate slides as demand outgrows reorder points; forecasts and what-if analysis set new stock levels.',
    problem:
      'A wholesaler aims to fill 98% of order lines from stock, with a lower limit of 95%. Fill rate has dropped for five weeks running as fast-moving items run out.',
    metric: {
      name: 'Order lines filled from stock',
      unit: '%',
      values: [98.4, 98.2, 98.5, 97.8, 97.3, 96.6],
      projected: [96, 95.3],
      target: 98,
      limit: 95,
      limitSide: 'lower',
      period: 'Weekly',
    },
    notice: {
      agent: 'Early Warning',
      title: 'Fill rate is on course to fall below 95%',
      suggestion: 'Suggested task: review reorder points for fast-moving items',
    },
    steps: [
      {
        title: 'SigmaSense notices first',
        text: 'The Early Warning agent sees fill rate heading for its lower limit and suggests a review before customers start noticing.',
        where: ['AI Agents inbox', 'Alerts'],
        detail:
          'If fill rate does cross the limit, an alert goes out by email or Slack, and the Alert triage agent ranks it among other open alerts.',
      },
      {
        title: 'Find the cause',
        text: 'Advanced Forecasting shows demand for the top items rising faster than their reorder points assume. KPI scorecards show which warehouses are hit hardest.',
        where: ['Advanced Forecasting', 'KPI Scorecards', 'What-If Analysis'],
        detail:
          'What-If Analysis compares safety-stock levels against the cost of holding more stock, so the team can choose a sensible balance.',
      },
      {
        title: 'Fix it as a project',
        text: 'A DMAIC project resets reorder points for the top items and adds a monthly forecast review. Tasks are shared with the buyers responsible.',
        where: ['DMAIC Projects', 'Action Tracker'],
        detail:
          'The Follow-through agent flags tasks that fall behind and checks whether fill rate recovered once they were done.',
      },
      {
        title: 'Make it stick',
        text: 'The Sustain agent sets up a control plan for fill rate and checks each week that it holds. Leaders get the scorecards in the digest email.',
        where: ['AI Agents inbox', 'KPI Scorecards'],
        detail:
          'If fill rate slips back, the agent proposes reopening the project rather than waiting for the next stock review.',
      },
    ],
  },
  {
    id: 'loan-processing',
    category: 'financial',
    industry: 'Lending operations',
    icon: 'ri-bank-line',
    photoAlt: 'A woman reviewing paperwork at a bright office table',
    title: 'Loan applications take longer, and rework creeps in',
    summary: 'Processing time drifts toward the service limit; incomplete applications bouncing back turn out to be the cause.',
    problem:
      'A lender promises a decision within 3 working days and treats 5 as a breach of its service level. Average processing time has crept up to 4.2 days.',
    metric: {
      name: 'Average days to decision',
      unit: ' d',
      values: [3.1, 3.0, 3.2, 3.5, 3.8, 4.2],
      projected: [4.6, 5.1],
      target: 3,
      limit: 5,
      limitSide: 'upper',
      period: 'Weekly',
    },
    notice: {
      agent: 'Early Warning',
      title: 'Decision time is on course to pass 5 days',
      suggestion: 'Suggested task: find where applications are being held up',
    },
    steps: [
      {
        title: 'SigmaSense notices first',
        text: 'The Early Warning agent sees processing time heading for the service limit and suggests a task to investigate before customers are affected.',
        where: ['AI Agents inbox', 'Action Tracker'],
        detail:
          'Only people with the right role can see or change the data, and every change is recorded in the Audit Log.',
      },
      {
        title: 'Find the cause',
        text: 'KPI scorecards by branch show the delay is everywhere, not one team. Root Cause Analysis finds incomplete applications bouncing back for missing documents.',
        where: ['KPI Scorecards', 'Root Cause Analysis', 'Hypothesis Testing'],
        detail:
          'A hypothesis test compares processing times for applications with and without a document checklist, so the fix rests on evidence.',
      },
      {
        title: 'Fix it as a project',
        text: 'A DMAIC project adds a document checklist at the start and a same-day check for missing items. Each change is a task with an owner.',
        where: ['DMAIC Projects', 'SOP Builder', 'Action Tracker'],
        detail:
          'The checklist becomes a standard procedure, and the Follow-through agent confirms whether processing time fell once each task was done.',
      },
      {
        title: 'Make it stick',
        text: 'The Sustain agent proposes a control plan and watches processing time for six months. Control charts keep error rates steady too.',
        where: ['AI Agents inbox', 'Control charts', 'Audit Log'],
        detail:
          'The Audit Log and role-based access give compliance reviewers a clear record of who approved what and when.',
      },
    ],
  },
  {
    id: 'store-layout',
    category: 'retail',
    industry: 'Retail stores',
    icon: 'ri-store-2-line',
    photoAlt: 'A family shopping together in a grocery store',
    title: 'Sales conversion drops after a store layout change',
    summary: 'An A/B comparison of changed and unchanged stores proves the new layout is to blame before it rolls out everywhere.',
    problem:
      'A retailer moved to a new store layout in half of its stores. Since then, the share of visitors who buy has fallen from about 3.4% toward the 2.8% lower limit.',
    metric: {
      name: 'Visitors who buy',
      unit: '%',
      values: [3.4, 3.5, 3.4, 3.2, 3.1, 3.0, 2.9],
      projected: [2.8, 2.7],
      target: 3.5,
      limit: 2.8,
      limitSide: 'lower',
      period: 'Weekly',
    },
    notice: {
      agent: 'Early Warning',
      title: 'Conversion is on course to fall below 2.8%',
      suggestion: 'Suggested task: check whether the new layout is the cause',
    },
    steps: [
      {
        title: 'SigmaSense notices first',
        text: 'The Early Warning agent sees conversion sliding toward its lower limit and suggests checking the cause before the layout goes to every store.',
        where: ['AI Agents inbox', 'KPI Scorecards'],
        detail:
          'Scorecards by region and by store show where the drop is largest.',
      },
      {
        title: 'Find the cause',
        text: 'Anomaly Detection shows the drop started the week the new layout arrived. A hypothesis test comparing changed and unchanged stores confirms the layout is the cause.',
        where: ['Anomaly Detection', 'Hypothesis Testing', 'Root Cause Analysis'],
        detail:
          'This is a straightforward A/B comparison, so the team can be confident it isn’t just a seasonal dip.',
      },
      {
        title: 'Fix it fast',
        text: 'A Kaizen event moves the best-selling section back near the entrance in the changed stores. Tasks for each store go into the Action Tracker.',
        where: ['Kaizen', 'Action Tracker'],
        detail:
          'The Follow-through agent flags stores that haven’t finished their changes and checks whether conversion recovered where they have.',
      },
      {
        title: 'Make it stick',
        text: 'Forecasts of sales and conversion show the expected recovery, and control charts flag any store that drifts back down.',
        where: ['Advanced Forecasting', 'Control charts', 'Dashboard'],
        detail:
          'Regional managers get the figures in the digest email, so they don’t need to log in to check.',
      },
    ],
  },
  {
    id: 'release-errors',
    category: 'technology',
    industry: 'Software and IT',
    icon: 'ri-server-line',
    photoAlt: 'A software team working together around a computer screen',
    title: 'Error rate jumps after a release',
    summary: 'An hourly control-chart check catches the spike within the hour, and the team traces it to one endpoint in the new release.',
    problem:
      'A software company keeps its API error rate near 0.5%, with a limit of 2%. An hour after a release, errors jump to 1.4%. That is under the limit, but far outside the normal range.',
    metric: {
      name: 'API error rate',
      unit: '%',
      values: [0.4, 0.5, 0.4, 0.6, 0.5, 0.4, 1.4, 1.5],
      target: 0.5,
      limit: 2,
      limitSide: 'upper',
      period: 'Hourly',
    },
    notice: {
      agent: 'Early Warning',
      title: 'API error rate is out of statistical control',
      suggestion: 'Suggested task: check the latest release',
    },
    steps: [
      {
        title: 'SigmaSense notices first',
        text: 'Readings arrive each hour through the API. The Early Warning agent flags a point far outside the normal range, even though the hard limit hasn’t been reached.',
        where: ['AI Agents inbox', 'API & Webhooks', 'Alerts'],
        detail:
          'Webhooks can send events on to the team’s own tools, and alerts can go to a Slack channel.',
      },
      {
        title: 'Find the cause',
        text: 'Anomaly Detection pins the start to the release time. Root Cause Analysis narrows it to one endpoint that changed in the release.',
        where: ['Anomaly Detection', 'Root Cause Analysis', 'Ask Sigma'],
        detail:
          'Ask Sigma can answer questions like “When did the error rate start rising?” straight from the data.',
      },
      {
        title: 'Fix it',
        text: 'The team rolls back the change and adds a test for the failing case. Both are tasks with owners in the Action Tracker.',
        where: ['Action Tracker'],
        detail:
          'Once the tasks are done, the Follow-through agent checks that the error rate actually returned to normal.',
      },
      {
        title: 'Make it stick',
        text: 'Control charts keep watching the error rate and latency, so the next unusual release is caught just as quickly.',
        where: ['Control charts', 'AI Agents inbox', 'Dashboard'],
        detail:
          'The Data steward agent warns if the readings stop arriving, which can itself be a sign of an outage.',
      },
    ],
  },
  {
    id: 'customer-service',
    category: 'service',
    industry: 'Contact centre',
    icon: 'ri-customer-service-2-line',
    photoAlt: 'A smiling contact-centre agent wearing a headset',
    title: 'More callers hang up before they reach someone',
    summary: 'Abandoned calls rise toward the limit; simulations test a new rota before anyone changes shifts.',
    problem:
      'A contact centre aims to keep abandoned calls under 5%, with a limit of 8%. Over the last week the rate has risen to 6.8% and is still climbing.',
    metric: {
      name: 'Calls abandoned before answer',
      unit: '%',
      values: [5.1, 4.9, 5.3, 5.8, 6.3, 6.8],
      projected: [7.3, 7.9],
      target: 5,
      limit: 8,
      limitSide: 'upper',
      period: 'Daily',
    },
    notice: {
      agent: 'Early Warning',
      title: 'Abandoned calls are on course to pass 8%',
      suggestion: 'Suggested task: review staffing at peak times',
    },
    steps: [
      {
        title: 'SigmaSense notices first',
        text: 'The Early Warning agent sees abandoned calls heading for the limit within two weeks and suggests a review of peak-time staffing.',
        where: ['AI Agents inbox', 'Action Tracker'],
        detail:
          'If the rate does cross 8%, an alert goes to the team lead by email or Slack.',
      },
      {
        title: 'Find the cause',
        text: 'Anomaly Detection shows the problem is worst on Monday mornings. Root Cause Analysis links it to a new product launch driving extra calls.',
        where: ['Anomaly Detection', 'Root Cause Analysis', 'Simulations'],
        detail:
          'Simulations and What-If Analysis test a revised rota and a callback option before anyone changes shifts.',
      },
      {
        title: 'Fix it fast',
        text: 'A Kaizen event adds two agents on Monday mornings and offers callers a callback. Tasks go into the Action Tracker.',
        where: ['Kaizen', 'Action Tracker', 'SOP Builder'],
        detail:
          'The callback process is written up as a standard procedure so every shift handles it the same way.',
      },
      {
        title: 'Make it stick',
        text: 'Control charts and the Early Warning agent keep watching abandoned calls, and the Follow-through agent checks the changes worked.',
        where: ['Control charts', 'AI Agents inbox', 'Dashboard'],
        detail:
          'The rate appears on the dashboard and in the daily digest email for the contact centre manager.',
      },
    ],
  },
];

/**
 * The page used to hold every scenario, with links like /use-cases#healthcare.
 * Those old anchors map to the scenario pages here.
 */
export const LEGACY_ANCHORS: Record<string, string> = {
  healthcare: 'readmissions',
  manufacturing: 'packaging-defects',
  'supply-chain': 'on-time-delivery',
  financial: 'loan-processing',
  retail: 'store-layout',
  technology: 'release-errors',
};
