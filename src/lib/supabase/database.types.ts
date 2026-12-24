export type OrganizationRole = "owner" | "admin" | "member";
export type LeadStatus =
  "new" | "contacted" | "qualified" | "converted" | "lost";
export type LeadTemperature = "hot" | "warm" | "cold";
export type FollowupStatus = "pending" | "completed" | "cancelled";
export type EmailDraftStatus = "draft" | "approved" | "rejected" | "sent";

type Table<Row, Insert, Update> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

export type Database = {
  public: {
    Tables: {
      organizations: Table<
        {
          id: string;
          name: string;
          slug: string;
          created_at: string;
          updated_at: string;
        },
        {
          id?: string;
          name: string;
          slug: string;
          created_at?: string;
          updated_at?: string;
        },
        {
          id?: string;
          name?: string;
          slug?: string;
          created_at?: string;
          updated_at?: string;
        }
      >;
      organization_members: Table<
        {
          id: string;
          organization_id: string;
          user_id: string;
          role: OrganizationRole;
          created_at: string;
        },
        {
          id?: string;
          organization_id: string;
          user_id: string;
          role?: OrganizationRole;
          created_at?: string;
        },
        {
          id?: string;
          organization_id?: string;
          user_id?: string;
          role?: OrganizationRole;
          created_at?: string;
        }
      >;
      leads: Table<
        {
          id: string;
          organization_id: string;
          name: string;
          email: string;
          phone: string | null;
          company: string | null;
          source: string | null;
          message: string | null;
          status: LeadStatus;
          temperature: LeadTemperature;
          assigned_to: string | null;
          created_at: string;
          updated_at: string;
        },
        {
          id?: string;
          organization_id: string;
          name: string;
          email: string;
          phone?: string | null;
          company?: string | null;
          source?: string | null;
          message?: string | null;
          status?: LeadStatus;
          temperature?: LeadTemperature;
          assigned_to?: string | null;
          created_at?: string;
          updated_at?: string;
        },
        {
          id?: string;
          organization_id?: string;
          name?: string;
          email?: string;
          phone?: string | null;
          company?: string | null;
          source?: string | null;
          message?: string | null;
          status?: LeadStatus;
          temperature?: LeadTemperature;
          assigned_to?: string | null;
          created_at?: string;
          updated_at?: string;
        }
      >;
      followup_tasks: Table<
        {
          id: string;
          organization_id: string;
          lead_id: string;
          assigned_to: string | null;
          title: string;
          description: string | null;
          due_at: string;
          status: FollowupStatus;
          created_at: string;
          updated_at: string;
        },
        {
          id?: string;
          organization_id: string;
          lead_id: string;
          assigned_to?: string | null;
          title: string;
          description?: string | null;
          due_at: string;
          status?: FollowupStatus;
          created_at?: string;
          updated_at?: string;
        },
        {
          id?: string;
          organization_id?: string;
          lead_id?: string;
          assigned_to?: string | null;
          title?: string;
          description?: string | null;
          due_at?: string;
          status?: FollowupStatus;
          created_at?: string;
          updated_at?: string;
        }
      >;
      email_drafts: Table<
        {
          id: string;
          organization_id: string;
          lead_id: string;
          subject: string;
          body: string;
          status: EmailDraftStatus;
          created_at: string;
          updated_at: string;
        },
        {
          id?: string;
          organization_id: string;
          lead_id: string;
          subject: string;
          body: string;
          status?: EmailDraftStatus;
          created_at?: string;
          updated_at?: string;
        },
        {
          id?: string;
          organization_id?: string;
          lead_id?: string;
          subject?: string;
          body?: string;
          status?: EmailDraftStatus;
          created_at?: string;
          updated_at?: string;
        }
      >;
    };
    Views: Record<string, never>;
    Functions: {
      create_organization_with_owner: {
        Args: { p_name: string; p_slug: string };
        Returns: string;
      };
      add_organization_member: {
        Args: {
          p_organization_id: string;
          p_user_id: string;
          p_role: OrganizationRole;
        };
        Returns: undefined;
      };
      set_organization_member_role: {
        Args: {
          p_organization_id: string;
          p_user_id: string;
          p_role: OrganizationRole;
        };
        Returns: undefined;
      };
      remove_organization_member: {
        Args: { p_organization_id: string; p_user_id: string };
        Returns: undefined;
      };
      list_organization_member_options: {
        Args: { p_organization_id: string };
        Returns: {
          user_id: string;
          role: OrganizationRole;
          email: string | null;
          full_name: string | null;
        }[];
      };
      get_lead_stats: {
        Args: { p_organization_id: string };
        Returns: {
          total_leads: number;
          new_leads: number;
          qualified_leads: number;
          converted_leads: number;
          hot_leads: number;
        }[];
      };
    };
    Enums: {
      organization_role: OrganizationRole;
      lead_status: LeadStatus;
      lead_temperature: LeadTemperature;
      followup_status: FollowupStatus;
      email_draft_status: EmailDraftStatus;
    };
    CompositeTypes: Record<string, never>;
  };
};
