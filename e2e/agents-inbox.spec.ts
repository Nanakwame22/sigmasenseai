import { expect, test } from '@playwright/test';
import { FakeSupabase, ORG_ID } from './fakeSupabase';

const proposal = (id: string, title: string, kind = 'create_action_item') => ({
  id, organization_id: ORG_ID, investigation_id: 'inv-1', agent: 'follow_through', kind, title,
  description: 'Readmissions rose for three weeks in a row.', rationale: 'No open action item covers it.',
  priority: 'high', status: 'proposed', subject_table: null, subject_id: null, payload: {},
  created_at: new Date(Date.now() - 3_600_000).toISOString(), decided_at: null,
});

function withInbox() {
  const fake = new FakeSupabase({
    tables: {
      ai_investigation_actions: [
        proposal('act-approve', 'Open an action item for 30-day readmissions'),
        proposal('act-reject', 'Start a root-cause analysis for ED wait times', 'start_root_cause'),
      ],
    },
    functions: {
      // ai-assist decides the action and records it, as the real function does.
      'ai-assist': (body) => {
        const row = fake.tables.ai_investigation_actions.find((r) => r.id === body.action_id);
        if (row) Object.assign(row, { status: body.decision === 'approve' ? 'approved' : 'dismissed', decided_at: new Date().toISOString() });
        return { status: row?.status ?? 'failed' };
      },
    },
  });
  return fake;
}

test('the inbox lists what the agents propose @phone', async ({ page }) => {
  const fake = withInbox();
  await fake.install(page, { signedIn: true });
  await page.goto('/dashboard/agents');
  await expect(page.getByRole('heading', { name: 'Open an action item for 30-day readmissions' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Start a root-cause analysis for ED wait times' })).toBeVisible();
});

test('approving and rejecting a proposal sends the decision and clears it from the inbox', async ({ page }) => {
  const fake = withInbox();
  await fake.install(page, { signedIn: true });
  await page.goto('/dashboard/agents');

  const approveCard = page.getByRole('listitem').filter({ hasText: 'Open an action item for 30-day readmissions' });
  await approveCard.getByRole('button', { name: 'Approve' }).click();
  await expect(page.getByText('Approved and carried out')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Open an action item for 30-day readmissions' })).toBeHidden();

  const rejectCard = page.getByRole('listitem').filter({ hasText: 'Start a root-cause analysis for ED wait times' });
  await rejectCard.getByRole('button', { name: 'Reject' }).click();
  await expect(page.getByText('Proposal rejected')).toBeVisible();

  const decisions = fake.functionCalls.filter((c) => c.name === 'ai-assist').map((c) => [c.body.action_id, c.body.decision]);
  expect(decisions).toEqual([['act-approve', 'approve'], ['act-reject', 'dismiss']]);
});
