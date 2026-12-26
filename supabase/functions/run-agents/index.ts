// Runs SigmaSense's scheduled agents and files what they find in the shared
// agent inbox (ai_investigation_actions), where nothing changes until a
// member approves.
//
//   POST {}                        (header x-scheduler-token)
//        -> hourly: every organization, every agent it has switched on.
//   POST { agent? }                (signed in, header x-organization-id)
//        -> "Run now" for admins of that organization.
//   POST { agent, preview: true }  (admins, or the scheduler with organization_id)
//        -> what the agent would file, without filing or logging anything.
//           Works while the agent is switched off, so admins can see what it
//           does before turning it on.
//
// Each agent is a function that reads the organization's data and returns
// findings. A run is logged in ai_investigations (agent, steps, report) only
// when it finds something new or was started by hand, so the log isn't
// flooded with empty hourly runs. dedupe_key stops a finding being filed twice.
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { cadenceOf, reviewActionItems, LOOKBACK_DAYS, WEEKLY_LOOKBACK_DAYS as WEEKLY_ITEM_LOOKBACK_DAYS, WINDOWS, type ActionItemRow, type Finding, type MetricRow, type Reading } from './followThrough.ts';
import { triageAlerts, type AlertRow, type TimedReading, type TriageMetric } from './triage.ts';
import { stewardReview, type StewardMetric } from './steward.ts';
import { readProject, reviewProjects, type ProjectMetric, type ProjectRow } from './copilot.ts';
import { sustainReview, type PlanItem, type SustainMetric } from './sustain.ts';
import { postAgentItems, type ChatItem } from '../_shared/chat.ts';
import { outdatedNotices, type WaitingNotice } from './supersede.ts';
import { autoEnabledBy, executeAuto, MAX_AUTO_PER_RUN, type Autonomy } from '../ai-assist/autonomy.ts';
import { earlyWarnings, type WarningMetric } from './earlyWarning.ts';

// No generated database types here, so queries are untyped.
// deno-lint-ignore no-explicit-any
type Db = SupabaseClient<any, any, any>;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-organization-id, x-scheduler-token',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = 86_400_000;
const SITE_URL = Deno.env.get('SITE_URL') || 'https://www.sigmasenseai.com';

interface Step { tool: string; summary: string; at: string }
interface AgentResult { findings: Finding[]; steps: Step[]; headline: string }
type Agent = (db: Db, orgId: string, now: number) => Promise<AgentResult>;

const step = (tool: string, summary: string): Step => ({ tool, summary, at: new Date().toISOString() });

// ---------- follow-through ----------
const followThrough: Agent = async (db, orgId, now) => {
  const steps: Step[] = [];
  const { data: items, error } = await db
    .from('action_items')
    .select('id, title, status, priority, due_date, completed_at, updated_at, related_metric_id, assignee')
    .eq('organization_id', orgId)
    .limit(2000);
  if (error) throw new Error(`Could not read action items: ${error.message}`);
  const rows = (items ?? []) as ActionItemRow[];
  steps.push(step('list_action_items', `Read ${rows.length} action items`));

  const metricIds = [...new Set(rows.filter((r) => r.status === 'completed' && r.related_metric_id).map((r) => r.related_metric_id!))];
  const metrics = new Map<string, MetricRow>();
  const readings = new Map<string, Reading[]>();
  if (metricIds.length) {
    const { data: ms } = await db
      .from('metrics')
      .select('id, name, unit, target_value, baseline_value')
      .eq('organization_id', orgId)
      .in('id', metricIds);
    for (const m of ms ?? []) metrics.set(m.id, m as MetricRow);
    let weekly = 0;
    for (const id of metrics.keys()) {
      // Weekly feeds are judged over longer windows, so read further back for them.
      const { data: latest } = await db
        .from('metric_data').select('value, timestamp').eq('metric_id', id)
        .order('timestamp', { ascending: false }).limit(3);
      const isWeekly = cadenceOf((latest ?? []) as Reading[]) === 'week';
      if (isWeekly) weekly++;
      const back = isWeekly ? WEEKLY_ITEM_LOOKBACK_DAYS + WINDOWS.week.before + 7 : LOOKBACK_DAYS + 30;
      const { data: rs } = await db
        .from('metric_data')
        .select('value, timestamp')
        .eq('metric_id', id)
        .gte('timestamp', new Date(now - back * DAY).toISOString())
        .order('timestamp', { ascending: true })
        .limit(5000);
      readings.set(id, (rs ?? []) as Reading[]);
    }
    steps.push(step('get_metric_history', `Read readings for ${metrics.size} metric${metrics.size === 1 ? '' : 's'} linked to completed items${weekly ? ` (${weekly} weekly)` : ''}`));
  }

  const findings = reviewActionItems(rows, metrics, readings, now);
  const overdue = findings.filter((f) => f.dedupe_key.startsWith('overdue')).length;
  const checks = findings.length - overdue;
  steps.push(step('review', `Found ${overdue} overdue notice${overdue === 1 ? '' : 's'} and ${checks} effectiveness check${checks === 1 ? '' : 's'}`));
  return { findings, steps, headline: 'Follow-through review' };
};

