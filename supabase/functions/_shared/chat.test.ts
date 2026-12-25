import { describe, expect, it } from 'vitest';
import { agentItemsMessage, chatKind, postAgentItems, type ChatItem } from './chat';

const items: ChatItem[] = [
  { title: '13 metrics have never received data', priority: 'low', agent: 'data_steward', kind: 'notice' },
  { title: 'Reopen "Add <triage> nurse"', priority: 'high', agent: 'follow_through', kind: 'reopen_action_item' },
];

describe('chatKind', () => {
  it('recognises Slack and Teams webhooks and refuses anything else', () => {
    expect(chatKind('https://hooks.slack.com/services/T0/B0/xyz')).toBe('slack');
    expect(chatKind('https://contoso.webhook.office.com/webhookb2/abc')).toBe('teams');
    expect(chatKind('https://prod-12.westus.logic.azure.com:443/workflows/abc/triggers/manual/paths/invoke?sig=1')).toBe('teams');
    for (const bad of ['http://hooks.slack.com/services/x', 'https://hooks.slack.com.evil.com/x', 'https://evil.com/hooks.slack.com',
      'https://user:pw@hooks.slack.com/x', 'https://169.254.169.254/', 'not a url', null, '']) {
      expect(chatKind(bad as string), String(bad)).toBeNull();
    }
  });
});

describe('agentItemsMessage', () => {
  it('builds a Slack message: decisions counted, highest priority first, text escaped, link to the inbox', () => {
    const m = agentItemsMessage('slack', 'Texas Heath', items, 'https://www.sigmasenseai.com/') as { text: string; blocks: Array<Record<string, any>> };
    expect(m.text).toBe('2 new items from the SigmaSense agents in Texas Heath (1 needs a decision)');
    const list = m.blocks[1].text.text as string;
    expect(list.indexOf('HIGH')).toBeLessThan(list.indexOf('LOW'));
    expect(list).toContain('Add &lt;triage&gt; nurse');
    expect(m.blocks[2].elements[0].url).toBe('https://www.sigmasenseai.com/dashboard/agents');
  });
  it('builds a Teams adaptive card and caps the list', () => {
    const many = Array.from({ length: 8 }, (_, i) => ({ title: `Item ${i}`, priority: 'medium', agent: 'triage', kind: 'dismiss_alerts' }));
    const m = agentItemsMessage('teams', 'Apex', many, 'https://x.test') as any;
    const card = m.attachments[0].content;
    expect(card.type).toBe('AdaptiveCard');
    expect(card.body).toHaveLength(1 + 5 + 1); // headline, 5 items, "and 3 more"
    expect(card.body[6].text).toBe('…and 3 more');
    expect(card.actions[0].url).toBe('https://x.test/dashboard/agents');
  });
});

describe('postAgentItems', () => {
  it('posts once per distinct allowed webhook and skips the rest', async () => {
    const calls: string[] = [];
    const fake = (async (u: string) => { calls.push(u); return new Response('ok'); }) as unknown as typeof fetch;
    const r = await postAgentItems([
      'https://hooks.slack.com/services/A', ' https://hooks.slack.com/services/A', 'https://example.com/hook', 'https://contoso.webhook.office.com/x',
    ], 'Texas Heath', items, 'https://x.test', fake);
    expect(r).toEqual({ sent: 2, failed: 0 });
    expect(calls).toEqual(['https://hooks.slack.com/services/A', 'https://contoso.webhook.office.com/x']);
  });
  it('counts failures without throwing, and sends nothing when there is nothing new', async () => {
    const boom = (async () => { throw new Error('down'); }) as unknown as typeof fetch;
    expect(await postAgentItems(['https://hooks.slack.com/services/A'], 'X', items, 'https://x.test', boom)).toEqual({ sent: 0, failed: 1 });
    expect(await postAgentItems(['https://hooks.slack.com/services/A'], 'X', [], 'https://x.test', boom)).toEqual({ sent: 0, failed: 0 });
  });
});
