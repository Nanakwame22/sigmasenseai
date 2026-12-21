import { supabase } from './supabase';

/**
 * Single source of truth for "which organization is the user working in".
 *
 * AuthContext sets this whenever it loads or switches the organization.
 * Pages and services read it instead of querying user_organizations
 * themselves. Those ad-hoc `.single()` lookups failed (HTTP 406) as soon as a
 * user belonged to more than one organization, and unordered lookups could
 * silently pick a different org than the one on screen.
 */
let activeOrganizationId: string | null = null;
let activeUserId: string | null = null;

export function setActiveOrganization(userId: string | null, organizationId: string | null): void {
  activeUserId = userId;
  activeOrganizationId = userId ? organizationId : null;
}

export function getActiveOrganizationId(): string | null {
  return activeOrganizationId;
}

/**
 * Limit a Supabase query to the active organization when one is known.
 * Row-level security already restricts rows to the user's organizations; this
 * keeps users who belong to several from seeing them mixed together.
 */
export function scopeToActiveOrg<Q>(query: Q): Q {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return activeOrganizationId ? (query as any).eq('organization_id', activeOrganizationId) : query;
}

/** Fields to merge into an insert so the row belongs to the active organization. */
export function activeOrgFields(): { organization_id?: string } {
  return activeOrganizationId ? { organization_id: activeOrganizationId } : {};
}

/** Header telling an edge function which of the caller's organizations to act on. */
export function activeOrgHeaders(): Record<string, string> {
  return activeOrganizationId ? { 'x-organization-id': activeOrganizationId } : {};
}

/**
 * The active organization for this user, or, before AuthContext has resolved
 * it (e.g. a background service starting early), the user's oldest membership.
 * Same rule as AuthContext and the ss_get_org_membership() SQL helper.
 */
export async function resolveOrganizationId(userId?: string | null): Promise<string | null> {
  if (activeOrganizationId && (!userId || userId === activeUserId)) {
    return activeOrganizationId;
  }
  if (!userId) return null;

  const { data, error } = await supabase
    .from('user_organizations')
    .select('organization_id')
    .eq('user_id', userId)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error('Error resolving organization:', error);
    return null;
  }
  return (data?.organization_id as string | undefined) ?? null;
}

/**
 * Drop-in replacement for
 *   supabase.from('user_organizations').select('organization_id').eq('user_id', id).single()
 * returning the same `{ data, error }` shape so call sites keep working.
 */
export async function fetchOrgMembership(
  userId?: string | null
): Promise<{ data: { organization_id: string } | null; error: null }> {
  const organizationId = await resolveOrganizationId(userId);
  return { data: organizationId ? { organization_id: organizationId } : null, error: null };
}
