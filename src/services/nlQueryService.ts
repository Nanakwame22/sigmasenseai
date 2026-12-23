import { supabase } from '../lib/supabase';
import { fetchOrgMembership } from '../lib/activeOrganization';
import { askAI, AiError } from './aiAssist';

export interface QueryResult {
  success: boolean;
  data?: any[];
  visualization?: 'table' | 'line' | 'bar' | 'pie' | 'metric';
  summary?: string;
  sql?: string;
  error?: string;
  /** True when the built-in AI wrote the answer. */
  aiGenerated?: boolean;
  /** The read-only lookups the AI made to answer. */
  dataUsed?: Array<{ tool: string; args: Record<string, unknown> }>;
}

export interface QueryHistory {
  id: string;
  query: string;
  result: QueryResult;
  timestamp: Date;
}

// ─── Intent-based direct query engine (no AI key needed) ─────────────────────
interface ParsedIntent {
  table: string;
  filters: Record<string, any>;
  orderBy?: string;
  orderAsc?: boolean;
  limit: number;
  visualization: 'table' | 'line' | 'bar' | 'pie' | 'metric';
  summaryTemplate: string;
}

function parseIntent(query: string, orgId: string): ParsedIntent {
  const q = query.toLowerCase();

  // Determine table
  let table = 'metrics';
  if (q.includes('alert') || q.includes('notification')) table = 'alerts';
  else if (q.includes('anomal')) table = 'anomalies';
  else if (q.includes('project') || q.includes('dmaic')) table = 'dmaic_projects';
  else if (q.includes('action') || q.includes('task')) table = 'action_items';
  else if (q.includes('recommend')) table = 'recommendations';
  else if (q.includes('root cause') || q.includes('rca')) table = 'root_cause_analyses';
  else if (q.includes('forecast') || q.includes('predict')) table = 'forecasts';
  else if (q.includes('kpi') || q.includes('scorecard')) table = 'kpis';
  else if (q.includes('kaizen')) table = 'kaizen_items';
  else if (q.includes('benchmark')) table = 'benchmarks';
  else if (q.includes('simulation')) table = 'simulations';
  else if (q.includes('hypothesis') || q.includes('test')) table = 'hypothesis_tests';
  else if (q.includes('file') || q.includes('upload') || q.includes('csv')) table = 'uploaded_files';
  else if (q.includes('data source') || q.includes('connection')) table = 'data_sources';
  else if (q.includes('metric') || q.includes('measure') || q.includes('kpi')) table = 'metrics';

  // Filters
  const filters: Record<string, any> = { organization_id: orgId };

  if (q.includes('active')) filters.status = 'active';
  else if (q.includes('resolved')) filters.status = 'resolved';
  else if (q.includes('completed')) filters.status = 'completed';
  else if (q.includes('in progress') || q.includes('in-progress')) filters.status = 'in_progress';
  else if (q.includes('open')) filters.status = 'open';

  if (q.includes('critical')) filters.severity = 'critical';
  else if (q.includes('high')) filters.severity = 'high';
  else if (q.includes('medium')) filters.severity = 'medium';
  else if (q.includes('low')) filters.severity = 'low';

  // Visualization
  let visualization: 'table' | 'line' | 'bar' | 'pie' | 'metric' = 'table';
  if (q.includes('trend') || q.includes('over time') || q.includes('history')) visualization = 'line';
  else if (q.includes('compare') || q.includes('by category') || q.includes('by type') || q.includes('breakdown')) visualization = 'bar';
  else if (q.includes('distribution') || q.includes('share') || q.includes('percentage') || q.includes('proportion')) visualization = 'pie';
  else if (q.includes('how many') || q.includes('count') || q.includes('total')) visualization = 'metric';

  const summaryTemplate = `Showing results from ${table.replace(/_/g, ' ')}`;

  return { table, filters, orderBy: 'created_at', orderAsc: false, limit: 100, visualization, summaryTemplate };
}

async function executeDirectQuery(intent: ParsedIntent): Promise<{ data: any[]; sql: string }> {
  let q = supabase.from(intent.table).select('*');

  for (const [key, val] of Object.entries(intent.filters)) {
    q = q.eq(key, val);
  }

  if (intent.orderBy) {
    q = q.order(intent.orderBy, { ascending: intent.orderAsc ?? false });
  }

  q = q.limit(intent.limit);

  const { data, error } = await q;
  if (error) throw new Error(error.message);

  const filterDesc = Object.entries(intent.filters)
    .filter(([k]) => k !== 'organization_id')
    .map(([k, v]) => `${k} = '${v}'`)
    .join(' AND ');

  const sql = `SELECT * FROM ${intent.table}${filterDesc ? ` WHERE ${filterDesc}` : ''} ORDER BY created_at DESC LIMIT ${intent.limit}`;

  return { data: data ?? [], sql };
}

// ─── Main service class ───────────────────────────────────────────────────────
class NaturalLanguageQueryService {
  /** Browser-held AI keys are no longer used: AI runs on SigmaSense's server.
   *  Remove any key an earlier version saved in this browser. */
  constructor() {
    try {
      localStorage.removeItem('nl_query_api_key');
      localStorage.removeItem('nl_query_provider');
    } catch {
      /* storage blocked */
    }
  }

