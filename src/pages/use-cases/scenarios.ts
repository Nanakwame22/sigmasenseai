/**
 * Example scenarios for the Use Cases page.
 *
 * Each one follows a single made-up problem through the product, in the same
 * four steps. Every feature named here exists in the app (agents in
 * supabase/functions/run-agents, CPI checks, workspace pages). The hospitals,
 * plants and numbers are illustrations, not customer results: real results
 * belong on the Case Studies page.
 */

export type CategoryId =
  | 'healthcare'
  | 'manufacturing'
  | 'supply-chain'
  | 'financial'
  | 'retail'
  | 'technology'
  | 'service'
  | 'public'
  | 'energy';

/** Display order of the groups on the page. */
export const CATEGORIES: { id: CategoryId; label: string; icon: string }[] = [
  { id: 'healthcare', label: 'Healthcare', icon: 'ri-heart-pulse-line' },
  { id: 'manufacturing', label: 'Manufacturing', icon: 'ri-settings-5-line' },
  { id: 'supply-chain', label: 'Supply chain', icon: 'ri-truck-line' },
  { id: 'financial', label: 'Financial services', icon: 'ri-bank-line' },
  { id: 'retail', label: 'Retail', icon: 'ri-store-2-line' },
  { id: 'technology', label: 'Technology', icon: 'ri-server-line' },
  { id: 'service', label: 'Customer service', icon: 'ri-customer-service-2-line' },
  { id: 'public', label: 'Public sector', icon: 'ri-government-line' },
  { id: 'energy', label: 'Energy and utilities', icon: 'ri-flashlight-line' },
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
    id: 'surgery-starts',
    category: 'healthcare',
    industry: 'Operating theatres',
    icon: 'ri-surgical-mask-line',
    photoAlt: 'Four surgeons in blue scrubs operating under bright theatre lights',
    title: 'First operations of the day keep starting late',
    summary: 'On-time first starts slip below the limit; a fishbone session and a new checklist get theatres back on schedule.',
    problem:
      'A hospital aims to start 85% of first operations of the day on time, and treats anything under 70% as a problem. Over six weeks the rate has slipped from 82% to 72%, and late starts push every later case back.',
    metric: {
      name: 'First operations starting on time',
      unit: '%',
      values: [82, 81, 79, 78, 76, 74, 72],
      projected: [70, 68],
      target: 85,
      limit: 70,
      limitSide: 'lower',
      period: 'Weekly',
    },
    notice: {
      agent: 'Early Warning',
      title: 'On-time first starts are on course to fall below 70%',
      suggestion: 'Suggested task: find out why first operations start late',
    },
    steps: [
      {
        title: 'SigmaSense notices first',
        text: 'The Early Warning agent sees a steady fall, not a bad week, and suggests a task before the rate drops below 70%.',
        where: ['AI Agents inbox', 'KPI Scorecards', 'Action Tracker'],
        detail:
          'A scorecard for each theatre shows which ones are slipping most, so the team knows where to look first.',
      },
      {
        title: 'Find the cause',
        text: 'The team runs a fishbone session in Root Cause Analysis. Patients arriving late from the ward and missing consent forms come out as the two biggest causes.',
        where: ['Root Cause Analysis', 'Hypothesis Testing', 'Ask Sigma'],
        detail:
          'A hypothesis test compares days with and without a pre-op phone call the evening before, and shows the calls make a real difference, not a chance one.',
      },
      {
        title: 'Fix it fast',
        text: 'A Kaizen event adds an evening phone call to each patient and a consent check the day before. Each change is a task with an owner.',
        where: ['Kaizen', 'Action Tracker', 'SOP Builder'],
        detail:
          'The new pre-op checklist is written up in the SOP Builder so every ward follows the same steps.',
      },
      {
        title: 'Make it stick',
        text: 'The Sustain agent proposes a control plan and watches on-time starts for six months. The Follow-through agent checks the checklist really moved the rate.',
        where: ['AI Agents inbox', 'Control charts', 'Dashboard'],
        detail:
          'Theatre managers see the rate on the dashboard and in the digest email each morning.',
      },
    ],
  },
  {
    id: 'patient-falls',
    category: 'healthcare',
    industry: 'Nursing quality',
    icon: 'ri-wheelchair-line',
    photoAlt: 'A nurse in green scrubs smiling with an elderly patient',
    title: 'Patient falls on the wards are rising',
    summary: 'Falls per 1,000 patient days climb toward the limit; the team finds the riskiest hours and changes rounding.',
    problem:
      'A hospital keeps inpatient falls near 2.5 per 1,000 patient days, with a limit of 4. Over two months the rate has crept up to 3.4, mostly among older patients at night.',
    metric: {
      name: 'Falls per 1,000 patient days',
      unit: '',
      values: [2.4, 2.6, 2.5, 2.8, 3.0, 3.1, 3.4],
      projected: [3.7, 4.0],
      target: 2.5,
      limit: 4,
      limitSide: 'upper',
      period: 'Monthly by week',
    },
    notice: {
      agent: 'Early Warning',
      title: 'Falls are on course to reach 4 per 1,000 patient days',
      suggestion: 'Suggested task: review falls by ward and time of day',
    },
    steps: [
      {
        title: 'SigmaSense notices first',
        text: 'The Early Warning agent flags a sustained rise and suggests a review before the rate reaches its limit.',
        where: ['AI Agents inbox', 'Metrics', 'Action Tracker'],
        detail:
          'Because falls are rare events, the agent waits for a real trend rather than reacting to a single bad week.',
      },
      {
        title: 'Find the cause',
        text: 'Anomaly Detection shows most falls happen between midnight and 6am. Root Cause Analysis links them to patients getting up alone to use the bathroom.',
        where: ['Anomaly Detection', 'Root Cause Analysis', 'Classification Models'],
        detail:
          'A classification model can be trained on past records to flag patients who look like those who fell. The team reviews its accuracy before relying on it.',
      },
      {
        title: 'Fix it as a project',
        text: 'A DMAIC project brings in hourly night rounding and bed alarms for high-risk patients, with tasks and owners for each ward.',
        where: ['DMAIC Projects', 'Action Tracker', 'SOP Builder'],
        detail:
          'The Project co-pilot agent notices when a phase is done or stuck, and the rounding routine is written up as a standard procedure.',
      },
      {
        title: 'Make it stick',
        text: 'The Sustain agent watches the falls rate for six months and proposes reopening the project if it slips back.',
        where: ['AI Agents inbox', 'Control charts', 'Audit Log'],
        detail:
          'Every approval and change is recorded in the Audit Log, ready for the next quality review.',
      },
    ],
  },
  {
    id: 'sepsis-bundle',
    category: 'healthcare',
    industry: 'Acute care',
    icon: 'ri-syringe-line',
    photoAlt: 'A patient’s hand with an IV line taped in place',
    title: 'Sepsis patients wait longer for antibiotics',
    summary: 'Fewer sepsis patients get antibiotics within the hour; the team finds where minutes are lost and fixes the handoff.',
    problem:
      'A hospital aims to give 90% of patients with suspected sepsis their first antibiotics within one hour, and treats anything under 75% as unsafe. Over two months the rate has slipped from 88% to 79%.',
    metric: {
      name: 'Sepsis patients given antibiotics within 1 hour',
      unit: '%',
      values: [88, 87, 86, 84, 83, 81, 79],
      projected: [77, 75],
      target: 90,
      limit: 75,
      limitSide: 'lower',
      period: 'Weekly',
    },
    notice: {
      agent: 'Early Warning',
      title: 'Antibiotics within the hour are on course to fall below 75%',
      suggestion: 'Suggested task: find where time is lost before the first dose',
    },
    steps: [
      {
        title: 'SigmaSense notices first',
        text: 'The Early Warning agent sees a steady decline over eight weeks and suggests a task while the rate is still above the unsafe line.',
        where: ['AI Agents inbox', 'Metrics', 'Action Tracker'],
        detail:
          'If the rate does fall below 75%, an alert goes to the sepsis lead by email or Slack.',
      },
      {
        title: 'Find the cause',
        text: 'Root Cause Analysis maps each step from triage to first dose. Most time is lost waiting for antibiotics to arrive from pharmacy, and on wards rather than in the emergency department.',
        where: ['Root Cause Analysis', 'Anomaly Detection', 'Hypothesis Testing'],
        detail:
          'A hypothesis test confirms ward patients wait longer than emergency patients, so the fix targets the wards first.',
      },
      {
        title: 'Fix it as a project',
        text: 'A DMAIC project puts first-dose antibiotics in ward stock cupboards and adds a sepsis alert to the nursing handover. Each change is a task with an owner.',
        where: ['DMAIC Projects', 'Action Tracker', 'SOP Builder'],
        detail:
          'The sepsis pathway is written up in the SOP Builder so every ward follows the same steps.',
      },
      {
        title: 'Make it stick',
        text: 'The Sustain agent proposes a control plan and watches the rate for six months. The Follow-through agent checks each change moved the rate.',
        where: ['AI Agents inbox', 'Control charts', 'Audit Log'],
        detail:
          'The Audit Log keeps a record of each change for the hospital’s sepsis audit.',
      },
    ],
  },
  {
    id: 'discharge-before-noon',
    category: 'healthcare',
    industry: 'Patient flow',
    icon: 'ri-hotel-bed-line',
    photoAlt: 'A patient sitting in a wheelchair in a hospital corridor',
    title: 'Fewer patients go home before noon',
    summary: 'Late discharges leave the emergency department waiting for beds; a daily board round brings discharges forward.',
    problem:
      'A hospital aims to send 35% of patients home before noon, so beds are free for the afternoon rush. The share has fallen from 34% to 25%, and below 20% the emergency department backs up most days.',
    metric: {
      name: 'Patients discharged before noon',
      unit: '%',
      values: [34, 33, 31, 30, 28, 27, 25],
      projected: [23, 21],
      target: 35,
      limit: 20,
      limitSide: 'lower',
      period: 'Weekly',
    },
    notice: {
      agent: 'Early Warning',
      title: 'Discharges before noon are on course to fall below 20%',
      suggestion: 'Suggested task: find what holds discharges until the afternoon',
    },
    steps: [
      {
        title: 'SigmaSense notices first',
        text: 'The Early Warning agent sees discharges sliding later each week and suggests a task before the emergency department feels it every day.',
        where: ['AI Agents inbox', 'KPI Scorecards', 'Action Tracker'],
        detail:
          'Scorecards by ward show which wards discharge latest, so the team knows where to start.',
      },
      {
        title: 'Find the cause',
        text: 'Root Cause Analysis shows most patients are medically ready by mid-morning but wait for medicines to take home and for transport.',
        where: ['Root Cause Analysis', 'Ask Sigma', 'Simulations'],
        detail:
          'Simulations show how many more beds would be free by 2pm if take-home medicines were ready the night before.',
      },
      {
        title: 'Fix it fast',
        text: 'A Kaizen event adds a 9am board round on every ward, orders take-home medicines the day before, and books transport earlier.',
        where: ['Kaizen', 'Action Tracker', 'SOP Builder'],
        detail:
          'The board round is written up as a standard procedure so it happens the same way at weekends.',
      },
      {
        title: 'Make it stick',
        text: 'Control charts track discharges before noon for each ward, and the Follow-through agent checks the changes worked.',
        where: ['Control charts', 'AI Agents inbox', 'Dashboard'],
        detail:
          'Bed managers see the morning discharge count on the dashboard and in the daily digest email.',
      },
    ],
  },
  {
    id: 'medication-errors',
    category: 'healthcare',
    industry: 'Medication safety',
    icon: 'ri-medicine-bottle-line',
    photoAlt: 'A nurse preparing medicines on a tray in a hospital room',
    title: 'Medication errors on the wards are rising',
    summary: 'Reported errors per 1,000 doses climb; clustering shows most happen during interrupted drug rounds.',
    problem:
      'A hospital keeps medication errors near 1 per 1,000 doses given, with a limit of 3. Over two months the reported rate has doubled to 2.0, mostly wrong times and missed doses.',
    metric: {
      name: 'Medication errors per 1,000 doses',
      unit: '',
      values: [1.1, 1.2, 1.1, 1.4, 1.6, 1.8, 2.0],
      projected: [2.3, 2.6],
      target: 1,
      limit: 3,
      limitSide: 'upper',
      period: 'Weekly',
    },
    notice: {
      agent: 'Early Warning',
      title: 'Medication errors are on course to reach 3 per 1,000 doses',
      suggestion: 'Suggested task: look at errors by ward, time and type',
    },
    steps: [
      {
        title: 'SigmaSense notices first',
        text: 'The Early Warning agent sees a sustained rise rather than one bad week, and suggests a review before any patient is harmed.',
        where: ['AI Agents inbox', 'Metrics', 'Action Tracker'],
        detail:
          'Errors are reported one at a time, so a steady rise is easy to miss without someone watching the rate.',
      },
      {
        title: 'Find the cause',
        text: 'Clustering groups the error reports and shows most happen during the 8am and 10pm drug rounds, when nurses are interrupted. Root Cause Analysis confirms it.',
        where: ['Clustering', 'Root Cause Analysis', 'Ask Sigma'],
        detail:
          'Ask Sigma answers questions like “Which wards reported the most missed doses last month?” straight from the data.',
      },
      {
        title: 'Fix it as a project',
        text: 'A DMAIC project brings in “do not disturb” tabards for nurses on drug rounds and a second check for high-risk medicines.',
        where: ['DMAIC Projects', 'Action Tracker', 'SOP Builder'],
        detail:
          'The Project co-pilot agent notices when a phase is done or stuck, and the new drug round is written up as a standard procedure.',
      },
      {
        title: 'Make it stick',
        text: 'The Sustain agent watches the error rate for six months, and the Audit Log records every approval for the medicines safety committee.',
        where: ['AI Agents inbox', 'Control charts', 'Audit Log'],
        detail:
          'If the rate slips back by a tested amount, the agent proposes reopening the project.',
      },
    ],
  },
  {
    id: 'clinic-no-shows',
    category: 'healthcare',
    industry: 'Outpatient clinics',
    icon: 'ri-calendar-close-line',
    photoAlt: 'A doctor talking with a mother and child in a clinic room',
    title: 'More patients miss their clinic appointments',
    summary: 'Missed appointments climb toward the limit; a model flags who is likely to miss, and staff call them first.',
    problem:
      'A hospital’s outpatient clinics expect about 8% of patients to miss their appointment, with a limit of 14%. The rate has risen to 11.8%, wasting clinic time while waiting lists grow.',
    metric: {
      name: 'Outpatient appointments missed',
      unit: '%',
      values: [8.2, 8.5, 8.9, 9.6, 10.4, 11.1, 11.8],
      projected: [12.6, 13.5],
      target: 8,
      limit: 14,
      limitSide: 'upper',
      period: 'Weekly',
    },
    notice: {
      agent: 'Early Warning',
      title: 'Missed appointments are on course to pass 14%',
      suggestion: 'Suggested task: find which appointments are most often missed',
    },
    steps: [
      {
        title: 'SigmaSense notices first',
        text: 'The Early Warning agent sees the rate rising week after week and suggests a task before clinics lose more time.',
        where: ['AI Agents inbox', 'KPI Scorecards'],
        detail:
          'Scorecards by clinic and by day of week show where most appointments are missed.',
      },
      {
        title: 'Find the cause',
        text: 'Root Cause Analysis shows most missed appointments were booked more than six weeks ahead, and many letters went to old addresses.',
        where: ['Root Cause Analysis', 'Classification Models', 'Data Quality'],
        detail:
          'A classification model trained on past appointments flags those most likely to be missed. Data Quality checks catch out-of-date contact details.',
      },
      {
        title: 'Fix it fast',
        text: 'A Kaizen event has clinic staff phone the patients flagged as likely to miss, three days ahead, and offer the slot to someone else if they can’t come.',
        where: ['Kaizen', 'Automation Rules', 'Action Tracker'],
        detail:
          'An automation rule creates the daily call list as a task, so nobody has to build it by hand.',
      },
      {
        title: 'Make it stick',
        text: 'Forecasts show the expected rate for each clinic, and control charts flag any clinic that drifts back up.',
        where: ['Advanced Forecasting', 'Control charts', 'Dashboard'],
        detail:
          'Clinic managers get the figures in the weekly digest email.',
      },
    ],
  },
  {
    id: 'claim-denials',
    category: 'healthcare',
    industry: 'Revenue cycle',
    icon: 'ri-file-warning-line',
    photoAlt: 'A stethoscope resting on a calculator',
    title: 'More insurance claims are denied the first time',
    summary: 'First-pass denials climb toward the limit; Data Quality checks catch missing details before claims go out.',
    problem:
      'A hospital group aims to have fewer than 5% of insurance claims denied when first submitted, with a limit of 10%. The denial rate has risen to 8.9%, and each denied claim has to be fixed and sent again.',
    metric: {
      name: 'Claims denied on first submission',
      unit: '%',
      values: [6.1, 6.4, 6.3, 7.0, 7.6, 8.3, 8.9],
      projected: [9.6, 10.4],
      target: 5,
      limit: 10,
      limitSide: 'upper',
      period: 'Weekly',
    },
    notice: {
      agent: 'Early Warning',
      title: 'Claim denials are on course to pass 10%',
      suggestion: 'Suggested task: group denials by reason and payer',
    },
    steps: [
      {
        title: 'SigmaSense notices first',
        text: 'The Early Warning agent spots the steady rise and suggests a task before cash flow is hit.',
        where: ['AI Agents inbox', 'KPI Scorecards', 'Action Tracker'],
        detail:
          'Scorecards by payer and by service line show the rise is concentrated in two insurers.',
      },
      {
        title: 'Find the cause',
        text: 'Clustering groups denial reasons and shows most are for missing prior authorisation and wrong patient details. Root Cause Analysis traces both to registration.',
        where: ['Clustering', 'Root Cause Analysis', 'Ask Sigma'],
        detail:
          'Ask Sigma answers questions like “Which payer denied the most claims for missing authorisation last month?”',
      },
      {
        title: 'Fix it',
        text: 'Data Quality checks now flag claims with missing details before they are sent, and an automation rule creates a task for each one.',
        where: ['Data Quality', 'Automation Rules', 'SOP Builder'],
        detail:
          'The registration checklist is updated in the SOP Builder so front-desk staff capture the right details first time.',
      },
      {
        title: 'Make it stick',
        text: 'Control charts track denials by payer, and the Follow-through agent checks the new checks brought the rate down.',
        where: ['Control charts', 'AI Agents inbox', 'Dashboard'],
        detail:
          'The finance team sees denials and days in accounts receivable on the same dashboard.',
      },
    ],
  },
  {
    id: 'radiology-turnaround',
    category: 'healthcare',
    industry: 'Radiology',
    icon: 'ri-scan-2-line',
    photoAlt: 'A radiographer positioning a patient in a CT scanner',
    title: 'Scan reports take longer to come back',
    summary: 'Hours from scan to report climb toward the limit; forecasting shows the evening backlog and a new rota clears it.',
    problem:
      'A radiology department aims to report inpatient scans within 6 hours, with a limit of 12. The average has risen to 8.8 hours, and doctors wait for results before they can treat or discharge.',
    metric: {
      name: 'Hours from scan to report',
      unit: ' h',
      values: [5.8, 6.0, 6.3, 6.9, 7.4, 8.1, 8.8],
      projected: [9.6, 10.5],
      target: 6,
      limit: 12,
      limitSide: 'upper',
      period: 'Weekly',
    },
    notice: {
      agent: 'Early Warning',
      title: 'Report turnaround is on course to reach 12 hours',
      suggestion: 'Suggested task: find when and where scans wait for a report',
    },
    steps: [
      {
        title: 'SigmaSense notices first',
        text: 'The Early Warning agent sees turnaround rising steadily and suggests a task before delays hold up treatment and discharges.',
        where: ['AI Agents inbox', 'Metrics'],
        detail:
          'Scan and report times arrive from the radiology system through a data connection every hour.',
      },
      {
        title: 'Find the cause',
        text: 'Anomaly Detection shows scans done after 5pm wait longest. Advanced Forecasting shows evening scan numbers growing faster than reporting time.',
        where: ['Anomaly Detection', 'Advanced Forecasting', 'Data Integration'],
        detail:
          'Forecasts come with confidence bands, so the team can see how sure the projection is before changing the rota.',
      },
      {
        title: 'Fix it',
        text: 'The department adds an evening reporting session and sorts the worklist so urgent inpatient scans are read first.',
        where: ['What-If Analysis', 'Action Tracker', 'SOP Builder'],
        detail:
          'What-If Analysis compares an evening session against more weekend cover before the rota changes.',
      },
      {
        title: 'Make it stick',
        text: 'Control charts watch turnaround by scan type, and the Data steward agent warns if the radiology feed stops.',
        where: ['Control charts', 'AI Agents inbox', 'Dashboard'],
        detail:
          'Ward doctors and bed managers see current turnaround on the dashboard.',
      },
    ],
  },
  {
    id: 'staff-utilisation',
    category: 'healthcare',
    industry: 'Nursing workforce',
    icon: 'ri-nurse-line',
    photoAlt: 'A nurse in navy scrubs leaning over a patient in a hospital bed',
    title: 'Nurses are stretched past safe working levels',
    summary: 'Nurse utilisation climbs toward the safe limit; matching the rota to patient need brings it back without more agency spending.',
    problem:
      'A hospital plans its wards so nurses spend about 85% of their rostered hours on direct patient care, with a safe limit of 95%. Utilisation has risen to 93%, so nurses miss breaks, handovers get rushed and agency spending keeps climbing.',
    metric: {
      name: 'Nurse utilisation',
      unit: '%',
      values: [85.5, 86.4, 87.8, 89.1, 90.6, 91.8, 93.0],
      projected: [94.2, 95.4],
      target: 85,
      limit: 95,
      limitSide: 'upper',
      period: 'Weekly',
    },
    notice: {
      agent: 'Early Warning',
      title: 'Nurse utilisation is on course to pass 95%',
      suggestion: 'Suggested task: compare nursing hours with patient need by ward and shift',
    },
    steps: [
      {
        title: 'SigmaSense notices first',
        text: 'The Early Warning agent sees utilisation rising every week and suggests a task before wards pass the safe limit.',
        where: ['AI Agents inbox', 'Metrics'],
        detail:
          'Rostered hours come from the rota system and patient dependency scores from the ward system, joined each shift through a data connection.',
      },
      {
        title: 'Find the cause',
        text: 'Clustering groups wards by how their workload moves through the week. Three medical wards run above 97% on weekday mornings, while two surgical wards sit near 75% after elective lists were cut.',
        where: ['Clustering', 'Anomaly Detection', 'Data Integration'],
        detail:
          'Benchmarking compares each ward with similar wards, so the team sees where hours are short and where they are spare.',
      },
      {
        title: 'Fix it',
        text: 'The hospital moves hours from the quieter surgical wards to a shared float pool, sets each ward’s rota from forecast patient need, and books bank staff before agency.',
        where: ['Advanced Forecasting', 'What-If Analysis', 'Action Tracker'],
        detail:
          'What-If Analysis compares a float pool against adding posts, so the change is costed before the rota is rewritten.',
      },
      {
        title: 'Make it stick',
        text: 'Control charts watch utilisation for each ward and shift, and Alerts tell the staffing office when a ward is forecast to pass 95% in the next two days.',
        where: ['Control charts', 'Alerts', 'Dashboard'],
        detail:
          'Ward managers and the staffing office see the same live view, so cover is moved before a shift starts, not during it.',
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
    id: 'first-pass-yield',
    category: 'manufacturing',
    industry: 'Metal fabrication',
    icon: 'ri-hammer-line',
    photoAlt: 'A welder in a mask working on metal in a factory',
    title: 'Fewer welds pass inspection the first time',
    summary: 'First-pass yield drops on the night shift; a hypothesis test proves it and a short Kaizen fixes the cause.',
    problem:
      'A fabrication plant expects 96% of welded frames to pass inspection first time, with a lower limit of 92%. Yield has slid to 93.5%, and every rework costs labour and delays orders.',
    metric: {
      name: 'Frames passing inspection first time',
      unit: '%',
      values: [96.2, 95.8, 95.9, 95.1, 94.6, 94.0, 93.5],
      projected: [92.9, 92.3],
      target: 96,
      limit: 92,
      limitSide: 'lower',
      period: 'Weekly',
    },
    notice: {
      agent: 'Early Warning',
      title: 'First-pass yield is on course to fall below 92%',
      suggestion: 'Suggested task: compare yield across shifts and welding cells',
    },
    steps: [
      {
        title: 'SigmaSense notices first',
        text: 'The Early Warning agent spots the downward trend and suggests comparing shifts and cells before more frames need rework.',
        where: ['AI Agents inbox', 'KPI Scorecards'],
        detail:
          'Scorecards by shift and welding cell make the gap between them easy to see.',
      },
      {
        title: 'Find the cause',
        text: 'A hypothesis test confirms the night shift has a lower yield than days. Root Cause Analysis traces it to wire feed settings that drift as the machines warm up.',
        where: ['Hypothesis Testing', 'Root Cause Analysis', 'Ask Sigma'],
        detail:
          'Ask Sigma can answer questions like “Which cell had the most rework last month?” straight from the data.',
      },
      {
        title: 'Fix it fast',
        text: 'A Kaizen event adds a settings check at the start of each shift and a simple gauge on each machine.',
        where: ['Kaizen', 'Action Tracker', 'SOP Builder'],
        detail:
          'The Follow-through agent checks whether yield recovered once the tasks were done.',
      },
      {
        title: 'Make it stick',
        text: 'Control charts watch yield per shift, and the Sustain agent keeps an eye on it for six months.',
        where: ['Control charts', 'AI Agents inbox', 'Dashboard'],
        detail:
          'If the gain slips back by a tested amount, the agent proposes looking at it again.',
      },
    ],
  },
  {
    id: 'equipment-effectiveness',
    category: 'manufacturing',
    industry: 'Automated assembly',
    icon: 'ri-robot-2-line',
    photoAlt: 'A blue robot arm working on an automated assembly line',
    title: 'The assembly line is producing less than it should',
    summary: 'Equipment effectiveness slides toward the limit; a loss breakdown shows short stops, not breakdowns, are the cause.',
    problem:
      'An assembly plant aims for 80% overall equipment effectiveness (OEE) on its robot cell, and treats under 65% as a problem. Over two months OEE has slipped from 78% to 69%, with no single big breakdown to blame.',
    metric: {
      name: 'Overall equipment effectiveness',
      unit: '%',
      values: [78, 77, 76, 74, 73, 71, 69],
      projected: [67, 65],
      target: 80,
      limit: 65,
      limitSide: 'lower',
      period: 'Weekly',
    },
    notice: {
      agent: 'Early Warning',
      title: 'OEE is on course to fall below 65%',
      suggestion: 'Suggested task: break down where the cell is losing time',
    },
    steps: [
      {
        title: 'SigmaSense notices first',
        text: 'The Early Warning agent sees OEE falling steadily and suggests a task before the cell falls behind its production plan.',
        where: ['AI Agents inbox', 'KPI Scorecards', 'Action Tracker'],
        detail:
          'Scorecards split OEE into availability, speed and quality, so the team can see which part is falling.',
      },
      {
        title: 'Find the cause',
        text: 'Anomaly Detection and Root Cause Analysis show most lost time comes from hundreds of short stops when parts jam in the feeder, not from long breakdowns.',
        where: ['Anomaly Detection', 'Root Cause Analysis', 'Data Integration'],
        detail:
          'Machine data arrives from the line through a data connection, so short stops that operators never log are still counted.',
      },
      {
        title: 'Fix it as a project',
        text: 'A DMAIC project redesigns the feeder guide, adds a sensor to clear jams automatically and sets a cleaning routine.',
        where: ['DMAIC Projects', 'Action Tracker', 'SOP Builder'],
        detail:
          'The Project co-pilot agent notices when a phase is done or stuck, and the Follow-through agent checks each change moved OEE.',
      },
      {
        title: 'Make it stick',
        text: 'The Sustain agent watches OEE for six months, and control charts track short stops per shift.',
        where: ['AI Agents inbox', 'Control charts', 'Dashboard'],
        detail:
          'Shift leaders see OEE for their shift on the dashboard at handover.',
      },
    ],
  },
  {
    id: 'changeover-time',
    category: 'manufacturing',
    industry: 'Plastic moulding',
    icon: 'ri-swap-box-line',
    photoAlt: 'A technician working at a plastic moulding machine',
    title: 'Changeovers between products take longer',
    summary: 'Mould changes creep toward 70 minutes; a quick-changeover Kaizen moves most of the work outside downtime.',
    problem:
      'A moulding plant aims to change a machine from one product to the next in 40 minutes, with a limit of 70. As the product range has grown, the average changeover has crept up to 60 minutes.',
    metric: {
      name: 'Average changeover time',
      unit: ' min',
      values: [42, 44, 47, 49, 53, 56, 60],
      projected: [64, 68],
      target: 40,
      limit: 70,
      limitSide: 'upper',
      period: 'Weekly',
    },
    notice: {
      agent: 'Early Warning',
      title: 'Changeover time is on course to reach 70 minutes',
      suggestion: 'Suggested task: film a changeover and find the waiting time',
    },
    steps: [
      {
        title: 'SigmaSense notices first',
        text: 'The Early Warning agent sees changeovers getting longer week after week and suggests a task before planners start cutting product runs.',
        where: ['AI Agents inbox', 'Metrics'],
        detail:
          'Longer changeovers push planners to run bigger batches, which fills the warehouse with stock nobody ordered yet.',
      },
      {
        title: 'Find the cause',
        text: 'Root Cause Analysis shows most of the time is spent looking for tools and heating the new mould after the machine has stopped.',
        where: ['Root Cause Analysis', 'Hypothesis Testing', 'Ask Sigma'],
        detail:
          'A hypothesis test shows changeovers on machines with a tool trolley are faster, so the difference is real.',
      },
      {
        title: 'Fix it fast',
        text: 'A Kaizen event preheats the next mould while the machine is still running, adds a tool trolley to every machine and standardises the clamps.',
        where: ['Kaizen', 'Action Tracker', 'SOP Builder'],
        detail:
          'The new changeover steps are written up with photos in the SOP Builder, so every shift does it the same way.',
      },
      {
        title: 'Make it stick',
        text: 'Control charts track changeover time per machine, and the Follow-through agent checks the gain held on every machine.',
        where: ['Control charts', 'AI Agents inbox', 'Dashboard'],
        detail:
          'Planners see the shorter changeovers and can schedule smaller, more frequent runs.',
      },
    ],
  },
  {
    id: 'supplier-quality',
    category: 'manufacturing',
    industry: 'Automotive parts',
    icon: 'ri-ruler-2-line',
    photoAlt: 'Hands measuring a part with a digital caliper',
    title: 'More bought-in parts fail inspection',
    summary: 'Incoming rejects climb toward the limit; scorecards pin it on one supplier and one dimension.',
    problem:
      'A parts maker expects no more than 0.5% of bought-in parts to fail incoming inspection, with a limit of 2%. The reject rate has risen to 1.5%, and bad parts are slowing assembly.',
    metric: {
      name: 'Bought-in parts rejected at inspection',
      unit: '%',
      values: [0.6, 0.7, 0.6, 0.9, 1.1, 1.3, 1.5],
      projected: [1.7, 2.0],
      target: 0.5,
      limit: 2,
      limitSide: 'upper',
      period: 'Weekly',
    },
    notice: {
      agent: 'Early Warning',
      title: 'Incoming rejects are on course to reach 2%',
      suggestion: 'Suggested task: compare reject rates by supplier and part',
    },
    steps: [
      {
        title: 'SigmaSense notices first',
        text: 'The Early Warning agent sees rejects climbing and suggests comparing suppliers before bad parts reach the line.',
        where: ['AI Agents inbox', 'KPI Scorecards'],
        detail:
          'Scorecards by supplier and part number show where the rise comes from.',
      },
      {
        title: 'Find the cause',
        text: 'Scorecards show one supplier accounts for most rejects, nearly all for a single hole diameter. A hypothesis test confirms their parts differ from other suppliers’.',
        where: ['KPI Scorecards', 'Hypothesis Testing', 'Root Cause Analysis'],
        detail:
          'Root Cause Analysis with the supplier traces it to a worn drilling tool at their plant.',
      },
      {
        title: 'Fix it',
        text: 'The supplier replaces the tool and adds a check, and the plant tightens inspection on that part until the rate recovers.',
        where: ['Action Tracker', 'Automation Rules', 'Data Integration'],
        detail:
          'An automation rule creates a task whenever any supplier’s reject rate passes 1%, so the next problem is caught sooner.',
      },
      {
        title: 'Make it stick',
        text: 'Control charts track rejects per supplier, and the Follow-through agent checks the supplier’s fix held.',
        where: ['Control charts', 'AI Agents inbox', 'Dashboard'],
        detail:
          'Supplier scorecards are shared at quarterly reviews, using the same data.',
      },
    ],
  },
  {
    id: 'energy-per-unit',
    category: 'manufacturing',
    industry: 'Steel production',
    icon: 'ri-fire-line',
    photoAlt: 'A crane lifting a glowing ladle of molten metal in a steel mill',
    title: 'Each tonne of steel takes more energy',
    summary: 'Energy per tonne creeps toward the limit; clustering finds the batches that waste heat, and a schedule change fixes it.',
    problem:
      'A steel mill aims to use 400 kWh of electricity per tonne, with a limit of 470 set by its energy contract and carbon targets. Usage has crept up to 450 kWh per tonne.',
    metric: {
      name: 'Electricity per tonne',
      unit: ' kWh/t',
      values: [410, 412, 418, 425, 433, 441, 450],
      projected: [458, 466],
      target: 400,
      limit: 470,
      limitSide: 'upper',
      period: 'Weekly',
    },
    notice: {
      agent: 'Early Warning',
      title: 'Energy per tonne is on course to pass 470 kWh',
      suggestion: 'Suggested task: find which batches use the most energy',
    },
    steps: [
      {
        title: 'SigmaSense notices first',
        text: 'The Early Warning agent sees energy per tonne rising steadily and suggests a task before the plant breaks its energy contract.',
        where: ['AI Agents inbox', 'ETL Pipelines'],
        detail:
          'Meter readings and batch records arrive every hour through an ETL pipeline.',
      },
      {
        title: 'Find the cause',
        text: 'Clustering groups batches by energy use and shows the worst ones waited longest between melting and casting, losing heat that had to be put back.',
        where: ['Clustering', 'Root Cause Analysis', 'What-If Analysis'],
        detail:
          'What-If Analysis estimates how much energy shorter waits would save before the schedule changes.',
      },
      {
        title: 'Fix it',
        text: 'Planners change the schedule so the caster is ready when each melt finishes, and the furnace lid is kept closed while waiting.',
        where: ['Action Tracker', 'SOP Builder'],
        detail:
          'The Follow-through agent checks energy per tonne came down once the new schedule was in place.',
      },
      {
        title: 'Make it stick',
        text: 'Control charts track energy per tonne, and forecasts show the year’s total against the contract.',
        where: ['Control charts', 'Advanced Forecasting', 'Dashboard'],
        detail:
          'The energy manager sees the forecast for the contract year on the dashboard.',
      },
    ],
  },
  {
    id: 'workplace-injuries',
    category: 'manufacturing',
    industry: 'Plant safety',
    icon: 'ri-shield-user-line',
    photoAlt: 'Factory workers in hard hats and high-visibility vests',
    title: 'Minor injuries on the shop floor are rising',
    summary: 'The injury rate climbs toward the limit; grouping incident reports points to one task, and a new tool removes the risk.',
    problem:
      'A plant aims for fewer than 1.5 recordable injuries per 200,000 hours worked, with a limit of 4. The rate has doubled to 3.1, mostly cuts and strains.',
    metric: {
      name: 'Recordable injuries per 200,000 hours',
      unit: '',
      values: [1.8, 1.9, 2.1, 2.3, 2.6, 2.8, 3.1],
      projected: [3.4, 3.7],
      target: 1.5,
      limit: 4,
      limitSide: 'upper',
      period: 'Monthly by week',
    },
    notice: {
      agent: 'Early Warning',
      title: 'The injury rate is on course to reach 4',
      suggestion: 'Suggested task: group recent incidents by task and area',
    },
    steps: [
      {
        title: 'SigmaSense notices first',
        text: 'The Early Warning agent sees a sustained rise and suggests a review before someone is seriously hurt.',
        where: ['AI Agents inbox', 'Metrics', 'Action Tracker'],
        detail:
          'Near misses are tracked too, because they often rise before injuries do.',
      },
      {
        title: 'Find the cause',
        text: 'Clustering groups incident reports and shows most injuries happen when operators clear jams by hand on two packing machines.',
        where: ['Clustering', 'Root Cause Analysis', 'Ask Sigma'],
        detail:
          'Ask Sigma answers questions like “How many hand injuries were there on the packing lines this quarter?”',
      },
      {
        title: 'Fix it fast',
        text: 'A Kaizen event adds a jam-clearing tool and a guard interlock to both machines, and retrains operators.',
        where: ['Kaizen', 'Action Tracker', 'SOP Builder'],
        detail:
          'The safe jam-clearing method is written up as a standard procedure and added to induction training.',
      },
      {
        title: 'Make it stick',
        text: 'The Sustain agent watches the injury rate for six months, and the Audit Log records every change for the safety committee.',
        where: ['AI Agents inbox', 'Control charts', 'Audit Log'],
        detail:
          'If the rate slips back by a tested amount, the agent proposes looking at it again.',
      },
    ],
  },
  {
    id: 'fill-weight',
    category: 'manufacturing',
    industry: 'Bakery production',
    icon: 'ri-scales-3-line',
    photoAlt: 'Trays of freshly baked pastries on a production line',
    title: 'Packs are giving away more product than declared',
    summary: 'Overfill creeps up as operators play safe; a control chart on the filler lets them aim closer to the target.',
    problem:
      'A bakery aims to put no more than 1% extra product in each pack above the declared weight, with a limit of 3%. Giveaway has crept up to 2.4%, a cost on every pack sold.',
    metric: {
      name: 'Product given away above declared weight',
      unit: '%',
      values: [1.2, 1.3, 1.4, 1.6, 1.9, 2.1, 2.4],
      projected: [2.7, 3.0],
      target: 1,
      limit: 3,
      limitSide: 'upper',
      period: 'Weekly',
    },
    notice: {
      agent: 'Early Warning',
      title: 'Giveaway is on course to reach 3%',
      suggestion: 'Suggested task: check how the depositor is being set',
    },
    steps: [
      {
        title: 'SigmaSense notices first',
        text: 'The Early Warning agent sees giveaway rising week after week and suggests checking the depositor settings.',
        where: ['AI Agents inbox', 'Metrics'],
        detail:
          'Checkweigher readings arrive from the line automatically, so every pack is counted, not just samples.',
      },
      {
        title: 'Find the cause',
        text: 'Root Cause Analysis shows operators have been turning the depositor up after underweight rejects, then not turning it back down.',
        where: ['Root Cause Analysis', 'Hypothesis Testing', 'Data Integration'],
        detail:
          'A hypothesis test confirms the spread of weights hasn’t changed, only the average, so the machine itself is fine.',
      },
      {
        title: 'Fix it',
        text: 'Operators get a live control chart of pack weights at the line, with a rule for when to adjust and when to leave it alone.',
        where: ['Control charts', 'Automation Rules', 'SOP Builder'],
        detail:
          'An automation rule sends an alert when the average weight drifts more than 1.5% above the target.',
      },
      {
        title: 'Make it stick',
        text: 'The Follow-through agent checks giveaway came down, and the Sustain agent watches it for six months.',
        where: ['AI Agents inbox', 'Control charts', 'Dashboard'],
        detail:
          'The site manager sees giveaway in money terms on the dashboard each week.',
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
    id: 'warehouse-picking',
    category: 'supply-chain',
    industry: 'Warehousing',
    icon: 'ri-archive-stack-line',
    photoAlt: 'A warehouse worker taking an item from a shelf of blue bins',
    title: 'Picking mistakes are climbing in the warehouse',
    summary: 'Wrong-item picks rise toward the limit; clustering shows which shelves cause them and a re-slot fixes it.',
    problem:
      'A warehouse aims for fewer than 2 wrong picks per 1,000 order lines, with a limit of 5. Since a range of new products arrived, the rate has climbed to 4.1 and customer complaints are rising.',
    metric: {
      name: 'Wrong picks per 1,000 order lines',
      unit: '',
      values: [1.9, 2.1, 2.4, 2.9, 3.3, 3.8, 4.1],
      projected: [4.6, 5.1],
      target: 2,
      limit: 5,
      limitSide: 'upper',
      period: 'Weekly',
    },
    notice: {
      agent: 'Early Warning',
      title: 'Wrong picks are on course to pass 5 per 1,000 lines',
      suggestion: 'Suggested task: find which locations the mistakes come from',
    },
    steps: [
      {
        title: 'SigmaSense notices first',
        text: 'The Early Warning agent sees the rate climbing steadily and suggests finding the source before it crosses the limit.',
        where: ['AI Agents inbox', 'Action Tracker'],
        detail:
          'Pick data arrives from the warehouse system through a data connection, so nobody has to export spreadsheets.',
      },
      {
        title: 'Find the cause',
        text: 'Clustering groups the mistakes and shows most come from look-alike products stored side by side. Root Cause Analysis confirms it.',
        where: ['Clustering', 'Root Cause Analysis', 'Data Integration'],
        detail:
          'Clustering looks for natural groups in the data without being told what to look for, which is useful when the cause isn’t obvious.',
      },
      {
        title: 'Fix it fast',
        text: 'A Kaizen event moves look-alike products apart and adds clear labels. Each aisle change is a task with an owner.',
        where: ['Kaizen', 'Action Tracker', 'SOP Builder'],
        detail:
          'A new slotting rule is written up in the SOP Builder so new products are placed the right way from day one.',
      },
      {
        title: 'Make it stick',
        text: 'Control charts track the error rate, and the Follow-through agent confirms the re-slot worked.',
        where: ['Control charts', 'AI Agents inbox', 'Dashboard'],
        detail:
          'The Data steward agent warns if pick data stops arriving, so the chart never quietly goes stale.',
      },
    ],
  },
  {
    id: 'freight-cost',
    category: 'supply-chain',
    industry: 'Road freight',
    icon: 'ri-road-map-line',
    photoAlt: 'A white lorry driving along a country road between green fields',
    title: 'Freight costs are eating into margins',
    summary: 'Freight as a share of sales climbs toward the limit; half-empty trucks turn out to be the cause, and better load planning fixes it.',
    problem:
      'A wholesaler aims to keep road freight under 4% of sales, with a limit of 6%. Over the last quarter it has risen to 5.5%, even though fuel prices have stayed flat.',
    metric: {
      name: 'Freight cost as a share of sales',
      unit: '%',
      values: [4.1, 4.2, 4.4, 4.6, 4.9, 5.2, 5.5],
      projected: [5.8, 6.1],
      target: 4,
      limit: 6,
      limitSide: 'upper',
      period: 'Weekly',
    },
    notice: {
      agent: 'Early Warning',
      title: 'Freight cost is on course to pass 6% of sales',
      suggestion: 'Suggested task: find what is driving freight cost up',
    },
    steps: [
      {
        title: 'SigmaSense notices first',
        text: 'The Early Warning agent sees freight cost rising steadily against sales and suggests a task before the quarter closes.',
        where: ['AI Agents inbox', 'KPI Scorecards'],
        detail:
          'Scorecards by route and by customer show which loads cost the most for what they carry.',
      },
      {
        title: 'Find the cause',
        text: 'Root Cause Analysis shows trucks leaving half full because orders are released in small batches through the day, so more trips are needed for the same volume.',
        where: ['Root Cause Analysis', 'Clustering', 'Ask Sigma'],
        detail:
          'Clustering groups trips by how full they were, and shows most half-empty trips leave before 11am.',
      },
      {
        title: 'Fix it',
        text: 'The team releases orders in two waves a day, combines small orders on the same route, and agrees order cut-off times with customers.',
        where: ['What-If Analysis', 'Action Tracker', 'SOP Builder'],
        detail:
          'What-If Analysis estimates the saving from two waves against three before the warehouse changes its routine.',
      },
      {
        title: 'Make it stick',
        text: 'Control charts track freight cost and how full each truck is, and the Follow-through agent checks the new waves worked.',
        where: ['Control charts', 'AI Agents inbox', 'Dashboard'],
        detail:
          'The transport manager sees truck fill and cost per pallet on the dashboard each morning.',
      },
    ],
  },
  {
    id: 'dock-to-stock',
    category: 'supply-chain',
    industry: 'Distribution centre',
    icon: 'ri-inbox-archive-line',
    photoAlt: 'A row of loading dock doors at a distribution centre',
    title: 'Incoming goods take too long to reach the shelves',
    summary: 'Dock-to-stock time climbs toward 12 hours; the team finds receiving bunches up in the afternoon and books arrivals evenly.',
    problem:
      'A distribution centre aims to put received goods away within 6 hours of arrival, with a limit of 12. The average has climbed to 10.2 hours, so stock sits on the dock while orders for it go unfilled.',
    metric: {
      name: 'Hours from arrival to put-away',
      unit: ' h',
      values: [6.0, 6.2, 6.8, 7.5, 8.4, 9.3, 10.2],
      projected: [11.2, 12.3],
      target: 6,
      limit: 12,
      limitSide: 'upper',
      period: 'Weekly',
    },
    notice: {
      agent: 'Early Warning',
      title: 'Dock-to-stock time is on course to pass 12 hours',
      suggestion: 'Suggested task: find when and where incoming goods wait',
    },
    steps: [
      {
        title: 'SigmaSense notices first',
        text: 'The Early Warning agent sees put-away times rising week after week and suggests a task before shelves run empty.',
        where: ['AI Agents inbox', 'Metrics', 'Action Tracker'],
        detail:
          'Arrival and put-away scans come from the warehouse system through an ETL pipeline every hour.',
      },
      {
        title: 'Find the cause',
        text: 'Anomaly Detection shows most trucks now arrive between 1 and 5pm. Root Cause Analysis finds suppliers moved to afternoon slots when booking became free-for-all.',
        where: ['Anomaly Detection', 'Root Cause Analysis', 'ETL Pipelines'],
        detail:
          'Simulations show how many receiving staff the afternoon peak would need, compared with spreading arrivals out.',
      },
      {
        title: 'Fix it fast',
        text: 'A Kaizen event brings back booked arrival slots across the whole day and moves two receivers to the afternoon shift.',
        where: ['Kaizen', 'Simulations', 'SOP Builder'],
        detail:
          'The booking rules are written up as a standard procedure and shared with suppliers.',
      },
      {
        title: 'Make it stick',
        text: 'Control charts track dock-to-stock time by shift, and the Data steward agent warns if scan data stops arriving.',
        where: ['Control charts', 'AI Agents inbox', 'Dashboard'],
        detail:
          'The site manager sees goods waiting on the dock on the dashboard in real time.',
      },
    ],
  },
  {
    id: 'forecast-accuracy',
    category: 'supply-chain',
    industry: 'Demand planning',
    icon: 'ri-line-chart-line',
    photoAlt: 'A planner working on figures beside a laptop',
    title: 'Demand forecasts are missing by more each month',
    summary: 'Forecast error climbs toward 30%; promotions not in the forecast are the cause, and planners add them in.',
    problem:
      'A consumer goods company aims to keep forecast error under 18%, with a limit of 30%. Error has risen to 27%, leaving too much of some products and too little of others.',
    metric: {
      name: 'Forecast error (MAPE)',
      unit: '%',
      values: [18, 19, 19, 21, 23, 25, 27],
      projected: [29, 31],
      target: 18,
      limit: 30,
      limitSide: 'upper',
      period: 'Weekly',
    },
    notice: {
      agent: 'Early Warning',
      title: 'Forecast error is on course to pass 30%',
      suggestion: 'Suggested task: find which products the forecast misses most',
    },
    steps: [
      {
        title: 'SigmaSense notices first',
        text: 'The Early Warning agent sees forecast error growing month on month and suggests a review before the next planning cycle.',
        where: ['AI Agents inbox', 'KPI Scorecards'],
        detail:
          'Scorecards by product family and by customer show where the misses are largest.',
      },
      {
        title: 'Find the cause',
        text: 'Root Cause Analysis shows most of the error comes from products on promotion. Promotions agreed with retailers never reach the planning team.',
        where: ['Root Cause Analysis', 'Advanced Forecasting', 'Hypothesis Testing'],
        detail:
          'A hypothesis test confirms forecast error is much higher in promotion weeks than in normal weeks.',
      },
      {
        title: 'Fix it as a project',
        text: 'A DMAIC project feeds the promotions calendar into the forecast, adds a monthly meeting between sales and planning, and retrains the forecast with promotion weeks marked.',
        where: ['DMAIC Projects', 'Advanced Forecasting', 'Data Integration'],
        detail:
          'Advanced Forecasting shows confidence bands, so planners know how much safety stock to hold for each product.',
      },
      {
        title: 'Make it stick',
        text: 'The Sustain agent watches forecast error for six months, and control charts flag any product family that drifts.',
        where: ['AI Agents inbox', 'Control charts', 'Dashboard'],
        detail:
          'Sales and planning look at the same forecast accuracy figures at their monthly meeting.',
      },
    ],
  },
  {
    id: 'damaged-shipments',
    category: 'supply-chain',
    industry: 'Freight handling',
    icon: 'ri-box-3-line',
    photoAlt: 'A forklift loading pallets into the back of a trailer',
    title: 'More shipments arrive damaged',
    summary: 'Damage claims climb toward the limit; clustering points to one loading method, and better pallet wrapping fixes it.',
    problem:
      'A manufacturer expects fewer than 0.8% of its shipments to arrive damaged, with a limit of 2%. Since it moved to a new third-party warehouse, the rate has doubled to 1.7%.',
    metric: {
      name: 'Shipments arriving damaged',
      unit: '%',
      values: [0.8, 0.9, 0.9, 1.1, 1.3, 1.5, 1.7],
      projected: [1.9, 2.2],
      target: 0.8,
      limit: 2,
      limitSide: 'upper',
      period: 'Weekly',
    },
    notice: {
      agent: 'Early Warning',
      title: 'Damaged shipments are on course to pass 2%',
      suggestion: 'Suggested task: group damage claims by product, route and loader',
    },
    steps: [
      {
        title: 'SigmaSense notices first',
        text: 'The Early Warning agent sees damage claims climbing and suggests a task before customers start rejecting loads.',
        where: ['AI Agents inbox', 'Metrics'],
        detail:
          'Damage claims arrive from the customer service system, so they are counted as soon as they are logged.',
      },
      {
        title: 'Find the cause',
        text: 'Clustering groups the claims and shows most are crushed cartons on mixed pallets. Root Cause Analysis traces it to lighter stretch wrap used at the new warehouse.',
        where: ['Clustering', 'Root Cause Analysis', 'Hypothesis Testing'],
        detail:
          'A hypothesis test confirms pallets wrapped with the lighter film are damaged more often.',
      },
      {
        title: 'Fix it',
        text: 'The warehouse switches back to the heavier wrap, adds corner boards to mixed pallets and puts heavy cartons at the bottom.',
        where: ['Action Tracker', 'SOP Builder'],
        detail:
          'The pallet-building rules are written up with photos and shared with the warehouse team.',
      },
      {
        title: 'Make it stick',
        text: 'Control charts track damage by warehouse and carrier, and the Follow-through agent checks the changes worked.',
        where: ['Control charts', 'AI Agents inbox', 'Dashboard'],
        detail:
          'The logistics manager reviews damage with the warehouse using the same figures each month.',
      },
    ],
  },
  {
    id: 'cold-chain',
    category: 'supply-chain',
    industry: 'Chilled distribution',
    icon: 'ri-temp-cold-line',
    photoAlt: 'Chilled drinks on shelves inside a refrigerator',
    title: 'Chilled loads are getting too warm in transit',
    summary: 'Temperature breaches on chilled loads rise toward the limit; the cause is doors left open at busy stores, not the trucks.',
    problem:
      'A chilled food and drinks distributor aims for fewer than 1.5% of loads to go above the safe temperature, with a limit of 5%. Breaches have risen to 3.5%, and warm loads have to be thrown away.',
    metric: {
      name: 'Chilled loads with a temperature breach',
      unit: '%',
      values: [1.5, 1.6, 1.8, 2.2, 2.6, 3.1, 3.5],
      projected: [4.0, 4.6],
      target: 1.5,
      limit: 5,
      limitSide: 'upper',
      period: 'Weekly',
    },
    notice: {
      agent: 'Early Warning',
      title: 'Temperature breaches are on course to pass 5%',
      suggestion: 'Suggested task: find when and where loads warm up',
    },
    steps: [
      {
        title: 'SigmaSense notices first',
        text: 'The Early Warning agent sees breaches rising steadily and suggests a task before a food safety incident.',
        where: ['AI Agents inbox', 'API & Webhooks'],
        detail:
          'Temperature loggers in each trailer send readings through the API every few minutes.',
      },
      {
        title: 'Find the cause',
        text: 'Anomaly Detection shows loads warm up during multi-drop routes in summer. Root Cause Analysis finds trailer doors left open while drivers wait to unload at busy stores.',
        where: ['Anomaly Detection', 'Root Cause Analysis', 'Ask Sigma'],
        detail:
          'Ask Sigma answers questions like “Which routes had the most breaches last month?” straight from the data.',
      },
      {
        title: 'Fix it fast',
        text: 'A Kaizen event fits strip curtains to trailers, books unloading slots at the busiest stores, and loads the warmest-risk products last.',
        where: ['Kaizen', 'Action Tracker', 'SOP Builder'],
        detail:
          'The unloading routine is written up as a standard procedure for every driver.',
      },
      {
        title: 'Make it stick',
        text: 'An automation rule alerts the transport desk when any trailer warms up, and control charts track breaches by route.',
        where: ['Automation Rules', 'Control charts', 'Audit Log'],
        detail:
          'The Audit Log keeps a record of every alert and action for food safety audits.',
      },
    ],
  },
  {
    id: 'order-to-ship',
    category: 'supply-chain',
    industry: 'E-commerce fulfilment',
    icon: 'ri-timer-flash-line',
    photoAlt: 'Conveyor belts and crates in an automated fulfilment centre',
    title: 'Online orders take longer to leave the warehouse',
    summary: 'Order-to-dispatch time creeps toward 30 hours; a bottleneck at packing is found and a second packing line clears it.',
    problem:
      'A fulfilment centre promises to dispatch online orders within 12 hours, with a limit of 30. As volumes have grown, the average has crept up to 24 hours and next-day promises are being missed.',
    metric: {
      name: 'Hours from order to dispatch',
      unit: ' h',
      values: [14, 15, 16, 18, 20, 22, 24],
      projected: [26, 29],
      target: 12,
      limit: 30,
      limitSide: 'upper',
      period: 'Weekly',
    },
    notice: {
      agent: 'Early Warning',
      title: 'Order-to-dispatch time is on course to pass 30 hours',
      suggestion: 'Suggested task: find where orders wait inside the warehouse',
    },
    steps: [
      {
        title: 'SigmaSense notices first',
        text: 'The Early Warning agent sees dispatch times growing week after week and suggests a task before peak season.',
        where: ['AI Agents inbox', 'KPI Scorecards'],
        detail:
          'Scorecards split the time into picking, packing and waiting for collection.',
      },
      {
        title: 'Find the cause',
        text: 'Root Cause Analysis shows picking keeps up but orders queue at packing, which has one line for every order size.',
        where: ['Root Cause Analysis', 'Simulations', 'Advanced Forecasting'],
        detail:
          'Advanced Forecasting shows order volumes for peak season, and Simulations test a second packing line against more packers on the existing one.',
      },
      {
        title: 'Fix it as a project',
        text: 'A DMAIC project adds a second packing line for single-item orders and moves the courier collection to later in the evening.',
        where: ['DMAIC Projects', 'Action Tracker', 'SOP Builder'],
        detail:
          'The Project co-pilot agent notices when a phase is done or stuck, and the new packing routine is written up as a standard procedure.',
      },
      {
        title: 'Make it stick',
        text: 'The Sustain agent watches dispatch time through peak season, and control charts flag any day that runs long.',
        where: ['AI Agents inbox', 'Control charts', 'Dashboard'],
        detail:
          'The operations manager sees orders waiting at each stage on the dashboard.',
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
    id: 'invoice-processing',
    category: 'financial',
    industry: 'Finance operations',
    icon: 'ri-file-list-3-line',
    photoAlt: 'A person checking printed invoices with a calculator and laptop',
    title: 'Supplier invoices take too long to pay',
    summary: 'Days to pay creep toward the limit and late fees start; automation rules route stuck invoices before they age.',
    problem:
      'A finance team aims to pay supplier invoices within 20 days, with a limit of 30, after which late fees apply. Over two months the average has grown to 26 days.',
    metric: {
      name: 'Average days to pay an invoice',
      unit: ' days',
      values: [19, 20, 21, 22, 23, 25, 26],
      projected: [28, 30],
      target: 20,
      limit: 30,
      limitSide: 'upper',
      period: 'Weekly',
    },
    notice: {
      agent: 'Early Warning',
      title: 'Days to pay are on course to reach 30',
      suggestion: 'Suggested task: find where invoices are waiting',
    },
    steps: [
      {
        title: 'SigmaSense notices first',
        text: 'The Early Warning agent sees the average rising week after week and suggests a task before late fees become routine.',
        where: ['AI Agents inbox', 'KPI Scorecards', 'Action Tracker'],
        detail:
          'If the average does pass 30 days, an alert goes to the finance lead by email or Slack.',
      },
      {
        title: 'Find the cause',
        text: 'Root Cause Analysis shows most delays happen while invoices wait for a manager to approve them. Anomaly Detection pins the jump to a change in approval rules.',
        where: ['Root Cause Analysis', 'Anomaly Detection', 'Ask Sigma'],
        detail:
          'Data Quality checks also catch invoices with missing purchase order numbers, which send them to the back of the queue.',
      },
      {
        title: 'Fix it',
        text: 'An automation rule creates a task when an invoice waits more than five days for approval, and the approval limit is raised for small amounts.',
        where: ['Automation Rules', 'Action Tracker', 'Data Quality'],
        detail:
          'Automation rules can be set off by a metric threshold or a schedule, and can send an alert, send an email or create a task.',
      },
      {
        title: 'Make it stick',
        text: 'Control charts track days to pay, and the Follow-through agent checks that the new rule brought the average down.',
        where: ['Control charts', 'AI Agents inbox', 'Audit Log'],
        detail:
          'The Audit Log records who changed the approval rule and when, which auditors will ask for.',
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
    id: 'online-returns',
    category: 'retail',
    industry: 'Online retail',
    icon: 'ri-arrow-go-back-line',
    photoAlt: 'A woman checking a parcel with her phone beside a laptop and boxes',
    title: 'More online orders are coming back',
    summary: 'Returns climb toward the limit; grouping the reasons points to one size chart, and a test proves the fix.',
    problem:
      'An online clothing shop expects about 18% of orders to be returned, with a limit of 25%. Over the season the rate has risen to 22.5%, and each return costs postage and handling.',
    metric: {
      name: 'Orders returned',
      unit: '%',
      values: [18.1, 18.6, 19.2, 20.0, 21.1, 21.8, 22.5],
      projected: [23.6, 24.8],
      target: 18,
      limit: 25,
      limitSide: 'upper',
      period: 'Weekly',
    },
    notice: {
      agent: 'Early Warning',
      title: 'Returns are on course to pass 25%',
      suggestion: 'Suggested task: look at return reasons by product',
    },
    steps: [
      {
        title: 'SigmaSense notices first',
        text: 'The Early Warning agent sees the rise is steady, not a holiday spike, and suggests looking at the reasons.',
        where: ['AI Agents inbox', 'KPI Scorecards'],
        detail:
          'Scorecards by product range show the rise is concentrated in one brand’s trousers and dresses.',
      },
      {
        title: 'Find the cause',
        text: 'Clustering groups return reasons and shows “too small” dominates for one brand. Root Cause Analysis links it to a size chart that doesn’t match the brand’s cut.',
        where: ['Clustering', 'Root Cause Analysis', 'Ask Sigma'],
        detail:
          'Ask Sigma answers questions like “Which products had the most returns for size last month?”',
      },
      {
        title: 'Fix it',
        text: 'The team updates the size chart for half the brand’s products first. A hypothesis test then confirms returns fell for those products and not the others.',
        where: ['Hypothesis Testing', 'Action Tracker'],
        detail:
          'Testing on half first means the team knows the size chart was the fix, not a change in season.',
      },
      {
        title: 'Make it stick',
        text: 'Forecasts show the expected return rate for the next season, and control charts flag any range that drifts up.',
        where: ['Advanced Forecasting', 'Control charts', 'Dashboard'],
        detail:
          'The merchandising team gets the figures in the weekly digest email.',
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
    id: 'checkout-speed',
    category: 'technology',
    industry: 'E-commerce platform',
    icon: 'ri-speed-up-line',
    photoAlt: 'A laptop showing code on a bright desk',
    title: 'The checkout page is getting slower',
    summary: 'Page load time creeps up week by week; forecasting shows when it will cross the limit and the team fixes it first.',
    problem:
      'An online shop keeps checkout loading in about 1.8 seconds, with a limit of 3 seconds, after which more shoppers give up. Each release has added a little, and it now takes 2.6 seconds.',
    metric: {
      name: 'Checkout page load time',
      unit: ' s',
      values: [1.8, 1.9, 2.0, 2.1, 2.3, 2.4, 2.6],
      projected: [2.8, 3.0],
      target: 1.8,
      limit: 3,
      limitSide: 'upper',
      period: 'Weekly',
    },
    notice: {
      agent: 'Early Warning',
      title: 'Checkout load time is on course to reach 3 seconds',
      suggestion: 'Suggested task: find what made checkout slower',
    },
    steps: [
      {
        title: 'SigmaSense notices first',
        text: 'Timings arrive through the API. The Early Warning agent sees a slow, steady rise that no single release would trigger an alarm for.',
        where: ['AI Agents inbox', 'API & Webhooks'],
        detail:
          'Slow creep is easy to miss because each release only adds a little. A trend test catches it.',
      },
      {
        title: 'Find the cause',
        text: 'Advanced Forecasting shows the limit will be crossed in about two weeks. Root Cause Analysis narrows the slowdown to new tracking scripts and larger images.',
        where: ['Advanced Forecasting', 'Root Cause Analysis', 'Anomaly Detection'],
        detail:
          'Anomaly Detection shows which releases added the most time, so the team knows where to start.',
      },
      {
        title: 'Fix it',
        text: 'The team removes two unused scripts and compresses images. Both are tasks with owners in the Action Tracker.',
        where: ['Action Tracker'],
        detail:
          'Once the tasks are done, the Follow-through agent checks that load time actually came down.',
      },
      {
        title: 'Make it stick',
        text: 'Control charts keep watching load time, and an automation rule creates a task whenever it passes 2.2 seconds.',
        where: ['Control charts', 'Automation Rules', 'Dashboard'],
        detail:
          'Webhooks can also post the warning into the team’s own tools.',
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
  {
    id: 'field-service',
    category: 'service',
    industry: 'Field service',
    icon: 'ri-tools-line',
    photoAlt: 'A technician in a hard hat repairing equipment on a wall',
    title: 'Technicians need second visits more often',
    summary: 'First-time fix rate slips below target; the cause turns out to be missing parts, and a new van stock list fixes it.',
    problem:
      'A home services company aims to fix 85% of jobs on the first visit, with a lower limit of 75%. The rate has fallen to 78%, and each second visit costs a technician’s time and annoys the customer.',
    metric: {
      name: 'Jobs fixed on the first visit',
      unit: '%',
      values: [85, 84, 83, 82, 80, 79, 78],
      projected: [76, 75],
      target: 85,
      limit: 75,
      limitSide: 'lower',
      period: 'Weekly',
    },
    notice: {
      agent: 'Early Warning',
      title: 'First-time fix rate is on course to fall below 75%',
      suggestion: 'Suggested task: find why jobs need a second visit',
    },
    steps: [
      {
        title: 'SigmaSense notices first',
        text: 'The Early Warning agent spots the steady decline and suggests a task before the rate passes its lower limit.',
        where: ['AI Agents inbox', 'KPI Scorecards', 'Action Tracker'],
        detail:
          'Scorecards by region and by technician team show where the drop is largest.',
      },
      {
        title: 'Find the cause',
        text: 'Root Cause Analysis shows most second visits happen because the right part wasn’t in the van. A newer boiler model accounts for most of them.',
        where: ['Root Cause Analysis', 'Ask Sigma', 'What-If Analysis'],
        detail:
          'What-If Analysis estimates how much the rate would rise if vans carried the five most-needed parts.',
      },
      {
        title: 'Fix it fast',
        text: 'A Kaizen event adds the missing parts to every van and a parts check to the job booking script.',
        where: ['Kaizen', 'Action Tracker', 'SOP Builder'],
        detail:
          'The new van stock list and booking questions are written up as standard procedures.',
      },
      {
        title: 'Make it stick',
        text: 'The Sustain agent watches the rate for six months, and the Follow-through agent checks each region made the change.',
        where: ['AI Agents inbox', 'Control charts', 'Dashboard'],
        detail:
          'Regional managers see the rate in the daily digest email.',
      },
    ],
  },
  {
    id: 'permits',
    category: 'public',
    industry: 'Local government',
    icon: 'ri-government-line',
    photoAlt: 'An architect checking building plans at a desk',
    title: 'Building permits take longer to approve',
    summary: 'Approval times creep toward the legal deadline; the council finds the hold-up and clears the backlog.',
    problem:
      'A city council aims to decide building permits within 30 days, and must decide within 45. Since a busy spring, the average has grown to 39 days and complaints are rising.',
    metric: {
      name: 'Average days to decide a permit',
      unit: ' days',
      values: [29, 30, 32, 34, 35, 37, 39],
      projected: [42, 45],
      target: 30,
      limit: 45,
      limitSide: 'upper',
      period: 'Weekly',
    },
    notice: {
      agent: 'Early Warning',
      title: 'Permit decisions are on course to reach 45 days',
      suggestion: 'Suggested task: find where applications are waiting',
    },
    steps: [
      {
        title: 'SigmaSense notices first',
        text: 'The Early Warning agent sees the average rising steadily and suggests a task while there is still time before the legal deadline.',
        where: ['AI Agents inbox', 'Action Tracker'],
        detail:
          'If the average does pass 45 days, an alert goes to the planning manager by email or Slack.',
      },
      {
        title: 'Find the cause',
        text: 'Root Cause Analysis shows most applications wait for a site inspection. Simulations test how many inspection slots would clear the backlog.',
        where: ['Root Cause Analysis', 'Simulations', 'Ask Sigma'],
        detail:
          'Ask Sigma answers questions like “How many applications are waiting for inspection?” straight from the data.',
      },
      {
        title: 'Fix it as a project',
        text: 'A DMAIC project adds inspection slots, lets simple cases skip inspection, and sets owners and due dates for each change.',
        where: ['DMAIC Projects', 'Action Tracker', 'SOP Builder'],
        detail:
          'The rules for which cases can skip inspection are written up so every officer applies them the same way.',
      },
      {
        title: 'Make it stick',
        text: 'The Sustain agent watches decision times for six months, and the Audit Log keeps a record of each change.',
        where: ['AI Agents inbox', 'Control charts', 'Audit Log'],
        detail:
          'Councillors can see the figures on the dashboard without asking staff for a report.',
      },
    ],
  },
  {
    id: 'outage-restoration',
    category: 'energy',
    industry: 'Electricity network',
    icon: 'ri-flashlight-line',
    photoAlt: 'Two line workers repairing a power pole from bucket trucks',
    title: 'Power takes longer to restore after outages',
    summary: 'Restoration times creep up toward the regulator’s limit; crews are repositioned using a simulation first.',
    problem:
      'An electricity network aims to restore power within 90 minutes on average, and the regulator’s limit is 120. Over the autumn the average has risen to 108 minutes.',
    metric: {
      name: 'Average minutes to restore power',
      unit: ' min',
      values: [88, 91, 94, 97, 101, 104, 108],
      projected: [113, 119],
      target: 90,
      limit: 120,
      limitSide: 'upper',
      period: 'Weekly',
    },
    notice: {
      agent: 'Early Warning',
      title: 'Restoration time is on course to reach 120 minutes',
      suggestion: 'Suggested task: review where crews are waiting or travelling',
    },
    steps: [
      {
        title: 'SigmaSense notices first',
        text: 'The Early Warning agent sees a steady rise across several weeks and suggests a task before the regulator’s limit is reached.',
        where: ['AI Agents inbox', 'KPI Scorecards'],
        detail:
          'Outage records arrive from the network’s systems through an ETL pipeline every hour.',
      },
      {
        title: 'Find the cause',
        text: 'Root Cause Analysis shows travel time is the biggest part of the delay. Most outages now happen in a growing area far from the nearest depot.',
        where: ['Root Cause Analysis', 'Simulations', 'ETL Pipelines'],
        detail:
          'Simulations test how restoration times would change if two crews started their shift from a new location.',
      },
      {
        title: 'Fix it',
        text: 'Two crews are moved to a new base, and the dispatch rules are updated. Each change is a task with an owner.',
        where: ['Action Tracker', 'SOP Builder'],
        detail:
          'The Follow-through agent checks restoration time actually came down once the crews moved.',
      },
      {
        title: 'Make it stick',
        text: 'Control charts watch restoration times, and the Data steward agent warns if outage records stop arriving.',
        where: ['Control charts', 'AI Agents inbox', 'Dashboard'],
        detail:
          'Monthly figures for the regulator come straight from the same data, so nobody rebuilds them by hand.',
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