// ---------- alert triage ----------
const MAX_TRIAGE_ALERTS = 200;
const triage: Agent = async (db, orgId, now) => {
  const steps: Step[] = [];
  const { data: alerts, error } = await db
    .from('alerts')
    .select('id, metric_id, severity, title, status, created_at')
    .eq('organization_id', orgId)
    .not('status', 'in', '(resolved,dismissed)')
    .order('created_at', { ascending: false })
    .limit(MAX_TRIAGE_ALERTS);
  if (error) throw new Error(`Could not read alerts: ${error.message}`);
  const rows = (alerts ?? []) as AlertRow[];
  steps.push(step('list_alerts', `Read ${rows.length} open alert${rows.length === 1 ? '' : 's'}`));
  if (!rows.length) return { findings: [], steps, headline: 'Alert triage' };

  const metricIds = [...new Set(rows.map((a) => a.metric_id).filter((x): x is string => !!x))];
  const metrics = new Map<string, TriageMetric>();
  if (metricIds.length) {
    const { data: ms } = await db.from('metrics').select('id, name').eq('organization_id', orgId).in('id', metricIds);
    for (const m of ms ?? []) {
      const { data: latest } = await db
        .from('metric_data').select('timestamp').eq('metric_id', m.id)
        .order('timestamp', { ascending: false }).limit(1).maybeSingle();
      metrics.set(m.id, { id: m.id, name: m.name, latest_at: latest?.timestamp ?? null });
    }
    steps.push(step('check_data_quality', `Checked how recent the data is for ${metrics.size} metric${metrics.size === 1 ? '' : 's'}`));
  }

  // Readings around each alert, for the bad-data check.
  // Alerts on one metric can have overlapping windows; keep each reading once
  // (by id) so overlaps don't look like duplicated readings.
  const readings = new Map<string, TimedReading[]>();
  const seenReading = new Set<string>();
  for (const a of rows) {
    if (!a.metric_id || !metrics.has(a.metric_id)) continue;
    const t = Date.parse(a.created_at);
    const { data: rs } = await db
      .from('metric_data').select('id, value, timestamp').eq('metric_id', a.metric_id)
      .gte('timestamp', new Date(t - 3 * DAY).toISOString())
      .lte('timestamp', new Date(t + 3 * DAY).toISOString())
      .order('timestamp', { ascending: true }).limit(500);
    const fresh = (rs ?? []).filter((r) => !seenReading.has(r.id)) as Array<TimedReading & { id: string }>;
    fresh.forEach((r) => seenReading.add(r.id));
    readings.set(a.metric_id, [...(readings.get(a.metric_id) ?? []), ...fresh]);
  }
  steps.push(step('get_metric_history', 'Read the readings around each alert'));

  const findings = triageAlerts(rows, metrics, readings, now);
  const n = (p: string) => findings.filter((f) => f.dedupe_key.startsWith(p)).length;
  steps.push(step('review', `Stale: ${n('triage-stale')}, likely bad data: ${n('triage-glitch')}, duplicate groups: ${n('triage-dup')}, related groups: ${n('triage-together')}`));
  return { findings, steps, headline: 'Alert triage' };
};

