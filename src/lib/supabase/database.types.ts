export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      professional_profiles: {
        Row: { user_id: string; headline: string; bio: string | null; education: string | null; experience: string | null; modalities: string[]; modes: string[]; updated_at: string }
        Insert: never
        Update: never
        Relationships: []
      }
      account_goals: {
        Row: { user_id: string; goal: string; updated_at: string }
        Insert: never
        Update: never
        Relationships: []
      }
      account_contacts: {
        Row: { user_id: string; phone: string; phone_verified_at: string | null; updated_at: string }
        Insert: never
        Update: { phone?: string }
        Relationships: []
      }
      account_locations: {
        Row: { user_id: string; uf: string; city: string; neighborhood: string | null; lat: number | null; lng: number | null; updated_at: string }
        Insert: never
        Update: never
        Relationships: []
      }
      feed_videos: {
        Row: { id: string; professional_id: string; youtube_id: string | null; storage_path?: string | null; title: string; description: string | null; status: string; review_reason: string | null; reviewed_by: string | null; reviewed_at: string | null; approved_at: string | null; created_at: string }
        Insert: never
        Update: never
        Relationships: []
      }
      booking_reservations: {
        Row: {
          id: string
          request_id: string
          student_id: string
          professional_id: string
          starts_at: string
          ends_at: string
          status: string
          created_at: string
          expires_at: string
        }
        Insert: {
          id: string
          request_id: string
          student_id: string
          professional_id: string
          starts_at: string
          ends_at: string
          status: string
          created_at: string
          expires_at: string
        }
        Update: {
          id?: string
          request_id?: string
          student_id?: string
          professional_id?: string
          starts_at?: string
          ends_at?: string
          status?: string
          created_at?: string
          expires_at?: string
        }
        Relationships: []
      }
      esg_project_reviews: {
        Row: {
          created_at: string
          decision: string
          project_id: string
          reason: string
          reviewed_version: number
          reviewer_id: string
        }
        Insert: {
          created_at?: string
          decision: string
          project_id: string
          reason: string
          reviewed_version: number
          reviewer_id: string
        }
        Update: {
          created_at?: string
          decision?: string
          project_id?: string
          reason?: string
          reviewed_version?: number
          reviewer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "esg_project_reviews_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: true
            referencedRelation: "esg_projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "esg_project_reviews_reviewer_id_fkey"
            columns: ["reviewer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      esg_projects: {
        Row: {
          category: string
          description: string
          id: string
          owner_id: string
          request_id: string
          review_reason: string | null
          reviewed_at: string | null
          status: string
          submitted_at: string
          title: string
          version: number
        }
        Insert: {
          category: string
          description: string
          id?: string
          owner_id: string
          request_id: string
          review_reason?: string | null
          reviewed_at?: string | null
          status?: string
          submitted_at?: string
          title: string
          version?: number
        }
        Update: {
          category?: string
          description?: string
          id?: string
          owner_id?: string
          request_id?: string
          review_reason?: string | null
          reviewed_at?: string | null
          status?: string
          submitted_at?: string
          title?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "esg_projects_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      professional_application_reviews: {
        Row: {
          applicant_id: string
          application_version: number
          created_at: string
          credential: string
          decision: string
          id: string
          reason: string
          reviewer_id: string
          specialty: string
        }
        Insert: {
          applicant_id: string
          application_version: number
          created_at?: string
          credential: string
          decision: string
          id?: string
          reason: string
          reviewer_id: string
          specialty: string
        }
        Update: {
          applicant_id?: string
          application_version?: number
          created_at?: string
          credential?: string
          decision?: string
          id?: string
          reason?: string
          reviewer_id?: string
          specialty?: string
        }
        Relationships: [
          {
            foreignKeyName: "professional_application_reviews_applicant_id_fkey"
            columns: ["applicant_id"]
            isOneToOne: false
            referencedRelation: "professional_applications"
            referencedColumns: ["applicant_id"]
          },
          {
            foreignKeyName: "professional_application_reviews_reviewer_id_fkey"
            columns: ["reviewer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      professional_applications: {
        Row: {
          applicant_id: string
          applicant_name: string
          credential: string
          requested_at: string
          review_reason: string | null
          reviewed_at: string | null
          specialty: string
          status: string
          version: number
        }
        Insert: {
          applicant_id: string
          applicant_name: string
          credential: string
          requested_at?: string
          review_reason?: string | null
          reviewed_at?: string | null
          specialty: string
          status?: string
          version?: number
        }
        Update: {
          applicant_id?: string
          applicant_name?: string
          credential?: string
          requested_at?: string
          review_reason?: string | null
          reviewed_at?: string | null
          specialty?: string
          status?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "professional_applications_applicant_id_fkey"
            columns: ["applicant_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      professional_availability_days: {
        Row: {
          available_hours: number[]
          day: string
          professional_id: string
          released: boolean
          updated_at: string
          version: number
        }
        Insert: {
          available_hours?: number[]
          day: string
          professional_id: string
          released?: boolean
          updated_at?: string
          version?: number
        }
        Update: {
          available_hours?: number[]
          day?: string
          professional_id?: string
          released?: boolean
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "professional_availability_days_professional_id_fkey"
            columns: ["professional_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      professional_booking_terms: {
        Row: {
          created_at: string
          deposit_basis_points: number
          deposit_cents: number | null
          free_cancel_hours: number
          id: string
          no_show_deposit_retained: boolean
          price_cents: number
          professional_id: string
          request_id: string
          version: number
        }
        Insert: {
          created_at?: string
          deposit_basis_points: number
          deposit_cents?: number | null
          free_cancel_hours: number
          id?: string
          no_show_deposit_retained?: boolean
          price_cents: number
          professional_id: string
          request_id: string
          version: number
        }
        Update: {
          created_at?: string
          deposit_basis_points?: number
          deposit_cents?: number | null
          free_cancel_hours?: number
          id?: string
          no_show_deposit_retained?: boolean
          price_cents?: number
          professional_id?: string
          request_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "professional_booking_terms_professional_id_fkey"
            columns: ["professional_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          approved: boolean
          created_at: string
          display_name: string
          id: string
          role: string
        }
        Insert: {
          approved?: boolean
          created_at?: string
          display_name?: string
          id: string
          role?: string
        }
        Update: {
          approved?: boolean
          created_at?: string
          display_name?: string
          id?: string
          role?: string
        }
        Relationships: []
      }
      ranking_policy_drafts: {
        Row: {
          created_at: string
          created_by: string
          id: string
          notes: string
          partner_services: string
          pool_basis: string
          rating: string
          referrals: string
          request_id: string
          title: string
        }
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          notes?: string
          partner_services: string
          pool_basis: string
          rating: string
          referrals: string
          request_id: string
          title: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          notes?: string
          partner_services?: string
          pool_basis?: string
          rating?: string
          referrals?: string
          request_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "ranking_policy_drafts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      student_professional_links: {
        Row: {
          accepted_at: string | null
          professional_id: string
          requested_at: string
          revoked_at: string | null
          state: string
          student_id: string
          version: number
        }
        Insert: {
          accepted_at?: string | null
          professional_id: string
          requested_at?: string
          revoked_at?: string | null
          state: string
          student_id: string
          version?: number
        }
        Update: {
          accepted_at?: string | null
          professional_id?: string
          requested_at?: string
          revoked_at?: string | null
          state?: string
          student_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "student_professional_links_professional_id_fkey"
            columns: ["professional_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_professional_links_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      training_completions: {
        Row: {
          completed_at: string
          plan_id: string
          student_id: string
        }
        Insert: {
          completed_at?: string
          plan_id: string
          student_id: string
        }
        Update: {
          completed_at?: string
          plan_id?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "training_completions_plan_id_student_id_fkey"
            columns: ["plan_id", "student_id"]
            isOneToOne: false
            referencedRelation: "training_plans"
            referencedColumns: ["id", "student_id"]
          },
        ]
      }
      training_plan_notifications: {
        Row: {
          created_at: string
          plan_id: string
          read_at: string | null
          recipient_id: string
        }
        Insert: {
          created_at?: string
          plan_id: string
          read_at?: string | null
          recipient_id: string
        }
        Update: {
          created_at?: string
          plan_id?: string
          read_at?: string | null
          recipient_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "training_plan_notifications_plan_id_recipient_id_fkey"
            columns: ["plan_id", "recipient_id"]
            isOneToOne: false
            referencedRelation: "training_plans"
            referencedColumns: ["id", "student_id"]
          },
          {
            foreignKeyName: "training_plan_notifications_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      training_plans: {
        Row: {
          content: string
          created_at: string
          id: string
          link_version: number
          professional_id: string
          request_id: string
          student_id: string
          title: string
        }
        Insert: {
          content: string
          created_at?: string
          id?: string
          link_version: number
          professional_id: string
          request_id: string
          student_id: string
          title: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          link_version?: number
          professional_id?: string
          request_id?: string
          student_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "training_plans_professional_id_fkey"
            columns: ["professional_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_plans_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      wallet_accounts: {
        Row: {
          available_cents: number
          reserved_cents: number
          updated_at: string
          user_id: string
          version: number
        }
        Insert: {
          available_cents?: number
          reserved_cents?: number
          updated_at?: string
          user_id: string
          version?: number
        }
        Update: {
          available_cents?: number
          reserved_cents?: number
          updated_at?: string
          user_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "wallet_accounts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      wallet_reservation_events: {
        Row: {
          account_version: number
          amount_cents: number
          available_after: number
          available_before: number
          created_at: string
          id: string
          kind: string
          reserved_after: number
          reserved_before: number
          user_id: string
          withdrawal_id: string
        }
        Insert: {
          account_version: number
          amount_cents: number
          available_after: number
          available_before: number
          created_at?: string
          id?: string
          kind: string
          reserved_after: number
          reserved_before: number
          user_id: string
          withdrawal_id: string
        }
        Update: {
          account_version?: number
          amount_cents?: number
          available_after?: number
          available_before?: number
          created_at?: string
          id?: string
          kind?: string
          reserved_after?: number
          reserved_before?: number
          user_id?: string
          withdrawal_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wallet_reservation_events_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "wallet_accounts"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "wallet_reservation_events_withdrawal_id_user_id_fkey"
            columns: ["withdrawal_id", "user_id"]
            isOneToOne: false
            referencedRelation: "wallet_withdrawals"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      wallet_withdrawals: {
        Row: {
          amount_cents: number
          cancelled_at: string | null
          created_at: string
          id: string
          request_id: string
          status: string
          user_id: string
        }
        Insert: {
          amount_cents: number
          cancelled_at?: string | null
          created_at?: string
          id?: string
          request_id: string
          status?: string
          user_id: string
        }
        Update: {
          amount_cents?: number
          cancelled_at?: string | null
          created_at?: string
          id?: string
          request_id?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wallet_withdrawals_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "wallet_accounts"
            referencedColumns: ["user_id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      list_exercises: {
        Args: Record<PropertyKey, never>
        Returns: { exercise_id: string; slug: string | null; owner_id: string | null; owner_name: string | null; name: string; aliases: string[]; muscles: string | null; instructions: string | null; phase_cues: Json | null; video: string | null; level: string | null; equipment: string | null; official: boolean; mine: boolean; updated_at: string }[]
      }
      save_exercise: {
        Args: { p_id: string | null; p_name: string; p_aliases: string[]; p_muscles: string | null; p_instructions: string | null; p_phase_cues: Json | null; p_video: string | null; p_level: string | null; p_equipment: string | null }
        Returns: string
      }
      archive_exercise: { Args: { p_id: string }; Returns: undefined }
      save_routine: {
        Args: { p_id: string | null; p_student: string; p_kind: string; p_source: string; p_title: string; p_notes: string | null; p_structure: Json }
        Returns: string
      }
      publish_routine: { Args: { p_id: string }; Returns: string }
      review_routine: { Args: { p_id: string; p_approve: boolean }; Returns: string }
      archive_routine: { Args: { p_id: string }; Returns: undefined }
      list_routines: {
        Args: { p_student: string | null }
        Returns: { plan_id: string; student_id: string; student_name: string; author_id: string; author_name: string; kind: string; source: string; status: string; title: string; notes: string | null; structure: Json; updated_at: string; published_at: string | null; mine: boolean; can_review: boolean }[]
      }
      log_routine_day: { Args: { p_plan: string; p_day: string; p_date: string; p_done: boolean }; Returns: undefined }
      routine_progress: { Args: { p_plan: string }; Returns: { day_key: string; done_on: string }[] }
      save_routine_session: {
        Args: { p_plan: string; p_day: string; p_date: string; p_effort: number | null; p_pain: number; p_note: string | null; p_entries: Json }
        Returns: string
      }
      delete_routine_session: { Args: { p_id: string }; Returns: undefined }
      save_content: {
        Args: { p_id: string | null; p_kind: string; p_title: string; p_description: string | null; p_body: string | null; p_youtube: string | null; p_file_path: string | null; p_file_name: string | null; p_file_size: number | null; p_price_cents: number; p_audience: string; p_recipients: string[] | null }
        Returns: string
      }
      archive_content: { Args: { p_id: string }; Returns: undefined }
      review_content: { Args: { p_id: string; p_approve: boolean; p_reason: string | null }; Returns: string }
      grant_content: { Args: { p_id: string; p_user: string; p_grant: boolean }; Returns: undefined }
      list_contents: {
        Args: { p_scope: string; p_page: number }
        Returns: { content_id: string; owner_id: string; owner_name: string; kind: string; title: string; description: string | null; body: string | null; youtube_id: string | null; file_path: string | null; file_name: string | null; file_size: number | null; price_cents: number; audience: string; published_at: string; unlocked: boolean; for_me: boolean }[]
      }
      list_my_contents: {
        Args: Record<string, never>
        Returns: { content_id: string; kind: string; title: string; description: string | null; body: string | null; youtube_id: string | null; file_path: string | null; file_name: string | null; file_size: number | null; price_cents: number; audience: string; status: string; review_reason: string | null; updated_at: string; recipients: string[]; grants: string[] }[]
      }
      list_pending_contents: {
        Args: Record<string, never>
        Returns: { content_id: string; owner_name: string; kind: string; title: string; description: string | null; body: string | null; youtube_id: string | null; file_path: string | null; file_name: string | null; price_cents: number; created_at: string }[]
      }
      save_student_group: { Args: { p_id: string | null; p_name: string; p_members: string[] }; Returns: string }
      delete_student_group: { Args: { p_id: string }; Returns: undefined }
      list_student_groups: { Args: Record<string, never>; Returns: { group_id: string; name: string; members: string[] }[] }
      save_challenge: { Args: { p_id: string | null; p_title: string; p_description: string | null; p_kind: string; p_goal_days: number; p_starts_on: string; p_ends_on: string }; Returns: string }
      archive_challenge: { Args: { p_id: string }; Returns: undefined }
      list_challenges: {
        Args: Record<string, never>
        Returns: { challenge_id: string; owner_name: string; mine: boolean; title: string; description: string | null; kind: string; goal_days: number; starts_on: string; ends_on: string; joined: boolean; progress: number; checked_today: boolean; participants: number; completed: number }[]
      }
      join_challenge: { Args: { p_id: string; p_join: boolean }; Returns: undefined }
      checkin_challenge: { Args: { p_id: string; p_day: string; p_done: boolean }; Returns: number }
      challenge_participants_progress: { Args: { p_id: string }; Returns: { user_id: string; name: string; progress: number; joined_at: string }[] }
      add_water: { Args: { p_day: string; p_delta: number }; Returns: number }
      hydration_summary: { Args: Record<string, never>; Returns: { goal_ml: number; remind: boolean; every_min: number; from_hour: number; to_hour: number; days: Json }[] }
      save_hydration_settings: { Args: { p_goal_ml: number; p_remind: boolean; p_every_min: number; p_from_hour: number; p_to_hour: number }; Returns: undefined }
      submit_review: { Args: { p_reviewee: string; p_rating: number; p_comment: string | null }; Returns: string }
      review_summaries: { Args: { p_users: string[] }; Returns: { user_id: string; average: number | null; counted: number; total: number; dropped: number }[] }
      list_reviews: { Args: { p_user: string; p_page: number }; Returns: { review_id: string; reviewer_name: string; rating: number; comment: string | null; created_at: string; hidden: boolean }[] }
      my_review_status: { Args: { p_reviewee: string }; Returns: { can_review: boolean; next_at: string | null; last_rating: number | null }[] }
      hide_review: { Args: { p_id: string; p_hide: boolean; p_reason: string | null }; Returns: undefined }
      list_recent_reviews: { Args: Record<string, never>; Returns: { review_id: string; reviewer_name: string; reviewee_name: string; direction: string; rating: number; comment: string | null; created_at: string; hidden: boolean }[] }
      admin_list_users: {
        Args: { p_query: string | null; p_role: string | null; p_page: number }
        Returns: { user_id: string; display_name: string; email: string | null; role: string; approved: boolean; created_at: string; last_sign_in_at: string | null; application_status: string | null; application_version: number | null; specialty: string | null; credential: string | null; active_links: number; deleted: boolean }[]
      }
      admin_set_partner: { Args: { p_user: string; p_active: boolean; p_reason: string }; Returns: undefined }
      admin_delete_account: { Args: { p_user: string; p_confirm: string; p_reason: string }; Returns: string }
      delete_my_account: { Args: { p_confirm: string; p_reason: string | null }; Returns: string }
      admin_make_partner: { Args: { p_user: string; p_specialty: string | null; p_credential: string | null; p_reason: string; p_end_student_link: boolean }; Returns: undefined }
      admin_duplicate_credentials: { Args: Record<string, never>; Returns: { credential_key: string; applicant_id: string; applicant_name: string; credential: string; status: string }[] }
      set_my_cpf: { Args: { p_cpf: string; p_request_review: boolean }; Returns: string }
      my_verification: { Args: Record<string, never>; Returns: { cpf_status: string | null; cpf_masked: string | null; cpf_reason: string | null; partner_status: string | null; partner_reason: string | null; partner_required: boolean; doc_sent: boolean; selfie_sent: boolean; credential_sent: boolean; doc_path: string | null; selfie_path: string | null; credential_path: string | null; change_pending: boolean; pending_doc_path: string | null; pending_selfie_path: string | null; pending_credential_path: string | null; change_reason: string | null }[] }
      submit_partner_verification: { Args: { p_doc: string | null; p_selfie: string | null; p_credential: string | null }; Returns: string[] }
      admin_list_cpf_reviews: { Args: Record<string, never>; Returns: { user_id: string; display_name: string; email: string | null; role: string; cpf_masked: string; created_at: string; other_id: string | null; other_name: string | null; other_email: string | null; other_status: string | null }[] }
      admin_review_cpf: { Args: { p_user: string; p_approve: boolean; p_reason: string }; Returns: undefined }
      admin_list_partner_verifications: { Args: Record<string, never>; Returns: { user_id: string; display_name: string; email: string | null; specialty: string | null; credential: string | null; cpf_masked: string | null; cpf_status: string | null; doc_path: string | null; selfie_path: string | null; credential_path: string | null; submitted_at: string; is_change: boolean }[] }
      admin_review_partner: { Args: { p_user: string; p_approve: boolean; p_reason: string }; Returns: string[] }
      save_my_registration: { Args: { p_id: string | null; p_kind: string; p_number: string | null; p_uf: string | null; p_entity: string | null; p_modality: string | null; p_graduation: string | null }; Returns: string }
      admin_user_registrations: { Args: { p_users: string[] }; Returns: { user_id: string; id: string; kind: string; label: string; status: string; reviewed_at: string | null }[] }
      request_data_change: { Args: { p_field: string; p_payload: Record<string, unknown> }; Returns: string }
      cancel_my_data_request: { Args: { p_id: string }; Returns: undefined }
      my_data_requests: { Args: Record<string, never>; Returns: { id: string; field: string; summary: string | null; status: string; review_reason: string | null; created_at: string; reviewed_at: string | null }[] }
      admin_list_data_requests: { Args: Record<string, never>; Returns: { id: string; user_id: string; display_name: string; email: string | null; role: string; field: string; previous: string | null; summary: string; details: Record<string, unknown> | null; created_at: string }[] }
      admin_decide_data_request: { Args: { p_id: string; p_approve: boolean; p_reason: string }; Returns: string }
      delete_my_registration: { Args: { p_id: string }; Returns: undefined }
      my_registrations: { Args: Record<string, never>; Returns: { id: string; kind: string; number: string | null; uf: string | null; entity: string | null; modality: string | null; graduation: string | null; status: string; review_reason: string | null; submitted_at: string; reviewed_at: string | null }[] }
      admin_list_registrations: { Args: Record<string, never>; Returns: { id: string; user_id: string; display_name: string; email: string | null; specialty: string | null; application_credential: string | null; kind: string; number: string | null; uf: string | null; entity: string | null; modality: string | null; graduation: string | null; submitted_at: string; was_approved: boolean; action?: string }[] }
      admin_review_registration: { Args: { p_id: string; p_approve: boolean; p_reason: string }; Returns: undefined }
      verified_partners: { Args: { p_users: string[] }; Returns: { user_id: string }[] }
      save_assessment: { Args: { p_id: string | null; p_student: string; p_measured_on: string; p_data: Json }; Returns: string }
      delete_assessment: { Args: { p_id: string }; Returns: undefined }
      list_assessments: { Args: { p_student: string }; Returns: { assessment_id: string; author_name: string; mine: boolean; measured_on: string; weight_kg: number | null; height_cm: number | null; body_fat_pct: number | null; muscle_kg: number | null; waist_cm: number | null; hip_cm: number | null; chest_cm: number | null; arm_cm: number | null; thigh_cm: number | null; calf_cm: number | null; neck_cm: number | null; notes: string | null }[] }
      save_progress_photo: { Args: { p_taken_on: string; p_pose: string; p_path: string }; Returns: string }
      delete_progress_photo: { Args: { p_id: string }; Returns: string }
      list_progress_photos: { Args: { p_student: string }; Returns: { photo_id: string; taken_on: string; pose: string; path: string; shared: boolean }[] }
      photo_sharing_status: { Args: { p_student: string }; Returns: boolean }
      set_photo_sharing: { Args: { p_share: boolean }; Returns: undefined }
      push_public_key: { Args: Record<string, never>; Returns: string | null }
      save_push_subscription: { Args: { p_endpoint: string; p_p256dh: string; p_auth: string }; Returns: undefined }
      delete_push_subscription: { Args: { p_endpoint: string }; Returns: undefined }
      my_push_settings: { Args: Record<string, never>; Returns: { devices: number; mensagens: boolean; treinos: boolean; conteudos: boolean; vinculos: boolean; agua: boolean; treino_hora: number | null }[] }
      save_push_prefs: { Args: { p_mensagens: boolean; p_treinos: boolean; p_conteudos: boolean; p_vinculos: boolean; p_agua: boolean; p_treino_hora: number | null }; Returns: undefined }
      push_test: { Args: Record<string, never>; Returns: undefined }
      radar_my_specialty: { Args: Record<string, never>; Returns: string | null }
      list_radar: { Args: { p_specialty: string | null; p_page: number }; Returns: { item_id: string; kind: string; specialty: string; title: string; title_original: string | null; journal: string | null; pub_year: number | null; evidence: string | null; summary: string; practice: string | null; content_idea: string | null; url: string | null; week: string | null; hidden: boolean; created_at: string }[] }
      admin_hide_radar: { Args: { p_id: string; p_hide: boolean }; Returns: undefined }
      admin_save_radar_note: { Args: { p_specialty: string; p_title: string; p_body: string; p_url: string | null }; Returns: string }
      my_legal_status: { Args: Record<string, never>; Returns: { role: string | null; bundle_version: number; required: boolean; intro: string | null; last_accepted_at: string | null; documents: unknown }[] }
      accept_legal: { Args: { p_bundle_version: number; p_user_agent: string | null }; Returns: string }
      legal_public_docs: { Args: Record<string, never>; Returns: { slug: string; title: string; audience: string; version: number; body: string; published_at: string }[] }
      admin_list_legal: { Args: Record<string, never>; Returns: { doc_id: string; slug: string; title: string; audience: string; version: number; status: string; origin: string; changes: string | null; body: string; created_at: string; updated_at: string; published_at: string | null }[] }
      admin_save_legal_draft: { Args: { p_slug: string; p_title: string; p_audience: string; p_body: string; p_changes: string | null; p_origin: string }; Returns: string }
      admin_delete_legal_draft: { Args: { p_id: string }; Returns: undefined }
      admin_publish_legal: { Args: { p_id: string; p_require_accept: boolean }; Returns: number }
      admin_list_legal_bundles: { Args: Record<string, never>; Returns: { role: string; slugs: string[]; intro: string | null; version: number; updated_at: string; users_total: number; users_accepted: number }[] }
      admin_save_legal_bundle: { Args: { p_role: string; p_slugs: string[]; p_intro: string | null; p_require_accept: boolean }; Returns: number }
      admin_list_legal_reports: { Args: { p_page: number }; Returns: { report_id: string; status: string; summary: string | null; findings: unknown; proposals: unknown; sources: unknown; error: string | null; model: string | null; created_at: string; finished_at: string | null }[] }
      admin_set_legal_report: { Args: { p_id: string; p_status: string }; Returns: undefined }
      list_my_services: { Args: Record<string, never>; Returns: { service_id: string; name: string; description: string | null; duration_min: number; price_cents: number; deposit_percent: number; mode: 'presencial' | 'online' | 'ambos'; active: boolean }[] }
      save_service: { Args: { p_id: string | null; p_name: string; p_description: string | null; p_duration: number; p_price_cents: number; p_deposit_percent: number; p_mode: string; p_active: boolean }; Returns: string }
      my_agenda_settings: { Args: Record<string, never>; Returns: { public_booking: boolean; min_notice_hours: number; cancel_hours: number; payment_info: string | null }[] }
      save_agenda_settings: { Args: { p_public: boolean; p_min_notice: number; p_cancel_hours: number; p_payment_info: string | null }; Returns: undefined }
      save_agenda_day: { Args: { p_day: string; p_hours: number[]; p_released: boolean }; Returns: undefined }
      pro_agenda_days: { Args: { p_from: string; p_to: string }; Returns: { day: string; available_hours: number[]; released: boolean }[] }
      pro_appointments: { Args: { p_from: string; p_to: string }; Returns: { appointment_id: string; student_id: string; student_name: string; service_name: string; mode: 'presencial' | 'online' | 'ambos'; starts_at: string; ends_at: string; price_cents: number; deposit_cents: number; status: 'aguardando_sinal' | 'confirmado' | 'cancelado' | 'concluido' | 'faltou'; origin: string; note: string | null; cancel_reason: string | null; booking_fee_cents: number; paid_cents: number; booking_paid: boolean }[] }
      pro_book_appointment: { Args: { p_student: string; p_service: string; p_day: string; p_hour: number; p_note: string | null; p_origin: string }; Returns: string }
      pro_set_appointment: { Args: { p_id: string; p_status: string; p_reason: string | null }; Returns: undefined }
      bookable_services: { Args: { p_pro: string }; Returns: { service_id: string; name: string; description: string | null; duration_min: number; price_cents: number; deposit_percent: number; mode: 'presencial' | 'online' | 'ambos'; can_book: boolean; min_notice_hours: number; cancel_hours: number; payment_info: string | null }[] }
      bookable_slots: { Args: { p_pro: string; p_service: string; p_from: string }; Returns: { day: string; hours: number[] }[] }
      book_appointment: { Args: { p_pro: string; p_service: string; p_day: string; p_hour: number; p_note: string | null }; Returns: { appointment_id: string; status: 'aguardando_sinal' | 'confirmado' | 'cancelado' | 'concluido' | 'faltou'; deposit_cents: number }[] }
      my_appointments: { Args: Record<string, never>; Returns: { appointment_id: string; professional_id: string; professional_name: string; service_name: string; mode: 'presencial' | 'online' | 'ambos'; starts_at: string; ends_at: string; price_cents: number; deposit_cents: number; status: 'aguardando_sinal' | 'confirmado' | 'cancelado' | 'concluido' | 'faltou'; note: string | null; cancel_reason: string | null; cancel_hours: number; payment_info: string | null }[] }
      cancel_my_appointment: { Args: { p_id: string; p_reason: string | null }; Returns: undefined }
      menu_badges: { Args: Record<string, never>; Returns: unknown }
      mark_menu_seen: { Args: { p_area: string }; Returns: undefined }
      my_payment_account: { Args: Record<string, never>; Returns: { provider: string | null; account_id: string | null; status: string; connected_at: string | null; fee_percent: number }[] }
      disconnect_payment_account: { Args: Record<string, never>; Returns: undefined }
      my_payment_options: { Args: Record<string, never>; Returns: { appointment_id: string; can_pay_online: boolean; paid: boolean; pending_url: string | null; can_pay_full: boolean; full_cents: number; paid_cents: number; booking_fee_cents: number; booking_due: boolean; partner_online: boolean; advance_cents: number }[] }
      my_payment_statement: { Args: { p_month: string | null }; Returns: { payment_id: string; paid_at: string; student_name: string; service_name: string; starts_at: string; kind: string; status: string; amount_cents: number; fee_cents: number; net_cents: number }[] }
      admin_payment_settings: { Args: Record<string, never>; Returns: { fee_percent: number; connected_partners: number; paid_last_30d: number }[] }
      admin_set_payment_fee: { Args: { p_percent: number }; Returns: undefined }
      my_plan: { Args: Record<string, never>; Returns: { audience: string; tier: string; name: string; source: string; valid_until: string | null; trial_ends_at: string | null; coefficient: number; ai_quota: number | null; ai_used: number; ai_credits: number; features: string[]; fee_per_service_cents: number; chosen_tier: string | null; can_change: boolean; credit_cents: number }[] }
      list_plans: { Args: Record<string, never>; Returns: { audience: string; tier: string; name: string; description: string; coefficient: number; price_month_cents: number; price_year_cents: number; fee_per_service_cents: number; fixed_services: number | null; ai_quota: number; features: string[]; active: boolean; sort: number }[] }
      choose_partner_plan: { Args: { p_tier: string }; Returns: undefined }
      my_orders: { Args: Record<string, never>; Returns: { id: string; kind: string; tier: string | null; period: string | null; credits: number | null; amount_cents: number; status: string; created_at: string; starts_at: string | null; ends_at: string | null }[] }
      admin_save_plan: { Args: { p_audience: string; p_tier: string; p_name: string; p_description: string; p_coefficient: number; p_price_month_cents: number; p_price_year_cents: number; p_fee_per_service_cents: number; p_fixed_services: number | null; p_ai_quota: number; p_features: string[]; p_active: boolean }; Returns: undefined }
      admin_plan_settings: { Args: Record<string, never>; Returns: { trial_days: number; trial_tier_aluno: string; trial_tier_parceiro: string; credit_cents: number; subscribers: number; revenue_30d_cents: number; partners_chosen: number }[] }
      admin_set_plan_settings: { Args: { p_trial_days: number; p_trial_tier_aluno: string; p_trial_tier_parceiro: string; p_credit_cents: number }; Returns: undefined }
      admin_grant: { Args: { p_email: string; p_tier: string | null; p_days: number | null; p_credits: number | null }; Returns: string }
      admin_list_orders: { Args: Record<string, never>; Returns: { id: string; user_name: string; kind: string; tier: string | null; period: string | null; credits: number | null; amount_cents: number; provider: string; status: string; created_at: string; ends_at: string | null }[] }
      crm_list: { Args: { p_list: string; p_query: string | null }; Returns: { id: string; student_id: string | null; name: string; phone: string | null; email: string | null; status: string; origin: string; tags: string[]; fields: Json; notes: string; birthday: string | null; due_day: number | null; next_followup_at: string | null; followup_note: string; last_contact_at: string | null; last_activity: string | null; last_assessment: string | null; next_appointment: string | null; linked: boolean; lists: string[]; created_at: string }[] }
      crm_save: { Args: { p_id: string | null; p_name: string; p_phone: string; p_email: string; p_status: string; p_tags: string[]; p_fields: Json; p_notes: string; p_birthday: string | null; p_due_day: number | null; p_next_followup_at: string | null; p_followup_note: string }; Returns: string }
      crm_delete: { Args: { p_id: string }; Returns: undefined }
      crm_log: { Args: { p_id: string; p_kind: string; p_note: string }; Returns: undefined }
      crm_events: { Args: { p_id: string }; Returns: { id: string; kind: string; note: string; created_at: string }[] }
      admin_crm_list: { Args: { p_segment: string; p_query: string | null }; Returns: { user_id: string; name: string; email: string | null; phone: string | null; role: string; approved: boolean; tier: string; source: string; trial_ends_at: string | null; valid_until: string | null; created_at: string; last_sign_in_at: string | null; active_links: number; status: string; tags: string[]; notes: string; next_followup_at: string | null }[] }
      admin_crm_save: { Args: { p_user: string; p_status: string; p_tags: string[]; p_notes: string; p_next_followup_at: string | null }; Returns: undefined }
      my_match_preferences: { Args: Record<string, never>; Returns: { city: string | null; modality: string | null; goal: string | null; shift: string | null; mode: string | null }[] }
      match_professionals: { Args: { p_city: string | null; p_modality: string | null; p_goal: string | null; p_shift: string | null; p_mode: string | null }; Returns: { professional_id: string; display_name: string; headline: string | null; modalities: string[]; modes: string[]; city: string | null; uf: string | null; score: number; reasons: string[]; rating: number | null; reviews: number; link_state: string | null }[] }
      save_health_check: { Args: { p_answers: boolean[] }; Returns: undefined }
      my_health_check: { Args: Record<string, never>; Returns: { status: string; answered_at: string | null }[] }
      save_weekly_routine: { Args: { p_week: string; p_content: Json }; Returns: string }
      my_weekly_routines: { Args: Record<string, never>; Returns: { id: string; week_start: string; content: Json; updated_at: string }[] }
      my_referral: { Args: Record<string, never>; Returns: { code: string; month_count: number; total: number }[] }
      claim_referral: { Args: { p_code: string }; Returns: boolean }
      my_wallet: { Args: Record<string, never>; Returns: { balance_cents: number; pending_payout_cents: number; min_payout_cents: number; pix_hint: string | null }[] }
      my_wallet_entries: { Args: Record<string, never>; Returns: { entry_id: string; created_at: string; kind: string; amount_cents: number; description: string }[] }
      my_payouts: { Args: Record<string, never>; Returns: { payout_id: string; created_at: string; amount_cents: number; pix_key: string; status: string; note: string | null; decided_at: string | null }[] }
      request_payout: { Args: { p_amount_cents: number; p_pix_key: string }; Returns: string }
      admin_payouts: { Args: { p_status: string | null }; Returns: { payout_id: string; user_id: string; name: string; role: string; amount_cents: number; pix_key: string; status: string; note: string | null; created_at: string; decided_at: string | null; balance_cents: number }[] }
      admin_decide_payout: { Args: { p_id: string; p_paid: boolean; p_note: string | null }; Returns: undefined }
      admin_wallet_adjust: { Args: { p_user: string; p_amount_cents: number; p_note: string }; Returns: undefined }
      my_points: { Args: Record<string, never>; Returns: { month: string; closed: boolean; audience: string; tier: string; coefficient: number; services: number; referrals: number; rating: number; months: number; points: number; place: number | null; participants: number; grp: string | null; cashback_cents: number; cashback_status: string; bonus: number }[] }
      points_ranking: { Args: { p_month: string | null }; Returns: { place: number; name: string | null; initials: string; member_no: number; points: number; cashback_cents: number; me: boolean; my_pro: boolean; my_student: boolean }[] }
      my_member_no: { Args: Record<PropertyKey, never>; Returns: number }
      admin_points: { Args: { p_month: string | null }; Returns: { place: number; user_id: string; name: string; audience: string; tier: string; coefficient: number; services: number; referrals: number; rating: number; months: number; points: number; grp: string | null; cashback_cents: number; bonus: number }[] }
      admin_cashback_settings: { Args: Record<string, never>; Returns: { percent: number; top_network: number; top_share: number; ratio_top: number; ratio_rest: number; referral_cap: number; month_revenue_cents: number; month_pool_cents: number }[] }
      admin_set_cashback_settings: { Args: { p_percent: number; p_top_network: number; p_top_share: number; p_ratio_top: number; p_ratio_rest: number; p_referral_cap: number }; Returns: undefined }
      admin_cashback_months: { Args: Record<string, never>; Returns: { month: string; revenue_cents: number; percent: number; total_cents: number; status: string; people: number; paid_people: number; confirmed_at: string | null }[] }
      admin_set_cashback_total: { Args: { p_month: string; p_total_cents: number }; Returns: undefined }
      admin_confirm_cashback: { Args: { p_month: string }; Returns: number }
      admin_recalculate_points: { Args: { p_month: string }; Returns: number }
      admin_close_points: { Args: { p_month: string }; Returns: number }
      points_months: { Args: Record<string, never>; Returns: { month: string }[] }
      admin_list_actions: { Args: Record<string, never>; Returns: { created_at: string; actor_name: string; action: string; target_name: string | null; reason: string }[] }
      list_routine_sessions: {
        Args: { p_student: string | null }
        Returns: { session_id: string; plan_id: string; plan_title: string; student_id: string; student_name: string; day_key: string; day_name: string | null; done_on: string; effort: number | null; pain: number; note: string | null; entries: Json; updated_at: string }[]
      }
      save_my_showcase: {
        Args: { p_headline: string; p_bio: string | null; p_education: string | null; p_experience: string | null; p_modalities: string[]; p_modes: string[] }
        Returns: { user_id: string; headline: string; bio: string | null; education: string | null; experience: string | null; modalities: string[]; modes: string[]; updated_at: string }[]
      }
      search_professionals: {
        Args: { p_modality: string | null; p_mode: string | null; p_lat: number | null; p_lng: number | null; p_page: number }
        Returns: { professional_id: string; display_name: string; headline: string | null; modalities: string[]; modes: string[]; uf: string | null; city: string | null; neighborhood: string | null; proximity: string; distance_km: number | null; video_count: number; link_state: string | null }[]
      }
      professional_showcase: {
        Args: { p_professional_id: string }
        Returns: { professional_id: string; display_name: string; headline: string | null; bio: string | null; education: string | null; experience: string | null; modalities: string[]; modes: string[]; uf: string | null; city: string | null; neighborhood: string | null; credential_area: string | null; videos: Json; link_state: string | null }[]
      }
      open_chat: {
        Args: { p_with: string | null }
        Returns: string
      }
      list_chats: {
        Args: Record<PropertyKey, never>
        Returns: { thread_id: string; kind: string; title: string; last_body: string | null; last_message_at: string | null; unread: number; can_send: boolean; counterpart_id: string | null }[]
      }
      read_chat: {
        Args: { p_thread: string; p_after: number }
        Returns: { message_id: number; mine: boolean; sender_label: string; body: string; created_at: string; attachment_kind: string | null; attachment_path: string | null; attachment_seconds: number | null }[]
      }
      send_chat_attachment: {
        Args: { p_thread: string; p_path: string; p_kind: string; p_seconds: number | null; p_caption: string | null }
        Returns: number
      }
      my_prescription_style: {
        Args: Record<PropertyKey, never>
        Returns: { rules: string; favorites: string[]; avoid: string[]; gyms: Json; models: Json; updated_at: string }[]
      }
      save_prescription_style: {
        Args: { p_rules: string; p_favorites: string[] | null; p_avoid: string[] | null; p_gyms: Json | null; p_models: Json | null }
        Returns: string
      }
      save_run_test: {
        Args: { p_student: string | null; p_kind: string; p_distance: number | null; p_seconds: number | null; p_speed: number | null; p_date: string; p_note: string | null }
        Returns: string
      }
      list_run_tests: {
        Args: { p_student: string | null }
        Returns: { id: string; student_id: string; author_name: string; kind: string; distance_m: number | null; seconds: number | null; speed: number | null; done_on: string; vo2: number; vam: number; note: string | null; mine: boolean }[]
      }
      delete_run_test: {
        Args: { p_id: string }
        Returns: undefined
      }
      save_checkin_form: {
        Args: { p_id: string | null; p_title: string; p_questions: Json; p_every: string; p_weekday: number; p_monthday: number; p_active: boolean; p_students: string[] }
        Returns: string
      }
      delete_checkin_form: {
        Args: { p_id: string }
        Returns: undefined
      }
      my_checkin_forms: {
        Args: Record<string, never>
        Returns: { id: string; title: string; questions: Json; every: string; weekday: number; monthday: number; active: boolean; students: string[]; answers_count: number }[]
      }
      pro_checkin_overview: {
        Args: Record<string, never>
        Returns: { student_id: string; student_name: string; form_id: string; title: string; period_start: string | null; answered: boolean; last_answer_at: string | null; unseen: number }[]
      }
      list_checkin_answers: {
        Args: { p_student: string | null; p_limit: number }
        Returns: { id: string; student_id: string; professional_name: string; title: string; questions: Json; answers: Json; period_start: string; created_at: string; seen: boolean }[]
      }
      list_my_packages: {
        Args: Record<string, never>
        Returns: { package_id: string; name: string; modality: string; price_cents: number | null; sessions_month: number | null; description: string | null; active: boolean; students: number }[]
      }
      save_pro_package: {
        Args: { p_id: string | null; p_name: string; p_modality: string; p_price_cents: number | null; p_sessions: number | null; p_description: string | null; p_active: boolean }
        Returns: string
      }
      pro_packages_of: {
        Args: { p_pro: string }
        Returns: { package_id: string; name: string; modality: string; price_cents: number | null; sessions_month: number | null; description: string | null }[]
      }
      assign_coaching_package: {
        Args: { p_student: string; p_package: string | null; p_note: string | null; p_fee_due_day: number | null }
        Returns: undefined
      }
      coaching_package: {
        Args: { p_student: string | null }
        Returns: { professional_id: string; professional_name: string; student_id: string; modality: string | null; sessions_month: number | null; note: string | null; sessions_done: number; sessions_reviewed: number; month_rating: number | null; month_review_open: boolean; package_id: string | null; package_name: string | null; price_cents: number | null }[]
      }
      pro_coaching_overview: {
        Args: Record<string, never>
        Returns: { student_id: string; student_name: string; package_id: string | null; package_name: string | null; modality: string | null; sessions_month: number | null; sessions_done: number; sessions_reviewed: number; to_close: number; awaiting_review: number; missed_reported: number; month_rating: number | null; month_review_due: boolean; late_charges: number; last_rating: number | null }[]
      }
      pro_sessions_to_close: {
        Args: Record<string, never>
        Returns: { appointment_id: string; student_id: string; student_name: string; service_name: string; starts_at: string; status: string; review_happened: boolean | null; review_rating: number | null; review_comment: string | null }[]
      }
      my_pending_reviews: {
        Args: Record<string, never>
        Returns: { kind: string; ref: string; professional_id: string; professional_name: string; title: string; starts_at: string | null; month: string | null }[]
      }
      review_session: {
        Args: { p_appointment: string; p_happened: boolean; p_rating: number | null; p_comment: string | null }
        Returns: undefined
      }
      review_coaching_month: {
        Args: { p_pro: string; p_rating: number; p_comment: string | null }
        Returns: undefined
      }
      my_pending_checkins: {
        Args: Record<string, never>
        Returns: { form_id: string; title: string; questions: Json; period_start: string; professional_name: string }[]
      }
      answer_checkin: {
        Args: { p_form: string; p_answers: Json }
        Returns: string
      }
      save_coaching_fee: {
        Args: { p_student: string; p_amount_cents: number; p_due_day: number; p_start: string | null; p_active: boolean; p_note: string | null }
        Returns: string
      }
      pro_coaching_fees: {
        Args: Record<string, never>
        Returns: { fee_id: string; student_id: string; student_name: string; amount_cents: number; due_day: number; starts_on: string; active: boolean; note: string | null; open_cents: number; late_count: number; paid_month_cents: number; receives_online: boolean }[]
      }
      list_coaching_charges: {
        Args: { p_student: string | null }
        Returns: { id: string; student_id: string; professional_id: string; professional_name: string; month: string; due_on: string; amount_cents: number; status: string; paid_via: string | null; paid_at: string | null; late: boolean; can_pay_online: boolean; mine: boolean }[]
      }
      set_coaching_charge: {
        Args: { p_charge: string; p_action: string }
        Returns: undefined
      }
      ranking_role: { Args: Record<string, never>; Returns: string }
      list_exercise_ranking: {
        Args: { p_muscle: string | null }
        Returns: { id: string; muscle: string; name: string; aliases: string[]; library_id: string | null; score: number | null; place: number | null; science_score: number | null; web_score: number | null; platform_score: number | null; platform_pros: number; why: string; tip: string; mistake: string; evidence: string; sources: Json; web_sources: Json; origin: string; status: string; web_updated_at: string | null; updated_at: string }[]
      }
      save_exercise_ranking: {
        Args: { p_id: string | null; p_muscle: string; p_name: string; p_aliases: string[]; p_science: number | null; p_why: string; p_tip: string; p_mistake: string; p_evidence: string; p_sources: Json }
        Returns: string
      }
      hide_exercise_ranking: { Args: { p_id: string; p_hide: boolean }; Returns: undefined }
      admin_ranking_settings: { Args: Record<string, never>; Returns: { ciencia: number; web: number; plataforma: number; min_profissionais: number }[] }
      admin_set_ranking_settings: { Args: { p_ciencia: number; p_web: number; p_plataforma: number; p_min: number }; Returns: number }
      ranking_suggestions: { Args: Record<string, never>; Returns: { name: string; pros: number }[] }
      my_planner: {
        Args: { p_from: string; p_to: string }
        Returns: { ref: string; source: string; day: string; start_time: string | null; duration_min: number | null; title: string; category: string; notes: string | null; done: boolean; reminders: number[]; repeat: string; repeat_until: string | null; base_day: string | null; detail: string | null }[]
      }
      save_planner_event: {
        Args: { p_id: string | null; p_title: string; p_category: string; p_day: string; p_time: string | null; p_duration: number | null; p_notes: string | null; p_repeat: string; p_repeat_until: string | null; p_reminders: number[] }
        Returns: string
      }
      delete_planner_event: { Args: { p_id: string }; Returns: undefined }
      set_planner_done: { Args: { p_ref: string; p_day: string; p_done: boolean }; Returns: undefined }
      my_planner_settings: { Args: Record<string, never>; Returns: { appt_reminders: number[]; sound: string }[] }
      save_planner_settings: { Args: { p_appt: number[]; p_sound: string }; Returns: undefined }
      save_my_gyms: {
        Args: { p_gyms: Json }
        Returns: string
      }
      send_chat_message: {
        Args: { p_thread: string; p_body: string }
        Returns: number
      }
      chat_unread_total: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      set_my_goal: {
        Args: { p_goal: string }
        Returns: { user_id: string; goal: string; updated_at: string }[]
      }
      set_my_phone: {
        Args: { p_phone: string }
        Returns: { phone: string; phone_verified_at: string | null }[]
      }
      set_my_location: {
        Args: { p_uf: string; p_city: string; p_neighborhood: string | null; p_lat: number | null; p_lng: number | null }
        Returns: { user_id: string; uf: string; city: string; neighborhood: string | null; lat: number | null; lng: number | null; updated_at: string }[]
      }
      submit_feed_video: {
        Args: { p_url: string; p_title: string; p_description: string | null }
        Returns: { id: string; professional_id: string; youtube_id: string | null; storage_path?: string | null; title: string; description: string | null; status: string; review_reason: string | null; reviewed_by: string | null; reviewed_at: string | null; approved_at: string | null; created_at: string }[]
      }
      submit_feed_video_file: {
        Args: { p_path: string; p_title: string; p_description: string | null }
        Returns: { id: string; professional_id: string; youtube_id: string | null; storage_path?: string | null; title: string; description: string | null; status: string; review_reason: string | null; reviewed_by: string | null; reviewed_at: string | null; approved_at: string | null; created_at: string }[]
      }
      remove_feed_video: {
        Args: { p_video_id: string }
        Returns: { id: string; professional_id: string; youtube_id: string | null; storage_path?: string | null; title: string; description: string | null; status: string; review_reason: string | null; reviewed_by: string | null; reviewed_at: string | null; approved_at: string | null; created_at: string }[]
      }
      review_feed_video: {
        Args: { p_video_id: string; p_decision: string; p_reason: string }
        Returns: { id: string; professional_id: string; youtube_id: string | null; storage_path?: string | null; title: string; description: string | null; status: string; review_reason: string | null; reviewed_by: string | null; reviewed_at: string | null; approved_at: string | null; created_at: string }[]
      }
      list_feed_videos_for_review: {
        Args: { p_status: string; p_page: number }
        Returns: { video_id: string; youtube_id: string | null; title: string; description: string | null; status: string; professional_id: string; professional_name: string; review_reason: string | null; created_at: string; storage_path?: string | null }[]
      }
      student_video_feed: {
        Args: { p_lat: number | null; p_lng: number | null; p_page: number }
        Returns: { video_id: string; youtube_id: string | null; title: string; description: string | null; professional_id: string; professional_name: string; specialty: string | null; uf: string | null; city: string | null; neighborhood: string | null; proximity: string; distance_km: number | null; published_at: string; storage_path?: string | null }[]
      }
      booking_hold_minutes: { Args: Record<never, never>; Returns: number }
      set_booking_hold_minutes: { Args: {p_expected:number;p_minutes:number}; Returns:number }
      create_booking_hold: { Args: {p_request:string;p_professional:string;p_day:string;p_hour:number;p_availability:number;p_terms:string}; Returns: Database['public']['Tables']['booking_reservations']['Row'] }
      cancel_booking_hold: { Args: {p_id:string}; Returns: Database['public']['Tables']['booking_reservations']['Row'] }
      accept_student_link: {
        Args: { p_expected_version: number; p_student_id: string }
        Returns: {
          accepted_at: string | null
          professional_id: string
          requested_at: string
          revoked_at: string | null
          state: string
          student_id: string
          version: number
        }[]
        SetofOptions: {
          from: "*"
          to: "student_professional_links"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      admin_participant_overview: {
        Args: { p_page: number; p_query: string }
        Returns: {
          available_cents: number
          checked_at: string
          display_name: string
          esg_approved: number
          esg_pending: number
          esg_rejected: number
          joined_at: string
          participant_id: string
          participant_role: string
          professional_approved: boolean
          reserved_cents: number
          wallet_initialized: boolean
          wallet_updated_at: string
          wallet_version: number
        }[]
      }
      cancel_wallet_withdrawal: {
        Args: { p_withdrawal_id: string }
        Returns: {
          amount_cents: number
          cancelled_at: string | null
          created_at: string
          id: string
          request_id: string
          status: string
          user_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "wallet_withdrawals"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      complete_training_plan: {
        Args: { p_plan_id: string }
        Returns: {
          completed_at: string
          plan_id: string
          student_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "training_completions"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      create_ranking_policy_draft: {
        Args: {
          p_notes: string
          p_partner_services: string
          p_pool_basis: string
          p_rating: string
          p_referrals: string
          p_request_id: string
          p_title: string
        }
        Returns: {
          created_at: string
          created_by: string
          id: string
          notes: string
          partner_services: string
          pool_basis: string
          rating: string
          referrals: string
          request_id: string
          title: string
        }[]
        SetofOptions: {
          from: "*"
          to: "ranking_policy_drafts"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      create_training_plan: {
        Args: {
          p_content: string
          p_expected_link_version: number
          p_request_id: string
          p_student_id: string
          p_title: string
        }
        Returns: {
          content: string
          created_at: string
          id: string
          link_version: number
          professional_id: string
          request_id: string
          student_id: string
          title: string
        }[]
        SetofOptions: {
          from: "*"
          to: "training_plans"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      ensure_wallet_account: {
        Args: never
        Returns: {
          available_cents: number
          reserved_cents: number
          updated_at: string
          user_id: string
          version: number
        }[]
        SetofOptions: {
          from: "*"
          to: "wallet_accounts"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      get_professional_booking_terms: {
        Args: { p_professional_id: string }
        Returns: {
          created_at: string
          deposit_basis_points: number
          deposit_cents: number
          free_cancel_hours: number
          id: string
          no_show_deposit_retained: boolean
          price_cents: number
          professional_id: string
          version: number
        }[]
      }
      list_approved_professionals: {
        Args: { p_page: number }
        Returns: {
          display_name: string
          professional_id: string
        }[]
      }
      list_participant_links: {
        Args: { p_page: number }
        Returns: {
          accepted_at: string
          participant_name: string
          professional_id: string
          requested_at: string
          revoked_at: string
          state: string
          student_id: string
          version: number
        }[]
      }
      list_released_availability: {
        Args: { p_month: string; p_professional_id: string }
        Returns: {
          available_hours: number[]
          day: string
          professional_id: string
        }[]
      }
      quote_booking_slot: {
        Args: { p_day: string; p_hour: number; p_professional_id: string }
        Returns: {
          availability_version: number
          balance_cents: number
          day: string
          deposit_basis_points: number
          deposit_cents: number
          ends_at: string
          free_cancel_deadline: string
          free_cancel_hours: number
          hour: number
          no_show_deposit_retained: boolean
          price_cents: number
          professional_id: string
          quoted_at: string
          starts_at: string
          terms_id: string
          terms_version: number
        }[]
      }
      read_training_notification: {
        Args: { p_plan_id: string }
        Returns: {
          created_at: string
          plan_id: string
          read_at: string | null
          recipient_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "training_plan_notifications"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      request_student_link: {
        Args: { p_professional_id: string }
        Returns: {
          accepted_at: string | null
          professional_id: string
          requested_at: string
          revoked_at: string | null
          state: string
          student_id: string
          version: number
        }[]
        SetofOptions: {
          from: "*"
          to: "student_professional_links"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      reserve_wallet_withdrawal: {
        Args: { p_amount_cents: number; p_request_id: string }
        Returns: {
          amount_cents: number
          cancelled_at: string | null
          created_at: string
          id: string
          request_id: string
          status: string
          user_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "wallet_withdrawals"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      review_esg_project: {
        Args: {
          p_decision: string
          p_expected_version: number
          p_project_id: string
          p_reason: string
        }
        Returns: {
          category: string
          description: string
          id: string
          owner_id: string
          request_id: string
          review_reason: string | null
          reviewed_at: string | null
          status: string
          submitted_at: string
          title: string
          version: number
        }[]
        SetofOptions: {
          from: "*"
          to: "esg_projects"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      review_professional_application: {
        Args: {
          p_applicant_id: string
          p_decision: string
          p_expected_version: number
          p_reason: string
        }
        Returns: {
          applicant_id: string
          applicant_name: string
          credential: string
          requested_at: string
          review_reason: string | null
          reviewed_at: string | null
          specialty: string
          status: string
          version: number
        }[]
        SetofOptions: {
          from: "*"
          to: "professional_applications"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      revoke_student_link: {
        Args: { p_expected_version: number; p_student_id: string }
        Returns: {
          accepted_at: string | null
          professional_id: string
          requested_at: string
          revoked_at: string | null
          state: string
          student_id: string
          version: number
        }[]
        SetofOptions: {
          from: "*"
          to: "student_professional_links"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      save_professional_availability: {
        Args: {
          p_day: string
          p_expected_version: number
          p_hours: number[]
          p_released: boolean
        }
        Returns: {
          available_hours: number[]
          day: string
          professional_id: string
          released: boolean
          updated_at: string
          version: number
        }[]
        SetofOptions: {
          from: "*"
          to: "professional_availability_days"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      save_professional_booking_terms: {
        Args: {
          p_deposit_basis_points: number
          p_expected_version: number
          p_free_cancel_hours: number
          p_price_cents: number
          p_request_id: string
        }
        Returns: {
          created_at: string
          deposit_basis_points: number
          deposit_cents: number | null
          free_cancel_hours: number
          id: string
          no_show_deposit_retained: boolean
          price_cents: number
          professional_id: string
          request_id: string
          version: number
        }[]
        SetofOptions: {
          from: "*"
          to: "professional_booking_terms"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      submit_esg_project: {
        Args: {
          p_category: string
          p_description: string
          p_request_id: string
          p_title: string
        }
        Returns: {
          category: string
          description: string
          id: string
          owner_id: string
          request_id: string
          review_reason: string | null
          reviewed_at: string | null
          status: string
          submitted_at: string
          title: string
          version: number
        }[]
        SetofOptions: {
          from: "*"
          to: "esg_projects"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      submit_professional_application: {
        Args: { p_credential: string; p_specialty: string }
        Returns: {
          applicant_id: string
          applicant_name: string
          credential: string
          requested_at: string
          review_reason: string | null
          reviewed_at: string | null
          specialty: string
          status: string
          version: number
        }[]
        SetofOptions: {
          from: "*"
          to: "professional_applications"
          isOneToOne: false
          isSetofReturn: true
        }
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
