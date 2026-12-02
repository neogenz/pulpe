export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      asset: {
        Row: {
          archived_at: string | null
          category_id: string
          created_at: string
          currency: string
          direction: string
          id: string
          in_pulpe: boolean
          name: string
          separated_from_budget: boolean
          suggestion_dismissed_at: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          archived_at?: string | null
          category_id: string
          created_at?: string
          currency: string
          direction: string
          id?: string
          in_pulpe?: boolean
          name: string
          separated_from_budget?: boolean
          suggestion_dismissed_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          archived_at?: string | null
          category_id?: string
          created_at?: string
          currency?: string
          direction?: string
          id?: string
          in_pulpe?: boolean
          name?: string
          separated_from_budget?: boolean
          suggestion_dismissed_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "asset_category_id_user_id_fkey"
            columns: ["category_id", "user_id"]
            isOneToOne: false
            referencedRelation: "asset_category"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      asset_category: {
        Row: {
          created_at: string
          id: string
          name: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      asset_snapshot: {
        Row: {
          asset_id: string
          id: string
          recorded_at: string
          user_id: string
          value: string
        }
        Insert: {
          asset_id: string
          id?: string
          recorded_at?: string
          user_id: string
          value: string
        }
        Update: {
          asset_id?: string
          id?: string
          recorded_at?: string
          user_id?: string
          value?: string
        }
        Relationships: [
          {
            foreignKeyName: "asset_snapshot_asset_id_user_id_fkey"
            columns: ["asset_id", "user_id"]
            isOneToOne: false
            referencedRelation: "asset"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      asset_transfer: {
        Row: {
          amount: string
          from_asset_id: string | null
          id: string
          is_creation: boolean
          to_asset_id: string | null
          transferred_at: string
          user_id: string
        }
        Insert: {
          amount: string
          from_asset_id?: string | null
          id?: string
          is_creation?: boolean
          to_asset_id?: string | null
          transferred_at?: string
          user_id: string
        }
        Update: {
          amount?: string
          from_asset_id?: string | null
          id?: string
          is_creation?: boolean
          to_asset_id?: string | null
          transferred_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "asset_transfer_from_fkey"
            columns: ["from_asset_id", "user_id"]
            isOneToOne: false
            referencedRelation: "asset"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "asset_transfer_to_fkey"
            columns: ["to_asset_id", "user_id"]
            isOneToOne: false
            referencedRelation: "asset"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      budget_line: {
        Row: {
          account_id: string | null
          amount: string | null
          asset_id: string | null
          budget_id: string
          checked_at: string | null
          created_at: string
          exchange_rate: number | null
          id: string
          is_manually_adjusted: boolean
          is_savings_goal_plan_adjustment: boolean
          kind: Database["public"]["Enums"]["transaction_kind"]
          name: string
          original_amount: string | null
          original_currency: string | null
          recurrence: Database["public"]["Enums"]["transaction_recurrence"]
          savings_goal_id: string | null
          savings_withdrawal_group_id: string | null
          source_savings_goal_id: string | null
          source_savings_goal_name: string | null
          spread_group_id: string | null
          target_currency: string | null
          template_line_id: string | null
          updated_at: string
        }
        Insert: {
          account_id?: string | null
          amount?: string | null
          asset_id?: string | null
          budget_id: string
          checked_at?: string | null
          created_at?: string
          exchange_rate?: number | null
          id?: string
          is_manually_adjusted?: boolean
          is_savings_goal_plan_adjustment?: boolean
          kind: Database["public"]["Enums"]["transaction_kind"]
          name: string
          original_amount?: string | null
          original_currency?: string | null
          recurrence: Database["public"]["Enums"]["transaction_recurrence"]
          savings_goal_id?: string | null
          savings_withdrawal_group_id?: string | null
          source_savings_goal_id?: string | null
          source_savings_goal_name?: string | null
          spread_group_id?: string | null
          target_currency?: string | null
          template_line_id?: string | null
          updated_at?: string
        }
        Update: {
          account_id?: string | null
          amount?: string | null
          asset_id?: string | null
          budget_id?: string
          checked_at?: string | null
          created_at?: string
          exchange_rate?: number | null
          id?: string
          is_manually_adjusted?: boolean
          is_savings_goal_plan_adjustment?: boolean
          kind?: Database["public"]["Enums"]["transaction_kind"]
          name?: string
          original_amount?: string | null
          original_currency?: string | null
          recurrence?: Database["public"]["Enums"]["transaction_recurrence"]
          savings_goal_id?: string | null
          savings_withdrawal_group_id?: string | null
          source_savings_goal_id?: string | null
          source_savings_goal_name?: string | null
          spread_group_id?: string | null
          target_currency?: string | null
          template_line_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "budget_line_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "asset"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "budget_line_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "asset"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "budget_line_budget_id_fkey"
            columns: ["budget_id"]
            isOneToOne: false
            referencedRelation: "monthly_budget"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "budget_line_savings_goal_id_fkey"
            columns: ["savings_goal_id"]
            isOneToOne: false
            referencedRelation: "savings_goal"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "budget_line_source_savings_goal_id_fkey"
            columns: ["source_savings_goal_id"]
            isOneToOne: false
            referencedRelation: "savings_goal"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "budget_line_template_line_id_fkey"
            columns: ["template_line_id"]
            isOneToOne: false
            referencedRelation: "template_line"
            referencedColumns: ["id"]
          },
        ]
      }
      budget_line_tag: {
        Row: {
          budget_line_id: string
          created_at: string
          tag_id: string
        }
        Insert: {
          budget_line_id: string
          created_at?: string
          tag_id: string
        }
        Update: {
          budget_line_id?: string
          created_at?: string
          tag_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "budget_line_tag_budget_line_id_fkey"
            columns: ["budget_line_id"]
            isOneToOne: false
            referencedRelation: "budget_line"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "budget_line_tag_tag_id_fkey"
            columns: ["tag_id"]
            isOneToOne: false
            referencedRelation: "tag"
            referencedColumns: ["id"]
          },
        ]
      }
      mcp_activity: {
        Row: {
          connection_id: string
          created_at: string
          id: string
          outcome: string
          tool: string
          user_id: string
        }
        Insert: {
          connection_id: string
          created_at?: string
          id?: string
          outcome: string
          tool: string
          user_id: string
        }
        Update: {
          connection_id?: string
          created_at?: string
          id?: string
          outcome?: string
          tool?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mcp_activity_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "mcp_connection"
            referencedColumns: ["id"]
          },
        ]
      }
      mcp_connection: {
        Row: {
          authorized_at: string
          client_id: string
          client_name: string
          encrypted_upstream: string | null
          generation: string
          grant_expires_at: string | null
          id: string
          mode: string
          revoked_at: string | null
          user_id: string
          wrapped_client_key: string | null
        }
        Insert: {
          authorized_at?: string
          client_id: string
          client_name: string
          encrypted_upstream?: string | null
          generation?: string
          grant_expires_at?: string | null
          id?: string
          mode: string
          revoked_at?: string | null
          user_id: string
          wrapped_client_key?: string | null
        }
        Update: {
          authorized_at?: string
          client_id?: string
          client_name?: string
          encrypted_upstream?: string | null
          generation?: string
          grant_expires_at?: string | null
          id?: string
          mode?: string
          revoked_at?: string | null
          user_id?: string
          wrapped_client_key?: string | null
        }
        Relationships: []
      }
      mcp_oauth_authorization: {
        Row: {
          challenge: string
          client_id: string
          code_hash: string | null
          connection_id: string | null
          expires_at: string
          generation: string | null
          id: string
          redirect_uri: string
          resource: string
          state: string | null
          status: string
        }
        Insert: {
          challenge: string
          client_id: string
          code_hash?: string | null
          connection_id?: string | null
          expires_at?: string
          generation?: string | null
          id?: string
          redirect_uri: string
          resource: string
          state?: string | null
          status?: string
        }
        Update: {
          challenge?: string
          client_id?: string
          code_hash?: string | null
          connection_id?: string | null
          expires_at?: string
          generation?: string | null
          id?: string
          redirect_uri?: string
          resource?: string
          state?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "mcp_oauth_authorization_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "mcp_oauth_client"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mcp_oauth_authorization_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "mcp_connection"
            referencedColumns: ["id"]
          },
        ]
      }
      mcp_oauth_client: {
        Row: {
          created_at: string
          encrypted_metadata: string
          id: string
        }
        Insert: {
          created_at?: string
          encrypted_metadata: string
          id: string
        }
        Update: {
          created_at?: string
          encrypted_metadata?: string
          id?: string
        }
        Relationships: []
      }
      mcp_oauth_token: {
        Row: {
          access_expires_at: string
          access_hash: string
          connection_id: string
          consumed_at: string | null
          generation: string
          id: string
          refresh_expires_at: string
          refresh_hash: string
          replaced_at: string | null
        }
        Insert: {
          access_expires_at: string
          access_hash: string
          connection_id: string
          consumed_at?: string | null
          generation: string
          id?: string
          refresh_expires_at: string
          refresh_hash: string
          replaced_at?: string | null
        }
        Update: {
          access_expires_at?: string
          access_hash?: string
          connection_id?: string
          consumed_at?: string | null
          generation?: string
          id?: string
          refresh_expires_at?: string
          refresh_hash?: string
          replaced_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "mcp_oauth_token_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "mcp_connection"
            referencedColumns: ["id"]
          },
        ]
      }
      monthly_budget: {
        Row: {
          created_at: string
          description: string
          ending_balance: string | null
          id: string
          month: number
          template_id: string
          updated_at: string
          user_id: string | null
          year: number
        }
        Insert: {
          created_at?: string
          description: string
          ending_balance?: string | null
          id?: string
          month: number
          template_id: string
          updated_at?: string
          user_id?: string | null
          year: number
        }
        Update: {
          created_at?: string
          description?: string
          ending_balance?: string | null
          id?: string
          month?: number
          template_id?: string
          updated_at?: string
          user_id?: string | null
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "budgets_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "template"
            referencedColumns: ["id"]
          },
        ]
      }
      savings_goal: {
        Row: {
          balance_revision: number
          created_at: string
          exchange_rate: number | null
          id: string
          initial_amount: string | null
          name: string
          original_currency: string | null
          original_target_amount: string | null
          priority: Database["public"]["Enums"]["priority_level"] | null
          start_date: string | null
          status: Database["public"]["Enums"]["savings_goal_status"]
          target_amount: string | null
          target_currency: string | null
          target_date: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          balance_revision?: number
          created_at?: string
          exchange_rate?: number | null
          id?: string
          initial_amount?: string | null
          name: string
          original_currency?: string | null
          original_target_amount?: string | null
          priority?: Database["public"]["Enums"]["priority_level"] | null
          start_date?: string | null
          status?: Database["public"]["Enums"]["savings_goal_status"]
          target_amount?: string | null
          target_currency?: string | null
          target_date?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          balance_revision?: number
          created_at?: string
          exchange_rate?: number | null
          id?: string
          initial_amount?: string | null
          name?: string
          original_currency?: string | null
          original_target_amount?: string | null
          priority?: Database["public"]["Enums"]["priority_level"] | null
          start_date?: string | null
          status?: Database["public"]["Enums"]["savings_goal_status"]
          target_amount?: string | null
          target_currency?: string | null
          target_date?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      savings_goal_plan_withdrawal: {
        Row: {
          amount: string
          created_at: string
          id: string
          month: number
          savings_goal_id: string
          updated_at: string
          user_id: string
          year: number
        }
        Insert: {
          amount: string
          created_at?: string
          id?: string
          month: number
          savings_goal_id: string
          updated_at?: string
          user_id: string
          year: number
        }
        Update: {
          amount?: string
          created_at?: string
          id?: string
          month?: number
          savings_goal_id?: string
          updated_at?: string
          user_id?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "savings_goal_plan_withdrawal_savings_goal_id_fkey"
            columns: ["savings_goal_id"]
            isOneToOne: false
            referencedRelation: "savings_goal"
            referencedColumns: ["id"]
          },
        ]
      }
      tag: {
        Row: {
          created_at: string
          id: string
          name: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      template: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_default: boolean
          name: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_default?: boolean
          name: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_default?: boolean
          name?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      template_line: {
        Row: {
          account_id: string | null
          amount: string | null
          asset_id: string | null
          created_at: string
          description: string | null
          exchange_rate: number | null
          id: string
          kind: Database["public"]["Enums"]["transaction_kind"]
          name: string
          original_amount: string | null
          original_currency: string | null
          recurrence: Database["public"]["Enums"]["transaction_recurrence"]
          savings_goal_id: string | null
          target_currency: string | null
          template_id: string
          updated_at: string
        }
        Insert: {
          account_id?: string | null
          amount?: string | null
          asset_id?: string | null
          created_at?: string
          description?: string | null
          exchange_rate?: number | null
          id?: string
          kind: Database["public"]["Enums"]["transaction_kind"]
          name: string
          original_amount?: string | null
          original_currency?: string | null
          recurrence: Database["public"]["Enums"]["transaction_recurrence"]
          savings_goal_id?: string | null
          target_currency?: string | null
          template_id: string
          updated_at?: string
        }
        Update: {
          account_id?: string | null
          amount?: string | null
          asset_id?: string | null
          created_at?: string
          description?: string | null
          exchange_rate?: number | null
          id?: string
          kind?: Database["public"]["Enums"]["transaction_kind"]
          name?: string
          original_amount?: string | null
          original_currency?: string | null
          recurrence?: Database["public"]["Enums"]["transaction_recurrence"]
          savings_goal_id?: string | null
          target_currency?: string | null
          template_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "template_line_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "asset"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "template_line_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "asset"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "template_line_savings_goal_id_fkey"
            columns: ["savings_goal_id"]
            isOneToOne: false
            referencedRelation: "savings_goal"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "template_transactions_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "template"
            referencedColumns: ["id"]
          },
        ]
      }
      template_line_tag: {
        Row: {
          created_at: string
          tag_id: string
          template_line_id: string
        }
        Insert: {
          created_at?: string
          tag_id: string
          template_line_id: string
        }
        Update: {
          created_at?: string
          tag_id?: string
          template_line_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "template_line_tag_tag_id_fkey"
            columns: ["tag_id"]
            isOneToOne: false
            referencedRelation: "tag"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "template_line_tag_template_line_id_fkey"
            columns: ["template_line_id"]
            isOneToOne: false
            referencedRelation: "template_line"
            referencedColumns: ["id"]
          },
        ]
      }
      transaction: {
        Row: {
          account_id: string | null
          amount: string | null
          budget_id: string
          budget_line_id: string | null
          checked_at: string | null
          created_at: string
          exchange_rate: number | null
          id: string
          import_fingerprint: string | null
          kind: Database["public"]["Enums"]["transaction_kind"]
          name: string
          original_amount: string | null
          original_currency: string | null
          source_savings_goal_id: string | null
          source_savings_goal_name: string | null
          target_currency: string | null
          transaction_date: string
          updated_at: string
        }
        Insert: {
          account_id?: string | null
          amount?: string | null
          budget_id: string
          budget_line_id?: string | null
          checked_at?: string | null
          created_at?: string
          exchange_rate?: number | null
          id?: string
          import_fingerprint?: string | null
          kind: Database["public"]["Enums"]["transaction_kind"]
          name: string
          original_amount?: string | null
          original_currency?: string | null
          source_savings_goal_id?: string | null
          source_savings_goal_name?: string | null
          target_currency?: string | null
          transaction_date?: string
          updated_at?: string
        }
        Update: {
          account_id?: string | null
          amount?: string | null
          budget_id?: string
          budget_line_id?: string | null
          checked_at?: string | null
          created_at?: string
          exchange_rate?: number | null
          id?: string
          import_fingerprint?: string | null
          kind?: Database["public"]["Enums"]["transaction_kind"]
          name?: string
          original_amount?: string | null
          original_currency?: string | null
          source_savings_goal_id?: string | null
          source_savings_goal_name?: string | null
          target_currency?: string | null
          transaction_date?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "transaction_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "asset"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transaction_budget_id_fkey"
            columns: ["budget_id"]
            isOneToOne: false
            referencedRelation: "monthly_budget"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transaction_budget_line_id_fkey"
            columns: ["budget_line_id"]
            isOneToOne: false
            referencedRelation: "budget_line"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transaction_source_savings_goal_id_fkey"
            columns: ["source_savings_goal_id"]
            isOneToOne: false
            referencedRelation: "savings_goal"
            referencedColumns: ["id"]
          },
        ]
      }
      transaction_import_fingerprint: {
        Row: {
          budget_id: string
          created_at: string
          fingerprint: string
        }
        Insert: {
          budget_id: string
          created_at?: string
          fingerprint: string
        }
        Update: {
          budget_id?: string
          created_at?: string
          fingerprint?: string
        }
        Relationships: [
          {
            foreignKeyName: "transaction_import_fingerprint_budget_id_fkey"
            columns: ["budget_id"]
            isOneToOne: false
            referencedRelation: "monthly_budget"
            referencedColumns: ["id"]
          },
        ]
      }
      transaction_tag: {
        Row: {
          created_at: string
          tag_id: string
          transaction_id: string
        }
        Insert: {
          created_at?: string
          tag_id: string
          transaction_id: string
        }
        Update: {
          created_at?: string
          tag_id?: string
          transaction_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "transaction_tag_tag_id_fkey"
            columns: ["tag_id"]
            isOneToOne: false
            referencedRelation: "tag"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transaction_tag_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "transaction"
            referencedColumns: ["id"]
          },
        ]
      }
      user_default_account: {
        Row: {
          asset_id: string
          created_at: string
          updated_at: string
          user_id: string
        }
        Insert: {
          asset_id: string
          created_at?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          asset_id?: string
          created_at?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_default_account_asset_id_user_id_fkey"
            columns: ["asset_id", "user_id"]
            isOneToOne: false
            referencedRelation: "asset"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      user_encryption_key: {
        Row: {
          created_at: string
          kdf_iterations: number
          key_check: string | null
          salt: string
          updated_at: string
          user_id: string
          wrapped_dek: string | null
        }
        Insert: {
          created_at?: string
          kdf_iterations?: number
          key_check?: string | null
          salt: string
          updated_at?: string
          user_id: string
          wrapped_dek?: string | null
        }
        Update: {
          created_at?: string
          kdf_iterations?: number
          key_check?: string | null
          salt?: string
          updated_at?: string
          user_id?: string
          wrapped_dek?: string | null
        }
        Relationships: []
      }
      user_feedback: {
        Row: {
          app_version: string
          budget_clarity: number | null
          comment: string | null
          created_at: string
          current_month: number | null
          future_planning: number | null
          home_clarity: number | null
          id: string
          ios_version: string | null
          onboarding: number | null
          overall_rating: number
          platform: string
          user_id: string
        }
        Insert: {
          app_version: string
          budget_clarity?: number | null
          comment?: string | null
          created_at?: string
          current_month?: number | null
          future_planning?: number | null
          home_clarity?: number | null
          id?: string
          ios_version?: string | null
          onboarding?: number | null
          overall_rating: number
          platform?: string
          user_id: string
        }
        Update: {
          app_version?: string
          budget_clarity?: number | null
          comment?: string | null
          created_at?: string
          current_month?: number | null
          future_planning?: number | null
          home_clarity?: number | null
          id?: string
          ios_version?: string | null
          onboarding?: number | null
          overall_rating?: number
          platform?: string
          user_id?: string
        }
        Relationships: []
      }
      user_locale_preference: {
        Row: {
          created_at: string
          locale: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          locale: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          locale?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_reconciliation: {
        Row: {
          last_completed_at: string | null
          starting_amount: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          last_completed_at?: string | null
          starting_amount?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          last_completed_at?: string | null
          starting_amount?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      asset_latest_snapshot: {
        Row: {
          asset_id: string | null
          recorded_at: string | null
          user_id: string | null
          value: string | null
        }
        Relationships: [
          {
            foreignKeyName: "asset_snapshot_asset_id_user_id_fkey"
            columns: ["asset_id", "user_id"]
            isOneToOne: false
            referencedRelation: "asset"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
    }
    Functions: {
      apply_savings_goal_deletion: {
        Args: { p_goal_id: string; p_mode: string; p_revision: Json }
        Returns: {
          budget_id: string
        }[]
      }
      apply_savings_goal_generation_stop: {
        Args: {
          p_budget_line_ids: string[]
          p_goal_id: string
          p_min_period_index: number
          p_mode: string
        }
        Returns: {
          budget_id: string
          line_id: string
        }[]
      }
      apply_savings_goal_plan: {
        Args: {
          p_goal_id: string
          p_line_updates?: Json
          p_min_period_index: number
          p_plan_withdrawals?: Json
        }
        Returns: {
          account_id: string | null
          amount: string | null
          asset_id: string | null
          budget_id: string
          checked_at: string | null
          created_at: string
          exchange_rate: number | null
          id: string
          is_manually_adjusted: boolean
          is_savings_goal_plan_adjustment: boolean
          kind: Database["public"]["Enums"]["transaction_kind"]
          name: string
          original_amount: string | null
          original_currency: string | null
          recurrence: Database["public"]["Enums"]["transaction_recurrence"]
          savings_goal_id: string | null
          savings_withdrawal_group_id: string | null
          source_savings_goal_id: string | null
          source_savings_goal_name: string | null
          spread_group_id: string | null
          target_currency: string | null
          template_line_id: string | null
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "budget_line"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      apply_savings_goal_plan_core: {
        Args: {
          p_goal_id: string
          p_line_updates?: Json
          p_min_period_index: number
          p_plan_withdrawals?: Json
        }
        Returns: {
          account_id: string | null
          amount: string | null
          asset_id: string | null
          budget_id: string
          checked_at: string | null
          created_at: string
          exchange_rate: number | null
          id: string
          is_manually_adjusted: boolean
          is_savings_goal_plan_adjustment: boolean
          kind: Database["public"]["Enums"]["transaction_kind"]
          name: string
          original_amount: string | null
          original_currency: string | null
          recurrence: Database["public"]["Enums"]["transaction_recurrence"]
          savings_goal_id: string | null
          savings_withdrawal_group_id: string | null
          source_savings_goal_id: string | null
          source_savings_goal_name: string | null
          spread_group_id: string | null
          target_currency: string | null
          template_line_id: string | null
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "budget_line"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      apply_savings_goal_plan_with_destinations: {
        Args: {
          p_expected_revision: number
          p_goal_id: string
          p_line_updates: Json
          p_min_period_index: number
          p_plan_withdrawals: Json
        }
        Returns: Json
      }
      apply_savings_goal_plan_with_destinations_core: {
        Args: {
          p_goal_id: string
          p_line_updates?: Json
          p_min_period_index: number
          p_plan_withdrawals?: Json
        }
        Returns: Json
      }
      apply_template_line_operations: {
        Args: {
          budget_ids?: string[]
          created_lines?: Json
          delete_ids?: string[]
          template_id: string
          updated_lines?: Json
        }
        Returns: string[]
      }
      apply_template_line_operations_with_tags: {
        Args: {
          p_budget_ids?: string[]
          p_created_lines?: Json
          p_delete_ids?: string[]
          p_line_tag_pairs?: Json
          p_template_id: string
          p_updated_lines?: Json
        }
        Returns: string[]
      }
      assert_savings_goal_withdrawal_tags: {
        Args: { p_tag_ids: string[] }
        Returns: undefined
      }
      bulk_replace_template_line_tags_and_sync: {
        Args: { p_budget_ids: string[]; p_line_tag_pairs: Json }
        Returns: undefined
      }
      bump_savings_goal_balance_revision: {
        Args: { p_goal_ids: string[] }
        Returns: undefined
      }
      check_unchecked_transactions: {
        Args: { p_budget_line_id: string }
        Returns: {
          account_id: string | null
          amount: string | null
          budget_id: string
          budget_line_id: string | null
          checked_at: string | null
          created_at: string
          exchange_rate: number | null
          id: string
          import_fingerprint: string | null
          kind: Database["public"]["Enums"]["transaction_kind"]
          name: string
          original_amount: string | null
          original_currency: string | null
          source_savings_goal_id: string | null
          source_savings_goal_name: string | null
          target_currency: string | null
          transaction_date: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "transaction"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      create_asset_with_first_snapshot: {
        Args: {
          p_category_id: string
          p_currency: string
          p_direction: string
          p_funded_amount?: string
          p_funded_from_asset_id?: string
          p_in_pulpe: boolean
          p_name: string
          p_separated_from_budget?: boolean
          p_value: string
        }
        Returns: {
          archived_at: string | null
          category_id: string
          created_at: string
          currency: string
          direction: string
          id: string
          in_pulpe: boolean
          name: string
          separated_from_budget: boolean
          suggestion_dismissed_at: string | null
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "asset"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_budget_from_template: {
        Args: {
          p_description: string
          p_excluded_savings_goal_ids?: string[]
          p_month: number
          p_template_id: string
          p_user_id: string
          p_year: number
        }
        Returns: Json
      }
      create_budget_lines_spread: {
        Args: {
          p_lines?: Json
          p_source_budget_line_id?: string
          p_source_transaction_id?: string
          p_spread_group_id: string
        }
        Returns: {
          account_id: string | null
          amount: string | null
          asset_id: string | null
          budget_id: string
          checked_at: string | null
          created_at: string
          exchange_rate: number | null
          id: string
          is_manually_adjusted: boolean
          is_savings_goal_plan_adjustment: boolean
          kind: Database["public"]["Enums"]["transaction_kind"]
          name: string
          original_amount: string | null
          original_currency: string | null
          recurrence: Database["public"]["Enums"]["transaction_recurrence"]
          savings_goal_id: string | null
          savings_withdrawal_group_id: string | null
          source_savings_goal_id: string | null
          source_savings_goal_name: string | null
          spread_group_id: string | null
          target_currency: string | null
          template_line_id: string | null
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "budget_line"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      create_budgets_from_template: {
        Args: {
          p_excluded_savings_goal_ids_by_period?: Json
          p_periods: Json
          p_template_id: string
          p_user_id: string
        }
        Returns: Json
      }
      create_savings_goal_withdrawal: {
        Args: {
          p_expected_revision: number
          p_goal_id: string
          p_tag_ids?: string[]
          p_transaction: Json
        }
        Returns: {
          account_id: string | null
          amount: string | null
          budget_id: string
          budget_line_id: string | null
          checked_at: string | null
          created_at: string
          exchange_rate: number | null
          id: string
          import_fingerprint: string | null
          kind: Database["public"]["Enums"]["transaction_kind"]
          name: string
          original_amount: string | null
          original_currency: string | null
          source_savings_goal_id: string | null
          source_savings_goal_name: string | null
          target_currency: string | null
          transaction_date: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "transaction"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_template_with_lines: {
        Args: {
          p_description?: string
          p_is_default?: boolean
          p_lines?: Json
          p_name: string
          p_user_id: string
        }
        Returns: Json
      }
      delete_savings_goal_withdrawal: {
        Args: { p_expected_revision: number; p_transaction_id: string }
        Returns: undefined
      }
      generate_budgets_from_template: {
        Args: {
          p_count?: number
          p_excluded_savings_goal_ids_by_period?: Json
          p_start_month: number
          p_start_year: number
          p_template_id: string
          p_user_id: string
        }
        Returns: Json
      }
      get_savings_goal_deletion_impact: {
        Args: { p_goal_id: string }
        Returns: Json
      }
      list_asset_movements: {
        Args: { p_since: string }
        Returns: {
          account_id: string
          amount: string
          asset_id: string
          budget_line_id: string
          checked_at: string
          id: string
          kind: Database["public"]["Enums"]["transaction_kind"]
          movement: string
        }[]
      }
      list_asset_movements_for: {
        Args: { p_asset_id?: string; p_since: string }
        Returns: {
          account_id: string
          amount: string
          asset_id: string
          budget_line_id: string
          checked_at: string
          id: string
          kind: Database["public"]["Enums"]["transaction_kind"]
          movement: string
          name: string
        }[]
      }
      lock_savings_goal_for_withdrawal: {
        Args: { p_expected_revision: number; p_goal_id: string }
        Returns: string
      }
      mcp_oauth_claim_refresh: {
        Args: { p_client_id: string; p_hash: string }
        Returns: Json
      }
      mcp_oauth_complete_authorization: {
        Args: {
          p_client_name: string
          p_code_hash: string
          p_generation: string
          p_id: string
          p_mode: string
          p_upstream: string
          p_user_id: string
          p_wrapped_key: string
        }
        Returns: string
      }
      mcp_oauth_exchange_code: {
        Args: {
          p_access_expires_at: string
          p_access_hash: string
          p_client_id: string
          p_code_hash: string
          p_redirect_uri: string
          p_refresh_hash: string
          p_resource: string
        }
        Returns: boolean
      }
      mcp_oauth_finish_refresh: {
        Args: {
          p_access_expires_at: string
          p_access_hash: string
          p_refresh_hash: string
          p_token_id: string
          p_upstream: string
        }
        Returns: boolean
      }
      mcp_oauth_purge_orphan_clients: { Args: never; Returns: undefined }
      reconcile_savings_goal_target_date: {
        Args: {
          p_budget_line_ids: string[]
          p_expected_target_date: string
          p_goal_id: string
          p_mode: string
          p_patch: Json
        }
        Returns: Json
      }
      rekey_user_encrypted_data: {
        Args: {
          p_budget_lines?: Json
          p_key_check?: string
          p_monthly_budgets?: Json
          p_savings_goals?: Json
          p_template_lines?: Json
          p_transactions?: Json
          p_user_id: string
        }
        Returns: undefined
      }
      rekey_user_encrypted_data_core: {
        Args: {
          p_budget_lines?: Json
          p_key_check?: string
          p_monthly_budgets?: Json
          p_savings_goals?: Json
          p_template_lines?: Json
          p_transactions?: Json
          p_user_id: string
        }
        Returns: undefined
      }
      rekey_user_encrypted_data_with_asset_snapshots: {
        Args: {
          p_asset_snapshots?: Json
          p_budget_lines?: Json
          p_key_check?: string
          p_monthly_budgets?: Json
          p_plan_withdrawals?: Json
          p_savings_goals?: Json
          p_template_lines?: Json
          p_transactions?: Json
          p_user_id: string
        }
        Returns: undefined
      }
      rekey_user_encrypted_data_with_asset_transfers: {
        Args: {
          p_asset_snapshots?: Json
          p_asset_transfers?: Json
          p_budget_lines?: Json
          p_key_check?: string
          p_monthly_budgets?: Json
          p_plan_withdrawals?: Json
          p_savings_goals?: Json
          p_starting_amount?: string
          p_template_lines?: Json
          p_transactions?: Json
          p_user_id: string
        }
        Returns: undefined
      }
      rekey_user_encrypted_data_with_plan_withdrawals: {
        Args: {
          p_budget_lines?: Json
          p_key_check?: string
          p_monthly_budgets?: Json
          p_plan_withdrawals?: Json
          p_savings_goals?: Json
          p_template_lines?: Json
          p_transactions?: Json
          p_user_id: string
        }
        Returns: undefined
      }
      rekey_user_encrypted_data_with_starting_amount: {
        Args: {
          p_asset_snapshots?: Json
          p_budget_lines?: Json
          p_key_check?: string
          p_monthly_budgets?: Json
          p_plan_withdrawals?: Json
          p_savings_goals?: Json
          p_starting_amount?: string
          p_template_lines?: Json
          p_transactions?: Json
          p_user_id: string
        }
        Returns: undefined
      }
      replace_budget_line_tags: {
        Args: { p_budget_line_id: string; p_tag_ids: string[] }
        Returns: undefined
      }
      replace_template_line_tags: {
        Args: { p_tag_ids: string[]; p_template_line_id: string }
        Returns: undefined
      }
      replace_transaction_tags: {
        Args: { p_tag_ids: string[]; p_transaction_id: string }
        Returns: undefined
      }
      toggle_budget_line_check: {
        Args: { p_budget_line_id: string }
        Returns: {
          account_id: string | null
          amount: string | null
          asset_id: string | null
          budget_id: string
          checked_at: string | null
          created_at: string
          exchange_rate: number | null
          id: string
          is_manually_adjusted: boolean
          is_savings_goal_plan_adjustment: boolean
          kind: Database["public"]["Enums"]["transaction_kind"]
          name: string
          original_amount: string | null
          original_currency: string | null
          recurrence: Database["public"]["Enums"]["transaction_recurrence"]
          savings_goal_id: string | null
          savings_withdrawal_group_id: string | null
          source_savings_goal_id: string | null
          source_savings_goal_name: string | null
          spread_group_id: string | null
          target_currency: string | null
          template_line_id: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "budget_line"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      toggle_transaction_check: {
        Args: { p_transaction_id: string }
        Returns: {
          account_id: string | null
          amount: string | null
          budget_id: string
          budget_line_id: string | null
          checked_at: string | null
          created_at: string
          exchange_rate: number | null
          id: string
          import_fingerprint: string | null
          kind: Database["public"]["Enums"]["transaction_kind"]
          name: string
          original_amount: string | null
          original_currency: string | null
          source_savings_goal_id: string | null
          source_savings_goal_name: string | null
          target_currency: string | null
          transaction_date: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "transaction"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_budget_line_with_tags: {
        Args: { p_budget_line_id: string; p_patch: Json; p_tag_ids: string[] }
        Returns: {
          account_id: string | null
          amount: string | null
          asset_id: string | null
          budget_id: string
          checked_at: string | null
          created_at: string
          exchange_rate: number | null
          id: string
          is_manually_adjusted: boolean
          is_savings_goal_plan_adjustment: boolean
          kind: Database["public"]["Enums"]["transaction_kind"]
          name: string
          original_amount: string | null
          original_currency: string | null
          recurrence: Database["public"]["Enums"]["transaction_recurrence"]
          savings_goal_id: string | null
          savings_withdrawal_group_id: string | null
          source_savings_goal_id: string | null
          source_savings_goal_name: string | null
          spread_group_id: string | null
          target_currency: string | null
          template_line_id: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "budget_line"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_savings_goal_withdrawal: {
        Args: {
          p_expected_revision: number
          p_patch: Json
          p_tag_ids?: string[]
          p_transaction_id: string
        }
        Returns: {
          account_id: string | null
          amount: string | null
          budget_id: string
          budget_line_id: string | null
          checked_at: string | null
          created_at: string
          exchange_rate: number | null
          id: string
          import_fingerprint: string | null
          kind: Database["public"]["Enums"]["transaction_kind"]
          name: string
          original_amount: string | null
          original_currency: string | null
          source_savings_goal_id: string | null
          source_savings_goal_name: string | null
          target_currency: string | null
          transaction_date: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "transaction"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_template_line_with_tags: {
        Args: { p_patch: Json; p_tag_ids: string[]; p_template_line_id: string }
        Returns: {
          account_id: string | null
          amount: string | null
          asset_id: string | null
          created_at: string
          description: string | null
          exchange_rate: number | null
          id: string
          kind: Database["public"]["Enums"]["transaction_kind"]
          name: string
          original_amount: string | null
          original_currency: string | null
          recurrence: Database["public"]["Enums"]["transaction_recurrence"]
          savings_goal_id: string | null
          target_currency: string | null
          template_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "template_line"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_transaction_with_tags: {
        Args: { p_patch: Json; p_tag_ids: string[]; p_transaction_id: string }
        Returns: {
          account_id: string | null
          amount: string | null
          budget_id: string
          budget_line_id: string | null
          checked_at: string | null
          created_at: string
          exchange_rate: number | null
          id: string
          import_fingerprint: string | null
          kind: Database["public"]["Enums"]["transaction_kind"]
          name: string
          original_amount: string | null
          original_currency: string | null
          source_savings_goal_id: string | null
          source_savings_goal_name: string | null
          target_currency: string | null
          transaction_date: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "transaction"
          isOneToOne: true
          isSetofReturn: false
        }
      }
    }
    Enums: {
      priority_level: "HIGH" | "MEDIUM" | "LOW"
      savings_goal_status: "ACTIVE" | "COMPLETED" | "PAUSED"
      transaction_kind: "income" | "expense" | "saving"
      transaction_recurrence: "fixed" | "one_off"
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      priority_level: ["HIGH", "MEDIUM", "LOW"],
      savings_goal_status: ["ACTIVE", "COMPLETED", "PAUSED"],
      transaction_kind: ["income", "expense", "saving"],
      transaction_recurrence: ["fixed", "one_off"],
    },
  },
} as const