// ---------- data steward ----------
const RECENT_READINGS = 50;
const dataSteward: Agent = async (db, orgId, now) => {
  const steps: Step[] = [];
  const { data: ms, error } = await db
    .from('metrics')
    .select('id, name, unit, target_value, data_source_id, created_at')
    .eq('organization_id', orgId)
    .limit(1000);
  if (error) throw new Error(`Could not read metrics: ${error.message}`);
  const metrics: StewardMetric[] = [];
  for (const m of ms ?? []) {
    const { data: rs } = await db
      .from('metric_data').select('value, timestamp').eq('metric_id', m.id)
      .order('timestamp', { ascending: false }).limit(RECENT_READINGS);
    metrics.push({ ...m, recent: (rs ?? []) as StewardMetric['recent'] } as StewardMetric);
  }
  const reporting = metrics.filter((m) => m.recent.length).length;
  steps.push(step('check_data_quality', `Read the latest readings of ${metrics.length} metric${metrics.length === 1 ? '' : 's'} (${reporting} with data)`));

  const sourceIds = [...new Set(metrics.map((m) => m.data_source_id).filter((x): x is string => !!x))];
  const sourceNames = new Map<string, string>();
  if (sourceIds.length) {
    const { data: srcs } = await db.from('data_sources').select('id, name').eq('organization_id', orgId).in('id', sourceIds);
    for (const s of srcs ?? []) if (s.name) sourceNames.set(s.id, s.name);
  }
  const { data: mappings } = await db.from('cpi_input_mappings').select('input_key, metric_id').eq('organization_id', orgId);
  steps.push(step('check_cpi_sources', `Checked ${mappings?.length ?? 0} CPI data source mapping${mappings?.length === 1 ? '' : 's'}`));

  const findings = stewardReview(metrics, mappings ?? [], sourceNames, now);
  const n = (p: string) => findings.filter((f) => f.dedupe_key.startsWith(p)).length;
  steps.push(step('review', `Stopped feeds: ${n('steward-silent')}, never reported: ${n('steward-empty')}, unit problems: ${n('steward-units')}, CPI source proposals: ${n('steward-cpi')}`));
  return { findings, steps, headline: 'Data stewardship check' };
};

// ---------- improvement project co-pilot ----------
const projectCopilot: Agent = async (db, orgId, now) => {
  const steps: Step[] = [];
  const { data: ps, error } = await db
    .from('dmaic_projects')
    .select('id, name, phase, status, created_at, completion_date, expected_savings, project_data, define_data, measure_data, analyze_data, improve_data, control_data, closure_data')
    .eq('organization_id', orgId)
    .in('status', ['active', 'completed'])
    .limit(200);
  if (error) throw new Error(`Could not read projects: ${error.message}`);
  const projects = (ps ?? []) as ProjectRow[];
  steps.push(step('list_projects', `Read ${projects.length} DMAIC project${projects.length === 1 ? '' : 's'}`));
  if (!projects.length) return { findings: [], steps, headline: 'Project co-pilot review' };

  // The metric each active project tracks, by id or by name.
  const wanted = projects.filter((p) => p.status === 'active').map(readProject);
  const ids = [...new Set(wanted.map((c) => c.metricId).filter(Boolean))];
  const names = [...new Set(wanted.map((c) => c.metricName).filter(Boolean))];
  const { data: ms } = await db.from('metrics').select('id, name').eq('organization_id', orgId).limit(1000);
  const lower = new Set(names.map((n) => n.toLowerCase()));
  const metrics: ProjectMetric[] = [];
  for (const m of ms ?? []) {
    if (!ids.includes(m.id) && !lower.has(String(m.name).trim().toLowerCase())) continue;
    const { data: rs } = await db
      .from('metric_data').select('value, timestamp').eq('metric_id', m.id)
      .order('timestamp', { ascending: false }).limit(30);
    metrics.push({ id: m.id, name: m.name, recent: (rs ?? []) as ProjectMetric['recent'] });
  }
  steps.push(step('get_metric_history', `Read the latest readings of ${metrics.length} project metric${metrics.length === 1 ? '' : 's'}`));

  // Causes the team confirmed on the Root Cause page, per metric.
  if (metrics.length) {
    const { data: rcas } = await db.from('root_cause_analyses').select('metric_id, root_causes, categories')
      .eq('organization_id', orgId).in('metric_id', metrics.map((m) => m.id)).limit(500);
    for (const rca of rcas ?? []) {
      const m = metrics.find((x) => x.id === rca.metric_id);
      if (!m) continue;
      const fromList = Array.isArray(rca.root_causes) ? rca.root_causes.filter((r: { confirmed?: boolean }) => r?.confirmed).length : 0;
      const fromFishbone = Array.isArray(rca.categories)
        ? rca.categories.reduce((n: number, cat: { causes?: Array<{ validated?: boolean }> }) => n + (cat?.causes ?? []).filter((x) => x?.validated).length, 0)
        : 0;
      m.confirmedCauses = (m.confirmedCauses ?? 0) + Math.max(fromList, fromFishbone);
    }
  }

  const findings = reviewProjects(projects, metrics, now);
  const n = (p: string) => findings.filter((f) => f.dedupe_key.startsWith(p)).length;
  steps.push(step('review', `Next-step notices: ${n('copilot-next')}, ready to move on: ${n('copilot-advance')}, closed without results: ${n('copilot-closure')}`));
  return { findings, steps, headline: 'Project co-pilot review' };
};

