import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from './AuthContext';

/** What the organization's plan allows, from public.ss_org_entitlements. */
export interface Entitlements {
  source: 'exempt' | 'subscription' | 'trial' | 'expired';
  plan: 'starter' | 'professional' | 'enterprise' | null;
  read_only: boolean;
  seat_limit: number | null;
  project_limit: number | null;
  api_access: boolean;
  seats_used: number;
  projects_active: number;
  trial_ends_at: string | null;
  subscription_status: string | null;
  subscription_trial_end: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  billing_period: 'monthly' | 'annual' | null;
}

interface PlanContextValue {
  entitlements: Entitlements | null;
  loading: boolean;
  refresh: () => Promise<void>;
  /** True when the org can't make changes (trial over, no plan). */
  readOnly: boolean;
  canAddSeat: boolean;
  canAddProject: boolean;
  /** Whole days left in the free trial, or null when not on the free trial. */
  trialDaysLeft: number | null;
}

const PlanContext = createContext<PlanContextValue | undefined>(undefined);

const DAY = 24 * 60 * 60 * 1000;

export function PlanProvider({ children }: { children: React.ReactNode }) {
  const { organizationId } = useAuth();
  const [entitlements, setEntitlements] = useState<Entitlements | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!organizationId) {
      setEntitlements(null);
      setLoading(false);
      return;
    }
    const { data, error } = await supabase.rpc('ss_org_entitlements', { p_org: organizationId });
    if (!error && data) setEntitlements(data as Entitlements);
    setLoading(false);
  }, [organizationId]);

  useEffect(() => {
    setLoading(true);
    refresh();
  }, [refresh]);

  // Pick up changes made elsewhere (Stripe tab, another admin) when people come back.
  useEffect(() => {
    const onFocus = () => refresh();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refresh]);

  const e = entitlements;
  const trialDaysLeft =
    e?.source === 'trial' && e.trial_ends_at
      ? Math.max(0, Math.ceil((new Date(e.trial_ends_at).getTime() - Date.now()) / DAY))
      : null;

  const value: PlanContextValue = {
    entitlements: e,
    loading,
    refresh,
    readOnly: !!e?.read_only,
    canAddSeat: !e || (!e.read_only && (e.seat_limit === null || e.seats_used < e.seat_limit)),
    canAddProject: !e || (!e.read_only && (e.project_limit === null || e.projects_active < e.project_limit)),
    trialDaysLeft,
  };

  return <PlanContext.Provider value={value}>{children}</PlanContext.Provider>;
}

/** Works outside the provider too (returns permissive defaults), so shared components stay safe. */
export function usePlan(): PlanContextValue {
  const ctx = useContext(PlanContext);
  return (
    ctx ?? {
      entitlements: null,
      loading: false,
      refresh: async () => {},
      readOnly: false,
      canAddSeat: true,
      canAddProject: true,
      trialDaysLeft: null,
    }
  );
}

/** Turns a Supabase error from a plan guard into its message, or null if it's something else. */
export function planLimitMessage(error: unknown): string | null {
  const err = error as { hint?: string; message?: string } | null;
  return err?.hint === 'plan_limit' && err.message ? err.message : null;
}
