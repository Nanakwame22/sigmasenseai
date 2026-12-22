-- Values the app writes that the database's check constraints rejected.
-- Both changes only widen the allowed lists; every existing value stays valid.

-- Team: invitations and the Team page use owner / admin / manager / analyst /
-- viewer, but memberships only accepted admin / org_leader / process_owner /
-- team_member. Anyone invited as anything but Admin could never join, and
-- changing a member's role failed.
alter table public.user_organizations drop constraint if exists user_organizations_role_check;
alter table public.user_organizations add constraint user_organizations_role_check
  check (role in ('owner', 'admin', 'manager', 'analyst', 'viewer', 'org_leader', 'process_owner', 'team_member'));

-- Data Quality: a check's status shows its latest result (pending until first
-- run, then passed / warning / failed). Only active / inactive / failed were
-- allowed, so creating a check and recording a passed run both failed.
alter table public.data_quality_checks drop constraint if exists data_quality_checks_status_check;
alter table public.data_quality_checks add constraint data_quality_checks_status_check
  check (status in ('pending', 'passed', 'warning', 'failed', 'active', 'inactive'));
