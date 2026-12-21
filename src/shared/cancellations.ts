import type { BookingPaymentPreview, PaymentPolicyRule } from './types.ts';

export interface CancellationReasonOption {
  code: string;
  label: string;
  description: string;
  requiresNote?: boolean;
}

export const CUSTOMER_CANCELLATION_REASONS: CancellationReasonOption[] = [
  {
    code: 'schedule_change',
    label: 'Schedule changed / unavailable at slot',
    description: 'I will not be available at the selected date or time slot.',
  },
  {
    code: 'travel_or_unavailable',
    label: 'Urgent travel / unavailable',
    description: 'Unexpected travel or emergency makes me unavailable for this booking.',
  },
  {
    code: 'booked_by_mistake',
    label: 'Booked by mistake or wrong service',
    description: 'Selected the wrong service, property, or duplicate booking.',
  },
  {
    code: 'issue_resolved',
    label: 'Issue already resolved',
    description: 'The maintenance issue was fixed or is no longer needed.',
  },
  {
    code: 'found_alternative',
    label: 'Made alternative arrangements',
    description: 'Arranged another provider or handle-it-yourself solution.',
  },
  {
    code: 'price_or_policy',
    label: 'Pricing or advance terms not suitable',
    description: 'Prefer a different pricing estimate or payment option.',
  },
  {
    code: 'provider_delayed',
    label: 'Provider running late / delayed response',
    description: 'Partner could not arrive within the expected time window.',
  },
  {
    code: 'other',
    label: 'Other reason',
    description: 'Specify your reason in the note box below.',
    requiresNote: true,
  },
];

export const PROVIDER_INABILITY_REASONS: CancellationReasonOption[] = [
  {
    code: 'medical_emergency',
    label: 'Personal or medical emergency',
    description: 'Unexpected personal emergency preventing visit.',
  },
  {
    code: 'travel_or_vehicle_issue',
    label: 'Vehicle breakdown or severe travel disruption',
    description: 'Unable to reach customer property safely on time.',
  },
  {
    code: 'previous_job_overrun',
    label: 'Previous job overrun / double-booked',
    description: 'Earlier assignment took longer than scheduled.',
  },
  {
    code: 'tools_or_parts_unavailable',
    label: 'Required specialized tools or spare parts unavailable',
    description: 'Cannot complete the scope without unavailable equipment.',
  },
  {
    code: 'equipment_breakdown',
    label: 'Equipment or tool breakdown',
    description: 'Essential diagnostic or repair equipment broke down before arrival.',
  },
  {
    code: 'out_of_scope_safety',
    label: 'Work requires special licensing or unsafe conditions',
    description: 'Site conditions or scope fall outside safe service capability.',
  },
  {
    code: 'customer_unreachable',
    label: 'Customer unreachable after multiple attempts',
    description: 'Could not confirm access or arrival with the customer.',
  },
  {
    code: 'other',
    label: 'Other reason',
    description: 'Provide a clear operational explanation.',
    requiresNote: true,
  },
];

export function validateStructuredCancellationReason(
  actorKind: 'customer' | 'provider' | 'admin',
  reasonCodeRaw: string | undefined,
  reasonTextRaw: string | undefined
): { ok: true; reasonCode: string; reasonLabel: string; reasonText: string } | { ok: false; error: string } {
  const code = String(reasonCodeRaw || '').trim().toLowerCase();
  const text = String(reasonTextRaw || '').trim().slice(0, 480);

  const list =
    actorKind === 'provider'
      ? PROVIDER_INABILITY_REASONS
      : CUSTOMER_CANCELLATION_REASONS;
  const matched = list.find((item) => item.code === code);

  if (!code || (!matched && actorKind !== 'admin')) {
    return {
      ok: false,
      error: 'Please select a valid cancellation reason before proceeding.',
    };
  }

  if (code === 'other' && text.length < 5) {
    return {
      ok: false,
      error: 'Please enter a brief explanation (at least 5 characters) when selecting "Other reason".',
    };
  }

  return {
    ok: true,
    reasonCode: code,
    reasonLabel: matched ? matched.label : 'Administrative cancellation',
    reasonText: text || (matched ? matched.label : 'Administrative cancellation'),
  };
}

export function roundMoney(val: number): number {
  return Math.round((Number(val || 0) + Number.EPSILON) * 100) / 100;
}

export function computeBookingPaymentPreview(
  rule: PaymentPolicyRule,
  baseOrderAmount: number
): BookingPaymentPreview {
  const subtotal = Math.max(0, roundMoney(baseOrderAmount));
  const platformFeeFlat = Math.max(0, roundMoney(rule.platformFeeFlat));
  const platformFeePercentAmt =
    rule.platformFeePercent > 0 ? roundMoney((subtotal * rule.platformFeePercent) / 100) : 0;
  const platformFeeAmount = roundMoney(platformFeeFlat + platformFeePercentAmt);
  const totalPayable = roundMoney(subtotal + platformFeeAmount);

  let minimumAdvanceAmount = 0;
  if (rule.advanceType === 'flat') {
    minimumAdvanceAmount = Math.min(totalPayable, Math.max(0, roundMoney(rule.advanceValue)));
  } else if (rule.advanceType === 'percent') {
    minimumAdvanceAmount = Math.min(
      totalPayable,
      Math.max(0, roundMoney((totalPayable * rule.advanceValue) / 100))
    );
  }

  const remainingOnSite = Math.max(0, roundMoney(totalPayable - minimumAdvanceAmount));

  return {
    ruleId: rule.id,
    ruleName: rule.name,
    description: rule.description,
    subtotal,
    platformFeeAmount,
    totalPayable,
    advanceType: rule.advanceType,
    advanceValue: rule.advanceValue,
    minimumAdvanceAmount,
    advanceCompulsory: rule.advanceCompulsory && minimumAdvanceAmount > 0,
    payOnSiteAllowed: rule.payOnSiteAllowed,
    upiManualAllowed: rule.upiManualAllowed,
    onlineAllowed: rule.onlineAllowed,
    remainingAfterAdvance: remainingOnSite,
  };
}