// ---------- early warning ----------
const WARNING_LOOKBACK_DAYS = 30;
/** Weekly feeds: about half a year, so there are enough weeks to judge. */
const WEEKLY_LOOKBACK_DAYS = 182;
const WEEKLY_GAP = 3.5 * DAY;
const earlyWarning: Agent = async (db, orgId, now) => {
  const steps: Step[] = [];
  const { data: ms, error } = await db
    .from('metrics')
    .select('id, name, unit, target_value, baseline_value, upper_threshold, lower_threshold')
    .eq('organization_id', orgId)
    .limit(1000);
  if (error) throw new Error(`Could not read metrics: ${error.message}`);
  const metrics: WarningMetric[] = [];
  let live = 0, weekly = 0;
  for (const m of ms ?? []) {
    // Skip metrics with no recent data before reading their history. "Recent"
    // depends on the feed: a weekly feed (public-health data is often a week
    // or two behind) is live for three of its periods.
    const { data: latest } = await db
      .from('metric_data').select('timestamp').eq('metric_id', m.id)
      .order('timestamp', { ascending: false }).limit(3);
    if (!latest?.length) continue;
    const newest = Date.parse(latest[0].timestamp);
    const gap = latest.length === 3 ? (newest - Date.parse(latest[2].timestamp)) / 2 : 0;
    if (now - newest > Math.max(7 * DAY, 3 * gap)) continue;
    live++;
    const isWeekly = gap >= WEEKLY_GAP;
    if (isWeekly) weekly++;
    const { data: rs } = await db
      .from('metric_data').select('value, timestamp').eq('metric_id', m.id)
      .gte('timestamp', new Date(now - (isWeekly ? WEEKLY_LOOKBACK_DAYS : WARNING_LOOKBACK_DAYS) * DAY).toISOString())
      .order('timestamp', { ascending: false }).limit(5000);
    metrics.push({ ...m, readings: (rs ?? []) as WarningMetric['readings'] } as WarningMetric);
  }
  steps.push(step('get_metric_history', `${live} of ${ms?.length ?? 0} metric${ms?.length === 1 ? '' : 's'} have recent data; read the last ${WARNING_LOOKBACK_DAYS} days${weekly ? ` (${WEEKLY_LOOKBACK_DAYS} days for ${weekly} weekly metric${weekly === 1 ? '' : 's'})` : ''}`));

  const findings = earlyWarnings(metrics, now);
  const n = (p: string) => findings.filter((f) => f.dedupe_key.startsWith(p)).length;
  steps.push(step('forecast', `Heading for a limit: ${n('early-trend')}, sustained shifts: ${n('early-shift')}, out of control: ${n('early-spc')}, action items proposed: ${n('early-action')}`));
  return { findings, steps, headline: 'Early warning check' };
};

