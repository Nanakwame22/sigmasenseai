-- Agent inbox: state notices ("6 metrics stopped reporting", a project's
-- next steps, an overdue reminder) are retired when a newer version replaces
-- them or the problem is gone. 'superseded' keeps them out of the waiting
-- list, the navigation count and the summaries without pretending someone
-- decided them. The agents' next run does the retiring.
alter table public.ai_investigation_actions drop constraint if exists ai_investigation_actions_status_check;
alter table public.ai_investigation_actions add constraint ai_investigation_actions_status_check
  check (status in ('proposed', 'approved', 'dismissed', 'failed', 'superseded'));
