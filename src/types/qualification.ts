import type {
  AIUsageStatus,
  LeadQualificationStatus,
  QualificationErrorCode,
} from "@/lib/supabase/database.types";
import type { Database } from "@/lib/supabase/database.types";
import type { QualificationOutput } from "@/services/qualification.validation";

export type LeadQualification =
  Database["public"]["Tables"]["lead_qualifications"]["Row"];

export type QualificationState =
  | {
      status: "not_started";
      result: null;
      errorCode: null;
    }
  | {
      status: LeadQualificationStatus;
      result: QualificationOutput | null;
      errorCode: QualificationErrorCode | null;
      createdAt: string;
      updatedAt: string;
      model: string | null;
    };

export type QualificationActionState = {
  error?: string;
  qualification?: QualificationState;
};

export type AIUsageLogInput = {
  organization_id: string;
  lead_id: string;
  provider: string;
  model: string | null;
  input_tokens: number | null;
  output_tokens: number | null;
  status: AIUsageStatus;
};