// ---------- sustain ----------
const SUSTAIN_LOOKBACK_DAYS = 180;
const sustain: Agent = async (db, orgId, now) => {
  const steps: Step[] = [];
  const { data: ps, error } = await db
    .from('dmaic_projects')
    .select('id, name, phase, status, created_at, completion_date, expected_savings, project_data, define_data, measure_data, analyze_data, improve_data, control_data, closure_data')
    .eq('organization_id', orgId)
    .in('status', ['active', 'completed'])
    .limit(200);
  if (error) throw new Error(`Could not read projects: ${error.message}`);
  const projects = (ps ?? []) as ProjectRow[];
  const { data: items, error: planErr } = await db
    .from('control_plan_items')
    .select('id, project_id, metric_id, variable, owner, reaction_plan, lower_limit, upper_limit, locked_center, locked_sigma, before_value, monitor_until, created_at')
    .eq('organization_id', orgId)
    .limit(500);
  if (planErr) throw new Error(`Could not read the control plan: ${planErr.message}`);
  const plan = (items ?? []) as PlanItem[];
  const inControl = projects.filter((p) => p.status === 'completed' || p.phase === 'control');
  steps.push(step('list_projects', `Read ${projects.length} project${projects.length === 1 ? '' : 's'} (${inControl.length} in Control or completed) and ${plan.length} control plan item${plan.length === 1 ? '' : 's'}`));

  // Metrics that matter: each Control/completed project's metric, and each planned metric.
  const contents = inControl.map(readProject);
  const ids = new Set<string>([...contents.map((c) => c.metricId).filter(Boolean), ...plan.map((i) => i.metric_id).filter((x): x is string => !!x)]);
  const names = new Set(contents.map((c) => c.metricName.toLowerCase()).filter(Boolean));
  const { data: ms } = await db.from('metrics').select('id, name, unit, target_value, baseline_value').eq('organization_id', orgId).limit(1000);
  const metrics: SustainMetric[] = [];
  for (const m of ms ?? []) {
    if (!ids.has(m.id) && !names.has(String(m.name).trim().toLowerCase())) continue;
    const { data: rs } = await db
      .from('metric_data').select('value, timestamp').eq('metric_id', m.id)
      .gte('timestamp', new Date(now - SUSTAIN_LOOKBACK_DAYS * DAY).toISOString())
      .order('timestamp', { ascending: false }).limit(5000);
    metrics.push({ ...m, readings: (rs ?? []) as SustainMetric['readings'] } as SustainMetric);
  }
  steps.push(step('get_metric_history', `Read the last ${SUSTAIN_LOOKBACK_DAYS} days of ${metrics.length} metric${metrics.length === 1 ? '' : 's'}`));

  const findings = sustainReview(projects, metrics, plan, now);
  const n = (p: string) => findings.filter((f) => f.dedupe_key.startsWith(p)).length;
  steps.push(step('review', `Control plans proposed: ${n('sustain-plan:')}, gains slipping: ${n('sustain-slip')}, gains held: ${n('sustain-held')}, plan gaps: ${n('sustain-gaps')}`));
  return { findings, steps, headline: 'Sustain check' };
};

const AGENTS: Record<string, Agent> = {
  follow_through: followThrough, triage, data_steward: dataSteward, project_copilot: projectCopilot, early_warning: earlyWarning, sustain,
};
const DEFAULT_AGENTS: Record<string, boolean> = { follow_through: true };

// ---------- running ----------
async function filedKeys(admin: Db, orgId: string, keys: string[]) {
  const seen = new Set<string>();
  const superseded = new Map<string, string>(); // dedupe_key -> id
  for (let i = 0; i < keys.length; i += 200) {
    const { data } = await admin
      .from('ai_investigation_actions')
      .select('id, dedupe_key, status')
      .eq('organization_id', orgId)
      .in('dedupe_key', keys.slice(i, i + 200));
    for (const r of data ?? []) {
      seen.add(r.dedupe_key as string);
      if (r.status === 'superseded') superseded.set(r.dedupe_key as string, r.id as string);
    }
  }
  return Object.assign(seen, { superseded });
}

/**
 * Keeps state notices current: retires waiting ones this run didn't file
 * again (replaced or resolved), and reopens a retired one whose finding is
 * back exactly as it was (the same key can't be filed twice).
 */
async function refreshStateNotices(admin: Db, orgId: string, agent: string, findings: Finding[], superseded: Map<string, string>) {
  const current = new Set(findings.map((f) => f.dedupe_key));
  const { data: waiting } = await admin
    .from('ai_investigation_actions')
    .select('id, kind, dedupe_key')
    .eq('organization_id', orgId).eq('agent', agent).eq('status', 'proposed')
    .limit(1000);
  const stale = outdatedNotices((waiting ?? []) as WaitingNotice[], current);
  if (stale.length) {
    await admin.from('ai_investigation_actions')
      .update({ status: 'superseded', decided_at: new Date().toISOString(), error: 'Replaced by a newer notice, or no longer applies.' })
      .in('id', stale).eq('status', 'proposed');
  }
  let reopened = 0;
  for (const f of findings) {
    const id = superseded.get(f.dedupe_key);
    if (!id) continue;
    const { data } = await admin.from('ai_investigation_actions')
      .update({ status: 'proposed', decided_at: null, error: null, title: f.title, description: f.description, rationale: f.rationale, priority: f.priority, payload: f.payload, created_at: new Date().toISOString() })
      .eq('id', id).eq('status', 'superseded').select('id');
    reopened += data?.length ?? 0;
  }
  return { retired: stale.length, reopened };
}

