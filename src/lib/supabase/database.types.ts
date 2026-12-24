export type OrganizationRole = "owner" | "admin" | "member";
export type LeadStatus =
  "new" | "contacted" | "qualified" | "converted" | "lost";
export type LeadTemperature = "hot" | "warm" | "cold";
export type FollowupStatus = "pending" | "completed" | "cancelled" | "paused";
export type FollowupPriority = "low" | "medium" | "high";
export type FollowupSource = "manual" | "ai_recommendation";
export type FollowupRecommendationStatus =
  "pending" | "scheduled" | "dismissed" | "skipped";
export type FollowupRecommendedAction =
  | "request_additional_information"
  | "schedule_discovery_call"
  | "send_approved_response"
  | "check_still_interested"
  | "follow_up_unanswered_inquiry"
  | "close_or_deprioritize";
export type NotificationKind =
  | "followup_due_today"
  | "followup_overdue"
  | "followup_assigned"
  | "followup_completed"
  | "lead_replied";
export type InboundEmailStatus =
  "pending" | "matched" | "unmatched" | "ignored" | "skipped";
export type EmailDraftStatus = "draft" | "approved" | "rejected" | "sent";
export type EmailDraftTone =
  "professional" | "friendly" | "conversational" | "persuasive" | "formal";
export type EmailDraftObjective =
  | "answer_inquiry"
  | "request_missing_information"
  | "schedule_discovery_call"
  | "initial_project_discussion"
  | "follow_up";
export type LeadQualificationStatus = "pending" | "completed" | "failed";
export type AIUsageStatus =
  | "succeeded"
  | "failed"
  | "rate_limited"
  | "timed_out"
  | "invalid_output"
  | "persistence_failed";
export type QualificationErrorCode =
  | "provider_error"
  | "rate_limited"
  | "timed_out"
  | "invalid_output"
  | "interrupted"
  | "persistence_error";
export type GmailConnectionScope = "member" | "organization";
export type GmailConnectionStatus =
  "connected" | "disconnected" | "revoked" | "error";
