/**
 * Shared settings for the client onboarding form (client-safe: used by the
 * public form and by the server validation, so both always agree).
 */

export const ONBOARDING_LIMITS = {
  businessName: 80,
  website: 300,
  contactName: 120,
  phone: 32,
  services: 4_000,
  serviceArea: 500,
  hours: 500,
  faqs: 6_000,
  notes: 2_000,
} as const;

export type OnboardingStatus = "open" | "submitted" | "cancelled";

export const ONBOARDING_STATUS_LABELS: Record<OnboardingStatus, string> = {
  open: "Waiting for client",
  submitted: "Submitted",
  cancelled: "Cancelled",
};

/** What the client fills in. Stored as-is and turned into the assistant's knowledge. */
export interface OnboardingAnswers {
  businessName: string;
  website: string | null;
  contactName: string;
  phone: string | null;
  services: string;
  serviceArea: string;
  hours: string;
  faqs: string;
  leadEmail: string;
  brandColor: string;
  notes: string;
}

/** Values pre-filled in the form for the client (from the client record or typed by the admin). */
export interface OnboardingPrefill {
  businessName: string;
  website: string;
  contactName: string;
  email: string;
}
