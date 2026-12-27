import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { Link } from 'react-router-dom';
import { usePlan, planLimitMessage } from '../../contexts/PlanContext';
import { addToast } from '../../hooks/useToast';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import { fetchOrgMembership } from '../../lib/activeOrganization';

interface APIKey {
  id: string;
  name: string;
  /** Only keys made before hashing; new keys are never stored. */
  key_value: string | null;
  key_hint?: string | null;
  permissions: string[];
  status: string;
  last_used_at: string | null;
  expires_at: string | null;
  created_at: string;
}

interface Webhook {
  id: string;
  name: string;
  url: string;
  events: string[];
  status: string;
  secret: string;
  retry_count: number;
  timeout: number;
  last_triggered_at: string | null;
  created_at: string;
}

interface WebhookLog {
  id: string;
  webhook_id: string;
  event_type: string;
  status: string;
  response_payload: { status?: number; body?: string } | null;
  response_time_ms: number | null;
  error_message: string | null;
  created_at: string;
}

export default function APIWebhooksPage() {
  const { user } = useAuth();
  const plan = usePlan();
  const apiLocked = !!plan.entitlements && (plan.readOnly || !plan.entitlements.api_access);
  const [activeTab, setActiveTab] = useState<'api' | 'webhooks'>('api');
  const [apiKeys, setApiKeys] = useState<APIKey[]>([]);
  const [webhooks, setWebhooks] = useState<Webhook[]>([]);
  const [webhookLogs, setWebhookLogs] = useState<WebhookLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAPIModal, setShowAPIModal] = useState(false);
  const [showWebhookModal, setShowWebhookModal] = useState(false);
  const [selectedWebhook, setSelectedWebhook] = useState<string | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ type: 'api' | 'webhook', id: string } | null>(null);

  const [apiFormData, setApiFormData] = useState({
    name: '',
    permissions: ['write:metrics'] as string[],
    expires_at: ''
  });
  // Shown once after creation; never stored in plain text.
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const ingestUrl = `${import.meta.env.VITE_PUBLIC_SUPABASE_URL}/functions/v1/ingest-readings`;

  const [webhookFormData, setWebhookFormData] = useState({
    name: '',
    url: '',
    events: [] as string[],
    retry_count: 3,
    timeout: 30
  });

  // Only permission the API checks today: sending readings.
  const availablePermissions = ['write:metrics'];
  // Each of these is sent by the database when it happens (migration webhook_delivery).
  const availableEvents = ['alert.triggered', 'data.synced', 'metric.created', 'metric.updated', 'project.completed'];
  const EVENT_HELP: Record<string, string> = {
    'alert.triggered': 'an alert is raised',
    'data.synced': 'readings are saved (CSV, API or integration)',
    'metric.created': 'a metric is added',
    'metric.updated': "a metric's name, unit or target changes",
    'project.completed': 'an improvement project is completed',
  };
  const [deliveryStats, setDeliveryStats] = useState<Record<string, { sent: number; failed: number; pending: number }>>({});
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);

  useEffect(() => {
    fetchData();
  }, [user, activeTab]);

  const fetchData = async () => {
    if (!user) return;

    try {
      const { data: orgData } = await fetchOrgMembership(user.id);

      if (!orgData) return;

      if (activeTab === 'api') {
        const { data, error } = await supabase
          .from('api_keys')
          .select('*')
          .eq('organization_id', orgData.organization_id)
          .order('created_at', { ascending: false });

        if (error) throw error;
        setApiKeys(data || []);
      } else {
        const { data, error } = await supabase
          .from('webhooks')
          .select('*')
          .eq('organization_id', orgData.organization_id)
          .order('created_at', { ascending: false });

        if (error) throw error;
        setWebhooks(data || []);
        // Delivery results over the last 30 days, from the delivery queue.
        const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
        const { data: deliveries } = await supabase
          .from('webhook_deliveries')
          .select('webhook_id, status')
          .eq('organization_id', orgData.organization_id)
          .gte('created_at', since)
          .limit(5000);
        const stats: Record<string, { sent: number; failed: number; pending: number }> = {};
        for (const d of deliveries ?? []) {
          const s = (stats[d.webhook_id] ??= { sent: 0, failed: 0, pending: 0 });
          if (d.status === 'sent') s.sent++; else if (d.status === 'failed') s.failed++; else s.pending++;
        }
        setDeliveryStats(stats);
      }
    } catch (error) {
      console.error('Error fetching data:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchWebhookLogs = async (webhookId: string) => {
    try {
      const { data, error } = await supabase
        .from('webhook_logs')
        .select('*')
        .eq('webhook_id', webhookId)
        .order('created_at', { ascending: false })
        .limit(50);

      if (error) throw error;
      setWebhookLogs(data || []);
    } catch (error) {
      console.error('Error fetching webhook logs:', error);
    }
  };

  // Credentials must be unguessable: use the browser's CSPRNG, not
  // Math.random(). Rejection sampling (drop bytes >= 248) keeps all 62
  // characters equally likely instead of biasing toward the first few.
  const randomToken = (length: number) => {
    const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    const limit = 256 - (256 % alphabet.length); // 248
    let out = '';
    while (out.length < length) {
      const bytes = crypto.getRandomValues(new Uint8Array(length * 2));
      for (const b of bytes) {
        if (b < limit) out += alphabet[b % alphabet.length];
        if (out.length === length) break;
      }
    }
    return out;
  };


  const generateSecret = () => 'whsec_' + randomToken(32);

  const handleCreateAPIKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    try {
      const { data: orgData } = await fetchOrgMembership(user.id);

      if (!orgData) return;

      // Created on the server: only a hash is kept, the key is shown once.
      const { data, error } = await supabase.rpc('ss_create_api_key', {
        p_org: orgData.organization_id,
        p_name: apiFormData.name,
        p_permissions: apiFormData.permissions.length ? apiFormData.permissions : ['write:metrics'],
        p_expires_at: apiFormData.expires_at ? new Date(`${apiFormData.expires_at}T23:59:59`).toISOString() : null,
      });

      if (error) throw error;

      setShowAPIModal(false);
      setApiFormData({ name: '', permissions: ['write:metrics'], expires_at: '' });
      setCreatedKey((data as { api_key: string }).api_key);
      fetchData();
    } catch (error: any) {
      console.error('Error creating API key:', error);
      addToast(planLimitMessage(error) ?? (error?.code === '42501' ? 'Only people who manage integrations can create API keys.' : 'Could not create the API key'), 'error', 6000);
    }
  };

  const sendTestWebhook = async (id: string) => {
    setTestingId(id);
    const { error } = await supabase.rpc('ss_test_webhook', { p_webhook: id });
    if (error) {
      addToast(error.code === '42501' ? 'Only people who manage integrations can send tests.' : 'Could not send the test.', 'error');
      setTestingId(null);
      return;
    }
    addToast('Test sent. The result appears in Recent activity in a few seconds.', 'success');
    setSelectedWebhook(id);
    setTimeout(async () => { await fetchWebhookLogs(id); await fetchData(); setTestingId(null); }, 5000);
  };

  const handleCreateWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!/^https:\/\//i.test(webhookFormData.url.trim())) {
      addToast('Webhook URLs must start with https://', 'warning');
      return;
    }
    if (webhookFormData.events.length === 0) {
      addToast('Choose at least one event.', 'warning');
      return;
    }

    try {
      const { data: orgData } = await fetchOrgMembership(user.id);

      if (!orgData) return;

      const { error } = await supabase
        .from('webhooks')
        .insert([{
          organization_id: orgData.organization_id,
          name: webhookFormData.name,
          url: webhookFormData.url,
          events: webhookFormData.events,
          secret: generateSecret(),
          retry_count: webhookFormData.retry_count,
          timeout: webhookFormData.timeout,
          status: 'active',
          created_by: user.id
        }]);

      if (error) throw error;

      setShowWebhookModal(false);
      setWebhookFormData({ name: '', url: '', events: [], retry_count: 3, timeout: 30 });
      fetchData();
    } catch (error) {
      console.error('Error creating webhook:', error);
      addToast(planLimitMessage(error) ?? 'Could not create the webhook', 'error', 6000);
    }
  };

  const toggleAPIKeyStatus = async (id: string, currentStatus: string) => {
    try {
      const { error } = await supabase
        .from('api_keys')
        .update({ status: currentStatus === 'active' ? 'inactive' : 'active' })
        .eq('id', id);

      if (error) throw error;
      fetchData();
    } catch (error) {
      console.error('Error toggling API key status:', error);
    }
  };

  const toggleWebhookStatus = async (id: string, currentStatus: string) => {
    try {
      const { error } = await supabase
        .from('webhooks')
        .update({ status: currentStatus === 'active' ? 'inactive' : 'active' })
        .eq('id', id);

      if (error) throw error;
      fetchData();
    } catch (error) {
      console.error('Error toggling webhook status:', error);
    }
  };

  const deleteAPIKey = async (id: string) => {
    setDeleteTarget({ type: 'api', id });
    setDeleteConfirmOpen(true);
  };

  const deleteWebhook = async (id: string) => {
    setDeleteTarget({ type: 'webhook', id });
    setDeleteConfirmOpen(true);
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;

    try {
      const table = deleteTarget.type === 'api' ? 'api_keys' : 'webhooks';
      const { error } = await supabase
        .from(table)
        .delete()
        .eq('id', deleteTarget.id);

      if (error) throw error;
      
      fetchData();
      addToast(`${deleteTarget.type === 'api' ? 'API key' : 'Webhook'} deleted successfully`, 'success');
    } catch (error) {
      console.error('Error deleting:', error);
      addToast(`Failed to delete ${deleteTarget.type === 'api' ? 'API key' : 'webhook'}`, 'error');
    } finally {
      setDeleteConfirmOpen(false);
      setDeleteTarget(null);
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    addToast('Copied to clipboard!', 'success');
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-teal-600"></div>
      </div>
    );
  }

  return (
    <div className="p-8">
      <ConfirmDialog
        isOpen={deleteConfirmOpen}
        title={`Delete ${deleteTarget?.type === 'api' ? 'API Key' : 'Webhook'}?`}
        message={`Are you sure you want to delete this ${deleteTarget?.type === 'api' ? 'API key' : 'webhook'}? This action cannot be undone.`}
        confirmText="Delete"
        cancelText="Cancel"
        confirmVariant="danger"
        onConfirm={handleDeleteConfirm}
        onCancel={() => {
          setDeleteConfirmOpen(false);
          setDeleteTarget(null);
        }}
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-8">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">API & Webhooks</h1>
          <p className="text-gray-600 mt-2">Integrate with external systems and automate workflows</p>
        </div>
        <button
          onClick={() => activeTab === 'api' ? setShowAPIModal(true) : setShowWebhookModal(true)}
          disabled={apiLocked}
          className="px-6 py-3 bg-teal-600 text-white rounded-lg hover:bg-teal-700 transition-colors flex items-center gap-2 whitespace-nowrap disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed"
        >
          <i className={apiLocked ? 'ri-lock-line' : 'ri-add-line'}></i>
          {activeTab === 'api' ? 'Create API Key' : 'Create Webhook'}
        </button>
      </div>

      {apiLocked && (
        <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
          <i className="ri-lock-line" aria-hidden />
          <span className="flex-1">
            {plan.readOnly
              ? 'Your free trial has ended. Choose a plan to create API keys and webhooks.'
              : 'API keys and webhooks are part of the Professional plan.'}
          </span>
          <Link to="/dashboard/billing" className="font-medium text-cyan-700 hover:underline">
            {plan.readOnly ? 'Choose a plan' : 'Upgrade'}
          </Link>
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-2 mb-6 bg-white rounded-lg p-1 border border-gray-200 w-fit">
        <button
          onClick={() => setActiveTab('api')}
          className={`px-6 py-2 rounded-lg transition-colors whitespace-nowrap ${
            activeTab === 'api'
              ? 'bg-teal-600 text-white'
              : 'text-gray-600 hover:bg-gray-100'
          }`}
        >
          <i className="ri-key-line mr-2"></i>
          API Keys
        </button>
        <button
          onClick={() => setActiveTab('webhooks')}
          className={`px-6 py-2 rounded-lg transition-colors whitespace-nowrap ${
            activeTab === 'webhooks'
              ? 'bg-teal-600 text-white'
              : 'text-gray-600 hover:bg-gray-100'
          }`}
        >
          <i className="ri-webhook-line mr-2"></i>
          Webhooks
        </button>
      </div>

      {/* API Keys Tab */}
      {activeTab === 'api' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-6">
            <h2 className="text-lg font-semibold text-gray-900">Send readings automatically</h2>
            <p className="mt-1 text-sm text-gray-600">
              Your system can post readings with an API key. They attach to metrics with the same name (new names become new metrics),
              repeats of the same metric and time are skipped so retries are safe, and alerts, CPI checks and summaries use them on their next run.
            </p>
            <pre className="theme-static mt-4 overflow-x-auto rounded-lg bg-slate-900 p-4 text-xs leading-5 text-slate-100">{`curl -X POST ${ingestUrl} \\
  -H "x-api-key: YOUR_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"readings":[{"metric":"ED Wait Time","value":42,"unit":"min","timestamp":"${new Date().toISOString().slice(0, 16)}:00Z"}]}'`}</pre>
            <ul className="mt-3 space-y-1 text-xs text-gray-600">
              <li><code>timestamp</code> is optional (defaults to the time of the request); use ISO 8601 with a time zone.</li>
              <li>Up to 5,000 readings per request. Add <code>?dry_run=true</code> to check a request without saving it.</li>
              <li>The reply lists readings added, duplicates skipped and any rows rejected, with the reason.</li>
            </ul>
            <button onClick={() => copyToClipboard(ingestUrl)} className="mt-3 text-sm font-semibold text-teal-700 hover:underline">Copy endpoint URL</button>
          </div>

          {apiKeys.map((key) => (
            <div key={key.id} className="bg-white rounded-xl p-6 border border-gray-200">
              <div className="flex justify-between items-start mb-4">
                <div>
                  <h3 className="text-lg font-semibold text-gray-900">{key.name}</h3>
                  <div className="flex items-center gap-2 mt-2">
                    <code className="px-3 py-1 bg-gray-100 text-gray-800 rounded text-sm font-mono">
                      {key.key_value ?? `ssk_••••••••${key.key_hint ?? ''}`}
                    </code>
                    <button
                      hidden={!key.key_value}
                      onClick={() => key.key_value && copyToClipboard(key.key_value)}
                      className="w-8 h-8 flex items-center justify-center text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
                    >
                      <i className="ri-file-copy-line"></i>
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`px-3 py-1 rounded-full text-sm ${
                    key.status === 'active' ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-700'
                  }`}>
                    {key.status}
                  </span>
                  <button
                    onClick={() => toggleAPIKeyStatus(key.id, key.status)}
                    className="w-8 h-8 flex items-center justify-center text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
                  >
                    <i className={`ri-${key.status === 'active' ? 'pause' : 'play'}-line`}></i>
                  </button>
                  <button
                    onClick={() => deleteAPIKey(key.id)}
                    className="w-8 h-8 flex items-center justify-center text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                  >
                    <i className="ri-delete-bin-line"></i>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4 mb-4">
                <div>
                  <p className="text-sm text-gray-600">Permissions</p>
                  <div className="flex flex-wrap gap-1 mt-1">
                    {key.permissions.map((perm) => (
                      <span key={perm} className="px-2 py-1 bg-teal-100 text-teal-700 text-xs rounded">
                        {perm}
                      </span>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="text-sm text-gray-600">Last Used</p>
                  <p className="text-sm font-medium text-gray-900">
                    {key.last_used_at ? new Date(key.last_used_at).toLocaleDateString() : 'Never'}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-gray-600">Expires</p>
                  <p className="text-sm font-medium text-gray-900">
                    {key.expires_at ? new Date(key.expires_at).toLocaleDateString() : 'Never'}
                  </p>
                </div>
              </div>
            </div>
          ))}

          {apiKeys.length === 0 && (
            <div className="text-center py-12 bg-white rounded-xl border border-gray-200">
              <i className="ri-key-line text-6xl text-gray-300 mb-4"></i>
              <p className="text-gray-600">No API keys yet. Create your first API key to get started.</p>
            </div>
          )}
        </div>
      )}

      {/* Webhooks Tab */}
      {activeTab === 'webhooks' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-6 text-sm text-gray-700">
            <h2 className="text-lg font-semibold text-gray-900">How webhooks are sent</h2>
            <p className="mt-1">
              SigmaSense POSTs JSON to your HTTPS address within about a minute of an event. Anything other than a 2xx reply is retried after
              1, 5, 30, 120 and 360 minutes, up to the retry count you set. Each request carries
              <code className="mx-1">X-SigmaSense-Event</code>, <code className="mx-1">X-SigmaSense-Delivery</code>,
              <code className="mx-1">X-SigmaSense-Timestamp</code> and <code className="mx-1">X-SigmaSense-Signature</code>.
            </p>
            <p className="mt-2">To check a request came from SigmaSense, compute an HMAC-SHA256 of <code>timestamp + "." + raw body</code> with the webhook's signing secret and compare it with the signature:</p>
            <pre className="theme-static mt-2 overflow-x-auto rounded-lg bg-slate-900 p-4 text-xs leading-5 text-slate-100">{`// Node.js
const crypto = require('crypto');
const expected = 'v1=' + crypto.createHmac('sha256', SIGNING_SECRET)
  .update(req.headers['x-sigmasense-timestamp'] + '.' + rawBody).digest('hex');
const valid = crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(req.headers['x-sigmasense-signature']));`}</pre>
          </div>
          {webhooks.map((webhook) => (
            <div key={webhook.id} className="bg-white rounded-xl p-6 border border-gray-200">
              <div className="flex justify-between items-start mb-4">
                <div>
                  <h3 className="text-lg font-semibold text-gray-900">{webhook.name}</h3>
                  <p className="text-sm text-gray-600 mt-1">{webhook.url}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`px-3 py-1 rounded-full text-sm ${
                    webhook.status === 'active' ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-700'
                  }`}>
                    {webhook.status}
                  </span>
                  <button
                    onClick={() => sendTestWebhook(webhook.id)}
                    disabled={testingId === webhook.id || webhook.status !== 'active'}
                    title={webhook.status !== 'active' ? 'Resume the webhook to send a test' : 'Send a test event now'}
                    className="px-3 h-8 flex items-center gap-1 text-sm font-medium text-teal-700 border border-teal-200 hover:bg-teal-50 rounded-lg transition-colors disabled:opacity-50"
                  >
                    <i className={testingId === webhook.id ? 'ri-loader-4-line animate-spin' : 'ri-send-plane-line'}></i>
                    Send test
                  </button>
                  <button
                    title="Recent activity"
                    onClick={() => {
                      setSelectedWebhook(webhook.id);
                      fetchWebhookLogs(webhook.id);
                    }}
                    className="w-8 h-8 flex items-center justify-center text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
                  >
                    <i className="ri-history-line"></i>
                  </button>
                  <button
                    onClick={() => toggleWebhookStatus(webhook.id, webhook.status)}
                    className="w-8 h-8 flex items-center justify-center text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
                  >
                    <i className={`ri-${webhook.status === 'active' ? 'pause' : 'play'}-line`}></i>
                  </button>
                  <button
                    onClick={() => deleteWebhook(webhook.id)}
                    className="w-8 h-8 flex items-center justify-center text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                  >
                    <i className="ri-delete-bin-line"></i>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-4 mb-4">
                <div>
                  <p className="text-sm text-gray-600">Events</p>
                  <div className="flex flex-wrap gap-1 mt-1">
                    {webhook.events.map((event) => (
                      <span key={event} className="px-2 py-1 bg-purple-100 text-purple-700 text-xs rounded">
                        {event}
                      </span>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="text-sm text-gray-600">Delivered (30 days)</p>
                  <p className="text-sm font-medium text-gray-900">
                    {(() => {
                      const st = deliveryStats[webhook.id];
                      if (!st || st.sent + st.failed === 0) return st?.pending ? `${st.pending} waiting` : 'None yet';
                      return `${st.sent} of ${st.sent + st.failed} (${Math.round((st.sent / (st.sent + st.failed)) * 100)}%)${st.pending ? ` · ${st.pending} waiting` : ''}`;
                    })()}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-gray-600">Signing secret</p>
                  <div className="flex items-center gap-2 text-sm">
                    <code className="font-mono text-gray-800">{revealedSecret === webhook.id ? webhook.secret : 'whsec_••••••••'}</code>
                    <button onClick={() => setRevealedSecret(revealedSecret === webhook.id ? null : webhook.id)} className="text-teal-700 hover:underline">
                      {revealedSecret === webhook.id ? 'Hide' : 'Show'}
                    </button>
                    {revealedSecret === webhook.id && <button onClick={() => copyToClipboard(webhook.secret)} className="text-teal-700 hover:underline">Copy</button>}
                  </div>
                </div>
                <div>
                  <p className="text-sm text-gray-600">Last attempt</p>
                  <p className="text-sm font-medium text-gray-900">
                    {webhook.last_triggered_at ? new Date(webhook.last_triggered_at).toLocaleString() : 'Never'}
                  </p>
                </div>
              </div>

              {selectedWebhook === webhook.id && webhookLogs.length === 0 && (
                <p className="mt-4 pt-4 border-t border-gray-200 text-sm text-gray-500">No deliveries yet.</p>
              )}
              {selectedWebhook === webhook.id && webhookLogs.length > 0 && (
                <div className="mt-4 pt-4 border-t border-gray-200">
                  <h4 className="text-sm font-semibold text-gray-900 mb-3">Recent Activity</h4>
                  <div className="space-y-2 max-h-60 overflow-y-auto">
                    {webhookLogs.map((log) => (
                      <div key={log.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                        <div className="flex items-center gap-3">
                          <i className={`ri-${log.status === 'success' ? 'checkbox-circle' : 'close-circle'}-line text-lg ${
                            log.status === 'success' ? 'text-emerald-600' : 'text-rose-600'
                          }`}></i>
                          <div>
                            <p className="text-sm font-medium text-gray-900">
                              {log.event_type}
                              {log.response_payload?.status !== undefined && <span className="ml-2 text-xs text-gray-500">HTTP {log.response_payload.status}</span>}
                            </p>
                            {log.error_message && (
                              <p className="text-xs text-rose-600">{log.error_message}</p>
                            )}
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="text-xs text-gray-600">
                            {new Date(log.created_at).toLocaleString()}
                          </p>
                          {log.response_time_ms != null && (
                            <p className="text-xs text-gray-500">{log.response_time_ms} ms</p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))}

          {webhooks.length === 0 && (
            <div className="text-center py-12 bg-white rounded-xl border border-gray-200">
              <i className="ri-webhook-line text-6xl text-gray-300 mb-4"></i>
              <p className="text-gray-600">No webhooks yet. Create your first webhook to get started.</p>
            </div>
          )}
        </div>
      )}

      {createdKey && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" role="dialog" aria-modal="true">
          <div className="bg-white rounded-xl max-w-lg w-full p-6">
            <h2 className="text-xl font-bold text-gray-900">Your new API key</h2>
            <p className="mt-2 text-sm text-amber-800 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
              Copy it now. For security SigmaSense keeps only a fingerprint, so it cannot show this key again.
            </p>
            <div className="mt-4 flex items-center gap-2">
              <code className="flex-1 break-all rounded bg-gray-100 px-3 py-2 font-mono text-sm text-gray-900">{createdKey}</code>
              <button onClick={() => copyToClipboard(createdKey)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium hover:bg-gray-50">Copy</button>
            </div>
            <button onClick={() => setCreatedKey(null)} className="mt-6 w-full rounded-lg bg-teal-600 px-6 py-3 font-medium text-white hover:bg-teal-700">I have saved it</button>
          </div>
        </div>
      )}

      {/* API Key Modal */}
      {showAPIModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl max-w-lg w-full">
            <div className="p-6 border-b border-gray-200">
              <h2 className="text-2xl font-bold text-gray-900">Create API Key</h2>
            </div>

            <form onSubmit={handleCreateAPIKey} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Key Name *</label>
                <input
                  type="text"
                  required
                  value={apiFormData.name}
                  onChange={(e) => setApiFormData({ ...apiFormData, name: e.target.value })}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm"
                  placeholder="e.g., Production API Key"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Permissions *</label>
                <div className="space-y-2">
                  {availablePermissions.map((perm) => (
                    <label key={perm} className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={apiFormData.permissions.includes(perm)}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setApiFormData({ ...apiFormData, permissions: [...apiFormData.permissions, perm] });
                          } else {
                            setApiFormData({ ...apiFormData, permissions: apiFormData.permissions.filter(p => p !== perm) });
                          }
                        }}
                        className="rounded border-gray-300 text-teal-600 focus:ring-teal-500"
                      />
                      <span className="text-sm text-gray-700">{perm} <span className="text-gray-500">— send readings to your metrics</span></span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Expiration Date (Optional)</label>
                <input
                  type="date"
                  value={apiFormData.expires_at}
                  onChange={(e) => setApiFormData({ ...apiFormData, expires_at: e.target.value })}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm"
                />
              </div>

              <div className="flex gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => {
                    setShowAPIModal(false);
                    setApiFormData({ name: '', permissions: ['write:metrics'], expires_at: '' });
                  }}
                  className="flex-1 px-6 py-3 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors whitespace-nowrap"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 px-6 py-3 bg-teal-600 text-white rounded-lg hover:bg-teal-700 transition-colors whitespace-nowrap"
                >
                  Create Key
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Webhook Modal */}
      {showWebhookModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl max-w-lg w-full">
            <div className="p-6 border-b border-gray-200">
              <h2 className="text-2xl font-bold text-gray-900">Create Webhook</h2>
            </div>

            <form onSubmit={handleCreateWebhook} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Webhook Name *</label>
                <input
                  type="text"
                  required
                  value={webhookFormData.name}
                  onChange={(e) => setWebhookFormData({ ...webhookFormData, name: e.target.value })}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm"
                  placeholder="e.g., Slack Notifications"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Webhook URL *</label>
                <input
                  type="url"
                  required
                  value={webhookFormData.url}
                  onChange={(e) => setWebhookFormData({ ...webhookFormData, url: e.target.value })}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm"
                  placeholder="https://example.com/sigmasense-webhook"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Events *</label>
                <div className="space-y-2">
                  {availableEvents.map((event) => (
                    <label key={event} className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={webhookFormData.events.includes(event)}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setWebhookFormData({ ...webhookFormData, events: [...webhookFormData.events, event] });
                          } else {
                            setWebhookFormData({ ...webhookFormData, events: webhookFormData.events.filter(ev => ev !== event) });
                          }
                        }}
                        className="rounded border-gray-300 text-teal-600 focus:ring-teal-500"
                      />
                      <span className="text-sm text-gray-700"><code>{event}</code> <span className="text-gray-500">— {EVENT_HELP[event]}</span></span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Retry Count</label>
                  <input
                    type="number"
                    min="0"
                    max="10"
                    value={webhookFormData.retry_count}
                    onChange={(e) => setWebhookFormData({ ...webhookFormData, retry_count: parseInt(e.target.value) })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Timeout (seconds)</label>
                  <input
                    type="number"
                    min="5"
                    max="120"
                    value={webhookFormData.timeout}
                    onChange={(e) => setWebhookFormData({ ...webhookFormData, timeout: parseInt(e.target.value) })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm"
                  />
                </div>
              </div>

              <div className="flex gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => {
                    setShowWebhookModal(false);
                    setWebhookFormData({ name: '', url: '', events: [], retry_count: 3, timeout: 30 });
                  }}
                  className="flex-1 px-6 py-3 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors whitespace-nowrap"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 px-6 py-3 bg-teal-600 text-white rounded-lg hover:bg-teal-700 transition-colors whitespace-nowrap"
                >
                  Create Webhook
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}