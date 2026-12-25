// Slack and Microsoft Teams messages for new agent inbox items.
//
// People paste an incoming-webhook address in their alert settings (the
// database only accepts real Slack and Teams addresses). Messages link to the
// inbox rather than approving from the chat: an approval runs with the
// approver's own permissions and is audit-logged, so it needs them signed in.

export type ChatKind = 'slack' | 'teams';

export interface ChatItem {
  title: string;
  priority: string;
  agent: string;
  kind: string;
}

const AGENT_NAMES: Record<string, string> = {
  investigator: 'Alert investigator', follow_through: 'Follow-through', triage: 'Alert triage', data_steward: 'Data steward',
  project_copilot: 'Project co-pilot', early_warning: 'Early warning', sustain: 'Sustain', analyst: 'Delegated analyst',
};
const PRIORITY_ORDER: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };
const MAX_LISTED = 5;

/** Which chat service a webhook belongs to, or null if it isn't an allowed Slack/Teams webhook. */
export function chatKind(raw: string | null | undefined): ChatKind | null {
  if (!raw) return null;
  let url: URL;
  try { url = new URL(raw.trim()); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) return null;
  const host = url.hostname.toLowerCase();
  if (host === 'hooks.slack.com') return 'slack';
  if (/^[a-z0-9-]+\.webhook\.office\.com$/.test(host) || /^[a-z0-9.-]+\.logic\.azure\.com$/.test(host) || /^[a-z0-9.-]+\.api\.powerplatform\.com$/.test(host)) return 'teams';
  return null;
}

/** Slack mrkdwn needs &, < and > escaped. */
const slackEsc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The message body for a batch of new inbox items. */
export function agentItemsMessage(kind: ChatKind, orgName: string, items: ChatItem[], siteUrl: string) {
  const sorted = [...items].sort((a, b) => (PRIORITY_ORDER[a.priority] ?? 9) - (PRIORITY_ORDER[b.priority] ?? 9));
  const listed = sorted.slice(0, MAX_LISTED);
  const more = items.length - listed.length;
  const decisions = items.filter((i) => i.kind !== 'notice').length;
  const headline = `${items.length} new item${items.length === 1 ? '' : 's'} from the SigmaSense agents in ${orgName}` +
    (decisions ? ` (${decisions} need${decisions === 1 ? 's' : ''} a decision)` : '');
  const link = `${siteUrl.replace(/\/$/, '')}/dashboard/agents`;
  const line = (i: ChatItem) => `${i.priority.toUpperCase()} · ${i.title} — ${AGENT_NAMES[i.agent] ?? i.agent}`;

  if (kind === 'slack') {
    return {
      text: headline,
      blocks: [
        { type: 'section', text: { type: 'mrkdwn', text: `*${slackEsc(headline)}*` } },
        { type: 'section', text: { type: 'mrkdwn', text: listed.map((i) => `• ${slackEsc(line(i))}`).join('\n') + (more > 0 ? `\n…and ${more} more` : '') } },
        { type: 'actions', elements: [{ type: 'button', text: { type: 'plain_text', text: 'Review in SigmaSense' }, url: link }] },
      ],
    };
  }
  return {
    type: 'message',
    attachments: [{
      contentType: 'application/vnd.microsoft.card.adaptive',
      content: {
        $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
        type: 'AdaptiveCard',
        version: '1.4',
        body: [
          { type: 'TextBlock', text: headline, weight: 'Bolder', wrap: true },
          ...listed.map((i) => ({ type: 'TextBlock', text: `• ${line(i)}`, wrap: true, spacing: 'Small' })),
          ...(more > 0 ? [{ type: 'TextBlock', text: `…and ${more} more`, isSubtle: true, spacing: 'Small' }] : []),
        ],
        actions: [{ type: 'Action.OpenUrl', title: 'Review in SigmaSense', url: link }],
      },
    }],
  };
}

/** Posts to each distinct allowed webhook. Never throws; returns how many posts succeeded. */
export async function postAgentItems(
  webhooks: string[], orgName: string, items: ChatItem[], siteUrl: string, fetchImpl: typeof fetch = fetch,
): Promise<{ sent: number; failed: number }> {
  let sent = 0, failed = 0;
  if (!items.length) return { sent, failed };
  for (const url of [...new Set(webhooks.map((w) => w.trim()))]) {
    const kind = chatKind(url);
    if (!kind) continue;
    try {
      const res = await fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(agentItemsMessage(kind, orgName, items, siteUrl)),
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) sent++; else failed++;
    } catch {
      failed++;
    }
  }
  return { sent, failed };
}