export type EmailSendStatus =
  "pending" | "sending" | "sent" | "failed" | "unknown";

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
          timezone: string;
          created_at: string;
          updated_at: string;
        },
        {
          id?: string;
          name: string;
          slug: string;
          timezone?: string;
          created_at?: string;
          updated_at?: string;
        },
        {
          id?: string;
          name?: string;
          slug?: string;
          timezone?: string;
          created_at?: string;
          updated_at?: string;
        }
      >;
      organization_profiles: Table<
        {
          organization_id: string;
          business_name: string | null;
          business_description: string | null;
          website_url: string | null;
          services_offered: string | null;
          target_audience: string | null;
          email_signature: string | null;
          default_email_tone: EmailDraftTone | null;
          created_at: string;
          updated_at: string;
        },
        {
          organization_id: string;
          business_name?: string | null;
          business_description?: string | null;
          website_url?: string | null;
          services_offered?: string | null;
          target_audience?: string | null;
          email_signature?: string | null;
          default_email_tone?: EmailDraftTone | null;
          created_at?: string;
          updated_at?: string;
        },
        {
          organization_id?: string;
          business_name?: string | null;
          business_description?: string | null;
          website_url?: string | null;
          services_offered?: string | null;
          target_audience?: string | null;
          email_signature?: string | null;
          default_email_tone?: EmailDraftTone | null;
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
          last_inbound_at: string | null;
          has_replied: boolean;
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
          last_inbound_at?: string | null;
          has_replied?: boolean;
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
          last_inbound_at?: string | null;
          has_replied?: boolean;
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
          priority: FollowupPriority;
          source: FollowupSource;
          recommendation_id: string | null;
          paused_at: string | null;
          pause_reason: string | null;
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
          priority?: FollowupPriority;
          source?: FollowupSource;
          recommendation_id?: string | null;
          paused_at?: string | null;
          pause_reason?: string | null;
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
          priority?: FollowupPriority;
          source?: FollowupSource;
          recommendation_id?: string | null;
          paused_at?: string | null;
          pause_reason?: string | null;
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
          tone: EmailDraftTone | null;
          objective: EmailDraftObjective | null;
          personalization_notes: string[];
          missing_information_warnings: string[];
          created_by: string | null;
          approved_by: string | null;
          approved_at: string | null;
          rejected_by: string | null;
          rejected_at: string | null;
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
          tone?: EmailDraftTone | null;
          objective?: EmailDraftObjective | null;
          personalization_notes?: string[];
          missing_information_warnings?: string[];
          created_by?: string | null;
          approved_by?: string | null;
          approved_at?: string | null;
          rejected_by?: string | null;
          rejected_at?: string | null;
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
          tone?: EmailDraftTone | null;
          objective?: EmailDraftObjective | null;
          personalization_notes?: string[];
          missing_information_warnings?: string[];
          created_by?: string | null;
          approved_by?: string | null;
          approved_at?: string | null;
          rejected_by?: string | null;
          rejected_at?: string | null;
          created_at?: string;
          updated_at?: string;
        }
      >;
      lead_qualifications: Table<
        {
          id: string;
          organization_id: string;
          lead_id: string;
          status: LeadQualificationStatus;
          score: number | null;
          temperature: LeadTemperature | null;
          intent: string | null;
          urgency: "low" | "medium" | "high" | null;
          budget_signal: "unknown" | "low" | "medium" | "high" | null;
          fit: "poor" | "moderate" | "good" | "excellent" | null;
          summary: string | null;
          positive_signals: string[];
          negative_signals: string[];
          missing_information: string[];
          recommended_action: string | null;
          reasoning: string | null;
          model: string | null;
          error_code: QualificationErrorCode | null;
          created_at: string;
          updated_at: string;
        },
        {
          id?: string;
          organization_id: string;
          lead_id: string;
          status?: LeadQualificationStatus;
          score?: number | null;
          temperature?: LeadTemperature | null;
          intent?: string | null;
          urgency?: "low" | "medium" | "high" | null;
          budget_signal?: "unknown" | "low" | "medium" | "high" | null;
          fit?: "poor" | "moderate" | "good" | "excellent" | null;
          summary?: string | null;
          positive_signals?: string[];
          negative_signals?: string[];
          missing_information?: string[];
          recommended_action?: string | null;
          reasoning?: string | null;
          model?: string | null;
          error_code?: QualificationErrorCode | null;
          created_at?: string;
          updated_at?: string;
        },
        {
          id?: string;
          organization_id?: string;
          lead_id?: string;
          status?: LeadQualificationStatus;
          score?: number | null;
          temperature?: LeadTemperature | null;
          intent?: string | null;
          urgency?: "low" | "medium" | "high" | null;
          budget_signal?: "unknown" | "low" | "medium" | "high" | null;
          fit?: "poor" | "moderate" | "good" | "excellent" | null;
          summary?: string | null;
          positive_signals?: string[];
          negative_signals?: string[];
          missing_information?: string[];
          recommended_action?: string | null;
          reasoning?: string | null;
          model?: string | null;
          error_code?: QualificationErrorCode | null;
          created_at?: string;
          updated_at?: string;
        }
      >;
      ai_usage_logs: Table<
        {
          id: string;
          organization_id: string;
          lead_id: string;
          provider: string;
          model: string | null;
          input_tokens: number | null;
          output_tokens: number | null;
          status: AIUsageStatus;
          created_at: string;
        },
        {
          id?: string;
          organization_id: string;
          lead_id: string;
          provider: string;
          model?: string | null;
          input_tokens?: number | null;
          output_tokens?: number | null;
          status: AIUsageStatus;
          created_at?: string;
        },
        {
          id?: string;
          organization_id?: string;
          lead_id?: string;
          provider?: string;
          model?: string | null;
          input_tokens?: number | null;
          output_tokens?: number | null;
          status?: AIUsageStatus;
          created_at?: string;
        }
      >;
      followup_recommendations: Table<
        {
          id: string;
          organization_id: string;
          lead_id: string;
          context_hash: string;
          recommended_action: FollowupRecommendedAction;
          suggested_follow_up_at: string;
          suggested_title: string;
          suggested_description: string | null;
          reason: string;
          priority: FollowupPriority;
          human_review_needed: boolean;
          known_facts: string[];
          assumptions: string[];
          status: FollowupRecommendationStatus;
          model: string | null;
          created_at: string;
          updated_at: string;
        },
        {
          id?: string;
          organization_id: string;
          lead_id: string;
          context_hash: string;
          recommended_action: FollowupRecommendedAction;
          suggested_follow_up_at: string;
          suggested_title: string;
          suggested_description?: string | null;
          reason: string;
          priority: FollowupPriority;
          human_review_needed?: boolean;
          known_facts?: string[];
          assumptions?: string[];
          status?: FollowupRecommendationStatus;
          model?: string | null;
          created_at?: string;
          updated_at?: string;
        },
        {
          id?: string;
          organization_id?: string;
          lead_id?: string;
          context_hash?: string;
          recommended_action?: FollowupRecommendedAction;
          suggested_follow_up_at?: string;
          suggested_title?: string;
          suggested_description?: string | null;
          reason?: string;
          priority?: FollowupPriority;
          human_review_needed?: boolean;
          known_facts?: string[];
          assumptions?: string[];
          status?: FollowupRecommendationStatus;
          model?: string | null;
          created_at?: string;
          updated_at?: string;
        }
      >;
      organization_notifications: Table<
        {
          id: string;
          organization_id: string;
          user_id: string;
          task_id: string | null;
          kind: NotificationKind;
          title: string;
          body: string;
          occurrence_date: string | null;
          read_at: string | null;
          created_at: string;
        },
        {
          id?: string;
          organization_id: string;
          user_id: string;
          task_id?: string | null;
          kind: NotificationKind;
          title: string;
          body: string;
          occurrence_date?: string | null;
          read_at?: string | null;
          created_at?: string;
        },
        {
          id?: string;
          organization_id?: string;
          user_id?: string;
          task_id?: string | null;
          kind?: NotificationKind;
          title?: string;
          body?: string;
          occurrence_date?: string | null;
          read_at?: string | null;
          created_at?: string;
        }
      >;
      gmail_connections: Table<
        {
          id: string;
          organization_id: string;
          user_id: string | null;
          scope: GmailConnectionScope;
          provider: string;
          email_address: string;
          provider_account_id: string;
          encrypted_access_token: string | null;
          encrypted_refresh_token: string | null;
          token_expires_at: string | null;
          status: GmailConnectionStatus;
          granted_scopes: string[];
          history_id: string | null;
          last_sync_at: string | null;
          last_sync_error: string | null;
          sync_status: string;
          sync_locked_at: string | null;
          created_at: string;
          updated_at: string;
        },
        {
          id?: string;
          organization_id: string;
          user_id?: string | null;
          scope?: GmailConnectionScope;
          provider?: string;
          email_address: string;
          provider_account_id: string;
          encrypted_access_token?: string | null;
          encrypted_refresh_token?: string | null;
          token_expires_at?: string | null;
          status?: GmailConnectionStatus;
          granted_scopes?: string[];
          history_id?: string | null;
          last_sync_at?: string | null;
          last_sync_error?: string | null;
          sync_status?: string;
          sync_locked_at?: string | null;
          created_at?: string;
          updated_at?: string;
        },
        {
          id?: string;
          organization_id?: string;
          user_id?: string | null;
          scope?: GmailConnectionScope;
          provider?: string;
          email_address?: string;
          provider_account_id?: string;
          encrypted_access_token?: string | null;
          encrypted_refresh_token?: string | null;
          token_expires_at?: string | null;
          status?: GmailConnectionStatus;
          granted_scopes?: string[];
          history_id?: string | null;
          last_sync_at?: string | null;
          last_sync_error?: string | null;
          sync_status?: string;
          sync_locked_at?: string | null;
          created_at?: string;
          updated_at?: string;
        }
      >;
      email_send_attempts: Table<
        {
          id: string;
          organization_id: string;
          lead_id: string;
          email_draft_id: string;
          gmail_connection_id: string | null;
          sent_by: string | null;
          sender_email: string;
          recipient: string;
          subject: string;
          status: EmailSendStatus;
          provider_message_id: string | null;
          gmail_thread_id: string | null;
          rfc_message_id: string | null;
          error_code: string | null;
          error_message: string | null;
          created_at: string;
          updated_at: string;
        },
        {
          id?: string;
          organization_id: string;
          lead_id: string;
          email_draft_id: string;
          gmail_connection_id?: string | null;
          sent_by?: string | null;
          sender_email: string;
          recipient: string;
          subject: string;
          status?: EmailSendStatus;
          provider_message_id?: string | null;
          gmail_thread_id?: string | null;
          rfc_message_id?: string | null;
          error_code?: string | null;
          error_message?: string | null;
          created_at?: string;
          updated_at?: string;
        },
        {
          id?: string;
          organization_id?: string;
          lead_id?: string;
          email_draft_id?: string;
          gmail_connection_id?: string | null;
          sent_by?: string | null;
          sender_email?: string;
          recipient?: string;
          subject?: string;
          status?: EmailSendStatus;
          provider_message_id?: string | null;
          gmail_thread_id?: string | null;
          rfc_message_id?: string | null;
          error_code?: string | null;
          error_message?: string | null;
          created_at?: string;
          updated_at?: string;
        }
      >;
      inbound_emails: Table<
        {
          id: string;
          organization_id: string;
          gmail_connection_id: string;
          gmail_message_id: string;
          gmail_thread_id: string | null;
          sender_email: string;
          recipient_email: string | null;
          subject: string;
          message_timestamp: string;
          body_text: string;
          in_reply_to: string | null;
          reference_ids: string | null;
          rfc_message_id: string | null;
          lead_id: string | null;
          associated_send_attempt_id: string | null;
          match_method: string | null;
          processing_status: InboundEmailStatus;
          created_at: string;
        },
        {
          id?: string;
          organization_id: string;
          gmail_connection_id: string;
          gmail_message_id: string;
          gmail_thread_id?: string | null;
          sender_email: string;
          recipient_email?: string | null;
          subject?: string;
          message_timestamp: string;
          body_text?: string;
          in_reply_to?: string | null;
          reference_ids?: string | null;
          rfc_message_id?: string | null;
          lead_id?: string | null;
          associated_send_attempt_id?: string | null;
          match_method?: string | null;
          processing_status?: InboundEmailStatus;
          created_at?: string;
        },
        {
          id?: string;
          organization_id?: string;
          gmail_connection_id?: string;
          gmail_message_id?: string;
          gmail_thread_id?: string | null;
          sender_email?: string;
          recipient_email?: string | null;
          subject?: string;
          message_timestamp?: string;
          body_text?: string;
          in_reply_to?: string | null;
          reference_ids?: string | null;
          rfc_message_id?: string | null;
          lead_id?: string | null;
          associated_send_attempt_id?: string | null;
          match_method?: string | null;
          processing_status?: InboundEmailStatus;
          created_at?: string;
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
      complete_lead_qualification: {
        Args: {
          p_qualification_id: string;
          p_score: number;
          p_temperature: LeadTemperature;
          p_intent: string;
          p_urgency: "low" | "medium" | "high";
          p_budget_signal: "unknown" | "low" | "medium" | "high";
          p_fit: "poor" | "moderate" | "good" | "excellent";
          p_summary: string;
          p_positive_signals: string[];
          p_negative_signals: string[];
          p_missing_information: string[];
          p_recommended_action: string;
          p_reasoning: string;
          p_model: string;
        };
        Returns: boolean;
      };
      fail_lead_qualification: {
        Args: {
          p_qualification_id: string;
          p_error_code: QualificationErrorCode;
        };
        Returns: boolean;
      };
      complete_approved_email_send: {
        Args: {
          p_attempt_id: string;
          p_provider_message_id: string;
        };
        Returns: boolean;
      };
    };
    Enums: {
      organization_role: OrganizationRole;
      lead_status: LeadStatus;
      lead_temperature: LeadTemperature;
      followup_status: FollowupStatus;
      email_draft_status: EmailDraftStatus;
      gmail_connection_scope: GmailConnectionScope;
      gmail_connection_status: GmailConnectionStatus;
      email_send_status: EmailSendStatus;
      inbound_email_status: InboundEmailStatus;
    };
    CompositeTypes: Record<string, never>;
  };
};