async function runAgent(admin: Db, orgId: string, agent: string, trigger: 'scheduled' | 'manual', userId: string | null) {
  const now = Date.now();
  let result: AgentResult;
  try {
    result = await AGENTS[agent](admin, orgId, now);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error('run-agents', agent, orgId, message);
    await admin.from('ai_investigations').insert({
      organization_id: orgId, agent, trigger, status: 'failed', error: message.slice(0, 500),
      created_by: userId, completed_at: new Date().toISOString(),
    });
    return { agent, status: 'failed', filed: 0 };
  }

  // Only file findings that haven't been filed before.
  const seen = await filedKeys(admin, orgId, result.findings.map((f) => f.dedupe_key));
  const fresh = result.findings.filter((f) => !seen.has(f.dedupe_key));
  const { retired, reopened } = await refreshStateNotices(admin, orgId, agent, result.findings, seen.superseded);
  if (!fresh.length && trigger === 'scheduled') return { agent, status: 'nothing_new', filed: 0, retired, reopened };

  const { data: run, error } = await admin.from('ai_investigations').insert({
    organization_id: orgId, agent, trigger, status: 'completed', created_by: userId,
    steps: result.steps,
    report: {
      headline: result.headline,
      summary: fresh.length ? `Filed ${fresh.length} new item${fresh.length === 1 ? '' : 's'} in the agent inbox.` : 'Nothing new to report.',
      filed: fresh.length,
      already_filed: result.findings.length - fresh.length,
    },
    completed_at: new Date().toISOString(),
  }).select('id').single();
  if (error) throw new Error(`Could not log the run: ${error.message}`);

  const rows = fresh.map((f) => ({
    investigation_id: run.id, organization_id: orgId, agent,
    kind: f.kind, title: f.title, description: f.description, rationale: f.rationale, priority: f.priority,
    payload: f.payload, subject_table: f.subject_id ? (f.subject_table ?? 'action_items') : null, subject_id: f.subject_id, dedupe_key: f.dedupe_key,
  }));
  const filedRows: Array<Record<string, unknown>> = [];
  if (rows.length) {
    const { data: bulkRows, error: bulk } = await admin.from('ai_investigation_actions').insert(rows).select('*');
    if (!bulk) filedRows.push(...(bulkRows ?? []));
    else {
      // A parallel run filed some of these; insert one by one, skipping duplicates.
      for (const r of rows) {
        const { data: one, error: oneErr } = await admin.from('ai_investigation_actions').insert(r).select('*').single();
        if (!oneErr && one) filedRows.push(one);
        else if (oneErr && oneErr.code !== '23505') console.error('run-agents insert', oneErr.message);
      }
    }
  }

  // Automatic mode: carry out allowed kinds an admin switched to automatic.
  let autoDone = 0;
  const autoIds = new Set<string>();
  if (filedRows.length) {
    const { data: settings } = await admin.from('ai_settings').select('autonomy').eq('organization_id', orgId).maybeSingle();
    const autonomy = (settings?.autonomy ?? {}) as Autonomy;
    for (const row of filedRows) {
      if (autoDone >= MAX_AUTO_PER_RUN) break;
      const enabledBy = autoEnabledBy(autonomy, String(row.kind));
      if (!enabledBy) continue;
      const r = await executeAuto(admin, row, enabledBy);
      if (r.ok) { autoDone++; autoIds.add(String(row.id)); }
    }
  }
  const items: ChatItem[] = filedRows.map((r) => autoIds.has(String(r.id))
    ? { title: `Done automatically: ${r.title}`, priority: String(r.priority), agent, kind: 'notice' }
    : { title: String(r.title), priority: String(r.priority), agent, kind: String(r.kind) });
  return { agent, status: 'completed', run_id: run.id, filed: items.length, items, retired, reopened, auto_executed: autoDone };
}

/** What an agent would file now, leaving out what is already filed. */
async function previewAgent(admin: Db, orgId: string, agent: string) {
  const result = await AGENTS[agent](admin, orgId, Date.now());
  const seen = await filedKeys(admin, orgId, result.findings.map((f) => f.dedupe_key));
  return {
    agent,
    steps: result.steps,
    findings: result.findings.filter((f) => !seen.has(f.dedupe_key)),
    already_filed: result.findings.filter((f) => seen.has(f.dedupe_key)).length,
  };
}

