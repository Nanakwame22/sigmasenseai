// Plan prices shown in the app. Keep in step with the Stripe prices set in the
// STRIPE_*_PRICE_ID secrets and with the pricing section on the home page.
export type PlanId = 'starter' | 'professional';
export type BillingPeriod = 'monthly' | 'annual';

export interface PlanInfo {
  id: PlanId;
  name: string;
  summary: string;
  /** Price per month in USD. Annual is billed as 12 × annual. */
  monthly: number;
  annual: number;
  highlights: string[];
}

export const PLANS: PlanInfo[] = [
  {
    id: 'starter',
    name: 'Starter',
    summary: 'For small teams getting started',
    monthly: 299,
    annual: 249,
    highlights: ['Up to 5 team members', '10 active projects', 'Basic analytics and reporting', 'Email support'],
  },
  {
    id: 'professional',
    name: 'Professional',
    summary: 'For growing teams with advanced needs',
    monthly: 799,
    annual: 665,
    highlights: ['Up to 25 team members', 'Unlimited projects', 'Advanced analytics and AI', 'API access and priority support'],
  },
];

export function planInfo(id: string | null | undefined): PlanInfo | undefined {
  return PLANS.find((p) => p.id === id);
}

export function priceLabel(plan: PlanInfo, period: BillingPeriod): string {
  return period === 'annual'
    ? `$${(plan.annual * 12).toLocaleString()} a year`
    : `$${plan.monthly.toLocaleString()} a month`;
}
