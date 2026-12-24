import type { z } from "zod";
import type { Database, OrganizationRole } from "@/lib/supabase/database.types";
import type {
  leadListQuerySchema,
  leadMutationSchema,
} from "@/services/lead.validation";

export type Lead = Database["public"]["Tables"]["leads"]["Row"];
export type LeadInput = z.infer<typeof leadMutationSchema>;
export type LeadListQuery = z.infer<typeof leadListQuerySchema>;

export type LeadMemberOption = {
  user_id: string;
  role: OrganizationRole;
  email: string | null;
  full_name: string | null;
};

export type LeadStats = {
  total_leads: number;
  new_leads: number;
  qualified_leads: number;
  converted_leads: number;
  hot_leads: number;
};

export type LeadOverview = {
  leads: Lead[];
  members: LeadMemberOption[];
  stats: LeadStats;
  totalCount: number;
  page: number;
  pageSize: number;
};

export type DashboardSummary = {
  stats: LeadStats;
  recentLeads: Lead[];
};