  getSuggestedQuestions(): string[] {
    return [
      'Show me all active alerts',
      'What anomalies were detected recently?',
      'List all my metrics',
      'Show critical severity anomalies',
      'What are my active recommendations?',
      'Show open action items',
      'List all DMAIC projects',
      'Show recent forecasts',
      'What KPIs are below target?',
      'Show unresolved root cause analyses',
    ];
  }

  async executeQuery(naturalLanguageQuery: string): Promise<QueryResult> {
    try {
      // 1. Get authenticated user + org
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Not authenticated. Please sign in.');

      // Resolve organization_id
      const { data: userOrg } = await fetchOrgMembership(user.id);

      const orgId = userOrg?.organization_id ?? user.id;

      // 2. Built-in AI on the server: answers from read-only data tools.
      let aiNotice = '';
      try {
        const ai = await askAI(naturalLanguageQuery);
        return {
          success: true,
          data: [],
          visualization: 'table',
          summary: ai.answer,
          aiGenerated: true,
          dataUsed: ai.data_used,
        };
      } catch (e) {
        // Not switched on, over the daily limit, or unavailable: fall back to
        // the keyword query below and say why.
        aiNotice = e instanceof AiError && e.message ? `${e.message} Showing a direct lookup instead. ` : '';
      }

      // 3. Fallback: direct intent-based query (no AI)
      const intent = parseIntent(naturalLanguageQuery, orgId);
      const { data, sql } = await executeDirectQuery(intent);

      const count = data.length;
      const tableName = intent.table.replace(/_/g, ' ');
      let summary = `Found ${count} ${tableName} record${count !== 1 ? 's' : ''}`;

      const activeFilters = Object.entries(intent.filters)
        .filter(([k]) => k !== 'organization_id')
        .map(([k, v]) => `${k}: ${v}`)
        .join(', ');
      if (activeFilters) summary += ` (${activeFilters})`;
      summary += '.';

      if (count === 0) {
        summary = `No ${tableName} records found${activeFilters ? ` matching ${activeFilters}` : ''}.`;
      }

      return {
        success: true,
        data,
        visualization: intent.visualization,
        summary: aiNotice + summary,
        sql,
      };
    } catch (err: any) {
      const message =
        err instanceof Error ? err.message :
        typeof err === 'string' ? err :
        'An unexpected error occurred. Please try again.';

      console.error('NL Query error:', message);
      return { success: false, error: message };
    }
  }

  async saveQueryHistory(query: string, result: QueryResult): Promise<void> {
    const history = this.getQueryHistory();
    const entry = { id: Date.now().toString(), query, result, timestamp: new Date() };
    const trimmed = [entry, ...history].slice(0, 50);
    localStorage.setItem('nl_query_history', JSON.stringify(trimmed));
  }

  getQueryHistory(): QueryHistory[] {
    const stored = localStorage.getItem('nl_query_history');
    if (!stored) return [];
    try {
      return JSON.parse(stored).map((item: any) => ({
        ...item,
        timestamp: new Date(item.timestamp),
      }));
    } catch {
      return [];
    }
  }

  clearQueryHistory(): void {
    localStorage.removeItem('nl_query_history');
  }

  async saveAsAIMInsight(
    query: string,
    result: QueryResult,
    orgId: string,
    userId: string
  ): Promise<void> {
    try {
      const tags = this.extractTags(query);
      const category = this.extractCategory(query);

      await supabase.from('aim_query_insights').insert({
        organization_id: orgId,
        user_id: userId,
        query_text: query,
        summary: result.summary ?? `Found ${result.data?.length ?? 0} result(s).`,
        visualization: result.visualization ?? 'table',
        row_count: result.data?.length ?? 0,
        sql_used: result.sql ?? null,
        data_snapshot: result.data ? result.data.slice(0, 20) : null,
        category,
        tags,
        is_pinned: false,
      });
    } catch (err) {
      console.error('Failed to save AIM insight:', err);
    }
  }

  private extractCategory(query: string): string {
    const q = query.toLowerCase();
    if (q.includes('alert') || q.includes('anomal')) return 'alerts';
    if (q.includes('metric') || q.includes('kpi') || q.includes('measure')) return 'metrics';
    if (q.includes('project') || q.includes('dmaic') || q.includes('kaizen')) return 'projects';
    if (q.includes('recommend') || q.includes('action')) return 'recommendations';
    if (q.includes('forecast') || q.includes('predict') || q.includes('trend')) return 'forecasts';
    if (q.includes('root cause') || q.includes('rca')) return 'root-cause';
    return 'general';
  }

  private extractTags(query: string): string[] {
    const tags: string[] = [];
    const q = query.toLowerCase();
    const keywords = [
      'metrics', 'alerts', 'anomalies', 'projects', 'kpis', 'forecasts',
      'recommendations', 'actions', 'trends', 'critical', 'high', 'active',
      'resolved', 'completed', 'in progress',
    ];
    keywords.forEach((kw) => {
      if (q.includes(kw)) tags.push(kw);
    });
    return tags.slice(0, 5);
  }
}

export const nlQueryService = new NaturalLanguageQueryService();
