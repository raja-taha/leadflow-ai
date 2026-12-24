import type {
  LeadStatus,
  LeadTemperature,
} from "@/lib/supabase/database.types";

export const FOLLOWUP_DELAY_HOURS: Record<LeadTemperature, number> = {
  hot: 4,
  warm: 48,
  cold: 168,
};

export function shouldRecommendFollowup(status: LeadStatus): boolean {
  return status !== "converted" && status !== "lost";
}

export function defaultFollowupDelayHours(
  temperature: LeadTemperature,
  status: LeadStatus,
): number | null {
  if (!shouldRecommendFollowup(status)) {
    return null;
  }
  if (temperature === "cold" && status === "new") {
    return FOLLOWUP_DELAY_HOURS.cold;
  }
  return FOLLOWUP_DELAY_HOURS[temperature];
}

export function suggestedFollowupAt(
  temperature: LeadTemperature,
  status: LeadStatus,
  now: Date = new Date(),
): string | null {
  const hours = defaultFollowupDelayHours(temperature, status);
  if (hours === null) {
    return null;
  }
  return new Date(now.getTime() + hours * 60 * 60 * 1000).toISOString();
}