function enabledAgents(settings: { enabled?: boolean; agents?: Record<string, unknown> } | undefined) {
  if (settings && settings.enabled === false) return [];
  const switches = { ...DEFAULT_AGENTS, ...(settings?.agents ?? {}) };
  return Object.keys(AGENTS).filter((a) => switches[a] === true);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);

  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '');
  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { /* empty body is fine */ }

  try {
    // Scheduler: every organization.
    const token = req.headers.get('x-scheduler-token');
    if (token) {
      const { data: ok } = await admin.rpc('ss_scheduler_token_ok', { token });
      if (!ok) return json({ error: 'Not allowed' }, 401);
      if (body.preview === true) {
        const orgId = String(body.organization_id ?? '');
        const agent = String(body.agent ?? '');
        if (!UUID.test(orgId) || !AGENTS[agent]) return json({ error: 'preview needs organization_id and agent' }, 400);
        return json(await previewAgent(admin, orgId, agent));
      }
      const [{ data: orgs }, { data: settings }] = await Promise.all([
        admin.from('organizations').select('id, name').limit(5000),
        admin.from('ai_settings').select('organization_id, enabled, agents'),
      ]);
      const byOrg = new Map((settings ?? []).map((s) => [s.organization_id as string, s]));
      const results = [];
      let chatSent = 0;
      for (const org of orgs ?? []) {
        const newItems: ChatItem[] = [];
        for (const agent of enabledAgents(byOrg.get(org.id))) {
          const r = await runAgent(admin, org.id, agent, 'scheduled', null);
          results.push({ org: org.id, agent: r.agent, status: r.status, filed: r.filed });
          if ('items' in r && r.items) newItems.push(...r.items);
        }
        // Tell the workspace's Slack / Teams channels about anything new.
        if (newItems.length) {
          const { data: hooks } = await admin.from('alert_preferences')
            .select('slack_webhook_url').eq('organization_id', org.id).eq('slack_enabled', true).not('slack_webhook_url', 'is', null);
          const urls = (hooks ?? []).map((h) => String(h.slack_webhook_url ?? '')).filter(Boolean);
          if (urls.length) chatSent += (await postAgentItems(urls, String(org.name ?? 'your workspace'), newItems, SITE_URL)).sent;
        }
      }
      return json({ runs: results.length, filed: results.reduce((n, r) => n + r.filed, 0), failed: results.filter((r) => r.status === 'failed').length, chat_messages: chatSent });
    }

    // "Run now" from the app: admins of the organization.
    const authHeader = req.headers.get('Authorization') ?? '';
    const userDb = createClient(url, Deno.env.get('SUPABASE_ANON_KEY') ?? '', { global: { headers: { Authorization: authHeader } } });
    const { data: { user } } = await userDb.auth.getUser();
    if (!user) return json({ error: 'Sign in required' }, 401);
    const orgId = req.headers.get('x-organization-id') ?? '';
    if (!UUID.test(orgId)) return json({ error: 'Missing organization' }, 400);
    const { data: canManage } = await userDb.rpc('ss_can_manage_integrations', { target_org: orgId });
    if (canManage !== true) return json({ error: 'Only admins can run agents by hand.' }, 403);

    if (body.preview === true) {
      const agent = String(body.agent ?? '');
      if (!AGENTS[agent]) return json({ error: `Unknown agent: ${agent}` }, 400);
      return json(await previewAgent(admin, orgId, agent));
    }

    const { data: s } = await admin.from('ai_settings').select('enabled, agents').eq('organization_id', orgId).maybeSingle();
    const allowed = enabledAgents(s ?? undefined);
    const requested = typeof body.agent === 'string' ? [body.agent] : allowed;
    const unknown = requested.filter((a) => !AGENTS[a]);
    if (unknown.length) return json({ error: `Unknown agent: ${unknown.join(', ')}` }, 400);
    const off = requested.filter((a) => !allowed.includes(a));
    if (off.length) return json({ error: 'That agent is switched off for your organization.' }, 409);

    const results = [];
    for (const agent of requested) results.push(await runAgent(admin, orgId, agent, 'manual', user.id));
    return json({ results });
  } catch (e) {
    console.error('run-agents', e);
    return json({ error: 'Could not run the agents.' }, 500);
  }
});
