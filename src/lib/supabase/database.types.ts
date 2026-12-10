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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      admin_log: {
        Row: {
          action: string
          admin_id: string | null
          created_at: string
          details: NonNullable<Json>
          id: number
        }
        ComputedFields: never
        Insert: {
          action: string
          admin_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          id?: number
        }
        Update: {
          action?: string
          admin_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          id?: number
        }
        Relationships: [
          {
            foreignKeyName: "admin_log_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_notes: {
        Row: {
          author_id: string | null
          created_at: string
          id: number
          note: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          author_id?: string | null
          created_at?: string
          id?: number
          note: string
          user_id: string
        }
        Update: {
          author_id?: string | null
          created_at?: string
          id?: number
          note?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_notes_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_notes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      banners: {
        Row: {
          active: boolean
          created_at: string
          duration_seconds: number
          ends_at: string | null
          id: number
          image_url: string | null
          link: string | null
          mobile_image_url: string | null
          sort: number
          starts_at: string | null
          subtitle_ar: string
          subtitle_en: string
          title_ar: string
          title_en: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          duration_seconds?: number
          ends_at?: string | null
          id?: number
          image_url?: string | null
          link?: string | null
          mobile_image_url?: string | null
          sort?: number
          starts_at?: string | null
          subtitle_ar?: string
          subtitle_en?: string
          title_ar?: string
          title_en?: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          duration_seconds?: number
          ends_at?: string | null
          id?: number
          image_url?: string | null
          link?: string | null
          mobile_image_url?: string | null
          sort?: number
          starts_at?: string | null
          subtitle_ar?: string
          subtitle_en?: string
          title_ar?: string
          title_en?: string
          updated_at?: string
        }
        Relationships: []
      }
      categories: {
        Row: {
          active: boolean
          c1: string
          c2: string
          color_primary: string
          color_secondary: string
          created_at: string
          description_ar: string
          description_en: string
          emoji: string
          id: number
          image_url: string | null
          name: string
          parent_id: number | null
          slug: string | null
          sort: number
          title: string
          title_en: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          c1?: string
          c2?: string
          color_primary?: string
          color_secondary?: string
          created_at?: string
          description_ar?: string
          description_en?: string
          emoji?: string
          id?: number
          image_url?: string | null
          name?: string
          parent_id?: number | null
          slug?: string | null
          sort?: number
          title: string
          title_en?: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          c1?: string
          c2?: string
          color_primary?: string
          color_secondary?: string
          created_at?: string
          description_ar?: string
          description_en?: string
          emoji?: string
          id?: number
          image_url?: string | null
          name?: string
          parent_id?: number | null
          slug?: string | null
          sort?: number
          title?: string
          title_en?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "categories_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      coupons: {
        Row: {
          active: boolean
          code: string
          created_at: string
          ends_at: string | null
          id: number
          kind: string
          max_uses: number | null
          min_order: number
          starts_at: string | null
          used_count: number
          value: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code: string
          created_at?: string
          ends_at?: string | null
          id?: number
          kind: string
          max_uses?: number | null
          min_order?: number
          starts_at?: string | null
          used_count?: number
          value: number
        }
        Update: {
          active?: boolean
          code?: string
          created_at?: string
          ends_at?: string | null
          id?: number
          kind?: string
          max_uses?: number | null
          min_order?: number
          starts_at?: string | null
          used_count?: number
          value?: number
        }
        Relationships: []
      }
      deposit_webhook_events: {
        Row: {
          event_id: string
          id: number
          payload_hash: string
          provider_id: number
          received_at: string
          topup_id: number | null
        }
        ComputedFields: never
        Insert: {
          event_id: string
          id?: number
          payload_hash: string
          provider_id: number
          received_at?: string
          topup_id?: number | null
        }
        Update: {
          event_id?: string
          id?: number
          payload_hash?: string
          provider_id?: number
          received_at?: string
          topup_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "deposit_webhook_events_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "payment_providers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deposit_webhook_events_topup_id_fkey"
            columns: ["topup_id"]
            isOneToOne: false
            referencedRelation: "topups"
            referencedColumns: ["id"]
          },
        ]
      }
      digital_codes: {
        Row: {
          code_fingerprint: string
          code_value: string
          created_at: string
          id: number
          order_id: number | null
          product_id: number
          reserved_at: string | null
          reserved_order_id: number | null
          sold_at: string | null
          status: string
          variant_id: number | null
        }
        ComputedFields: never
        Insert: {
          code_fingerprint: string
          code_value: string
          created_at?: string
          id?: number
          order_id?: number | null
          product_id: number
          reserved_at?: string | null
          reserved_order_id?: number | null
          sold_at?: string | null
          status?: string
          variant_id?: number | null
        }
        Update: {
          code_fingerprint?: string
          code_value?: string
          created_at?: string
          id?: number
          order_id?: number | null
          product_id?: number
          reserved_at?: string | null
          reserved_order_id?: number | null
          sold_at?: string | null
          status?: string
          variant_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "digital_codes_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "digital_codes_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "digital_codes_reserved_order_id_fkey"
            columns: ["reserved_order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "digital_codes_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      discounts: {
        Row: {
          active: boolean
          created_at: string
          ends_at: string | null
          id: number
          percent: number
          product_id: number
          starts_at: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          ends_at?: string | null
          id?: number
          percent: number
          product_id: number
          starts_at?: string | null
        }
        Update: {
          active?: boolean
          created_at?: string
          ends_at?: string | null
          id?: number
          percent?: number
          product_id?: number
          starts_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "discounts_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      exchange_rates: {
        Row: {
          base_currency: string
          changed_by: string | null
          created_at: string
          effective_at: string
          id: number
          note: string
          quote_currency: string
          rate: number
        }
        ComputedFields: never
        Insert: {
          base_currency: string
          changed_by?: string | null
          created_at?: string
          effective_at?: string
          id?: number
          note?: string
          quote_currency: string
          rate: number
        }
        Update: {
          base_currency?: string
          changed_by?: string | null
          created_at?: string
          effective_at?: string
          id?: number
          note?: string
          quote_currency?: string
          rate?: number
        }
        Relationships: [
          {
            foreignKeyName: "exchange_rates_base_currency_fkey"
            columns: ["base_currency"]
            isOneToOne: false
            referencedRelation: "supported_currencies"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "exchange_rates_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exchange_rates_quote_currency_fkey"
            columns: ["quote_currency"]
            isOneToOne: false
            referencedRelation: "supported_currencies"
            referencedColumns: ["code"]
          },
        ]
      }
      faqs: {
        Row: {
          active: boolean
          answer_ar: string
          answer_en: string
          created_at: string
          id: number
          question_ar: string
          question_en: string
          sort: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          answer_ar: string
          answer_en?: string
          created_at?: string
          id?: number
          question_ar: string
          question_en?: string
          sort?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          answer_ar?: string
          answer_en?: string
          created_at?: string
          id?: number
          question_ar?: string
          question_en?: string
          sort?: number
          updated_at?: string
        }
        Relationships: []
      }
      favorites: {
        Row: {
          created_at: string
          product_id: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          product_id: number
          user_id: string
        }
        Update: {
          created_at?: string
          product_id?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "favorites_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "favorites_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ledger: {
        Row: {
          amount: number
          balance_after: number
          created_at: string
          currency_code: string
          id: number
          idempotency_key: string | null
          kind: string
          note: string | null
          reference_id: string | null
          reference_type: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          balance_after: number
          created_at?: string
          currency_code?: string
          id?: number
          idempotency_key?: string | null
          kind: string
          note?: string | null
          reference_id?: string | null
          reference_type?: string | null
          user_id: string
        }
        Update: {
          amount?: number
          balance_after?: number
          created_at?: string
          currency_code?: string
          id?: number
          idempotency_key?: string | null
          kind?: string
          note?: string | null
          reference_id?: string | null
          reference_type?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ledger_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: false
            referencedRelation: "supported_currencies"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "ledger_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      merchant_api_keys: {
        Row: {
          active: boolean
          created_at: string
          expires_at: string | null
          id: string
          key_prefix: string
          label: string
          last_used_at: string | null
          scopes: string[]
          secret_hash: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          expires_at?: string | null
          id?: string
          key_prefix: string
          label: string
          last_used_at?: string | null
          scopes?: string[]
          secret_hash: string
          user_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          expires_at?: string | null
          id?: string
          key_prefix?: string
          label?: string
          last_used_at?: string | null
          scopes?: string[]
          secret_hash?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "merchant_api_keys_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      merchant_api_rate_windows: {
        Row: {
          key_id: string
          request_count: number
          window_start: string
        }
        ComputedFields: never
        Insert: {
          key_id: string
          request_count?: number
          window_start: string
        }
        Update: {
          key_id?: string
          request_count?: number
          window_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "merchant_api_rate_windows_key_id_fkey"
            columns: ["key_id"]
            isOneToOne: false
            referencedRelation: "merchant_api_keys"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          body_ar: string
          body_en: string
          created_at: string
          id: number
          kind: string
          link: string | null
          read_at: string | null
          title_ar: string
          title_en: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          body_ar?: string
          body_en?: string
          created_at?: string
          id?: number
          kind?: string
          link?: string | null
          read_at?: string | null
          title_ar: string
          title_en?: string
          user_id?: string | null
        }
        Update: {
          body_ar?: string
          body_en?: string
          created_at?: string
          id?: number
          kind?: string
          link?: string | null
          read_at?: string | null
          title_ar?: string
          title_en?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      order_items: {
        Row: {
          created_at: string
          currency_code: string
          exchange_rate_snapshot: number
          id: number
          order_id: number
          package_id: number | null
          product_id: number | null
          product_name: string
          qty: number
          total: number
          unit_price: number
          variant_id: number | null
          vip_discount_percent: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          currency_code: string
          exchange_rate_snapshot?: number
          id?: number
          order_id: number
          package_id?: number | null
          product_id?: number | null
          product_name: string
          qty: number
          total: number
          unit_price: number
          variant_id?: number | null
          vip_discount_percent?: number
        }
        Update: {
          created_at?: string
          currency_code?: string
          exchange_rate_snapshot?: number
          id?: number
          order_id?: number
          package_id?: number | null
          product_id?: number | null
          product_name?: string
          qty?: number
          total?: number
          unit_price?: number
          variant_id?: number | null
          vip_discount_percent?: number
        }
        Relationships: [
          {
            foreignKeyName: "order_items_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: false
            referencedRelation: "supported_currencies"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "product_packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      order_status_history: {
        Row: {
          changed_by: string | null
          created_at: string
          from_status: string | null
          id: number
          note: string | null
          order_id: number
          to_status: string
        }
        ComputedFields: never
        Insert: {
          changed_by?: string | null
          created_at?: string
          from_status?: string | null
          id?: number
          note?: string | null
          order_id: number
          to_status: string
        }
        Update: {
          changed_by?: string | null
          created_at?: string
          from_status?: string | null
          id?: number
          note?: string | null
          order_id?: number
          to_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_status_history_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_status_history_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          base_amount_usd: number | null
          completed_at: string | null
          confirmation_expires_at: string | null
          confirmed_at: string | null
          cost: number
          cost_snapshot: number
          created_at: string
          currency_amount: number | null
          currency_code: string
          delivery_type: string | null
          discount_amount: number
          dynamic_fields: NonNullable<Json>
          error: string | null
          exchange_rate_snapshot: number
          final_amount_usd: number | null
          fulfilled_at: string | null
          fulfillment: string
          id: number
          idempotency_key: string
          last_error: string | null
          note: string | null
          order_no: string
          package_id: number | null
          payment_method: string
          price: number | null
          product_id: number | null
          product_name: string
          profit: number
          provider_id: number | null
          provider_ref: string | null
          qty: number
          recipient: NonNullable<Json>
          refunded_at: string | null
          retry_count: number
          status: string
          subtotal: number
          target: string
          total: number
          unit_price: number
          updated_at: string
          user_id: string
          variant_id: number | null
          vip_discount_amount: number
          vip_discount_percent: number
          vip_level_snapshot: number
        }
        ComputedFields: never
        Insert: {
          base_amount_usd?: number | null
          completed_at?: string | null
          confirmation_expires_at?: string | null
          confirmed_at?: string | null
          cost?: number
          cost_snapshot?: number
          created_at?: string
          currency_amount?: number | null
          currency_code: string
          delivery_type?: string | null
          discount_amount?: number
          dynamic_fields?: NonNullable<Json>
          error?: string | null
          exchange_rate_snapshot?: number
          final_amount_usd?: number | null
          fulfilled_at?: string | null
          fulfillment?: string
          id?: number
          idempotency_key: string
          last_error?: string | null
          note?: string | null
          order_no: string
          package_id?: number | null
          payment_method?: string
          price?: never
          product_id?: number | null
          product_name: string
          profit?: number
          provider_id?: number | null
          provider_ref?: string | null
          qty: number
          recipient?: NonNullable<Json>
          refunded_at?: string | null
          retry_count?: number
          status?: string
          subtotal: number
          target?: string
          total: number
          unit_price: number
          updated_at?: string
          user_id: string
          variant_id?: number | null
          vip_discount_amount?: number
          vip_discount_percent?: number
          vip_level_snapshot?: number
        }
        Update: {
          base_amount_usd?: number | null
          completed_at?: string | null
          confirmation_expires_at?: string | null
          confirmed_at?: string | null
          cost?: number
          cost_snapshot?: number
          created_at?: string
          currency_amount?: number | null
          currency_code?: string
          delivery_type?: string | null
          discount_amount?: number
          dynamic_fields?: NonNullable<Json>
          error?: string | null
          exchange_rate_snapshot?: number
          final_amount_usd?: number | null
          fulfilled_at?: string | null
          fulfillment?: string
          id?: number
          idempotency_key?: string
          last_error?: string | null
          note?: string | null
          order_no?: string
          package_id?: number | null
          payment_method?: string
          price?: never
          product_id?: number | null
          product_name?: string
          profit?: number
          provider_id?: number | null
          provider_ref?: string | null
          qty?: number
          recipient?: NonNullable<Json>
          refunded_at?: string | null
          retry_count?: number
          status?: string
          subtotal?: number
          target?: string
          total?: number
          unit_price?: number
          updated_at?: string
          user_id?: string
          variant_id?: number | null
          vip_discount_amount?: number
          vip_discount_percent?: number
          vip_level_snapshot?: number
        }
        Relationships: [
          {
            foreignKeyName: "orders_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: false
            referencedRelation: "supported_currencies"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "orders_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "product_packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_provider_fk"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "providers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      pages: {
        Row: {
          active: boolean
          content_ar: string
          content_en: string
          created_at: string
          id: number
          slug: string
          sort: number
          title_ar: string
          title_en: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          content_ar?: string
          content_en?: string
          created_at?: string
          id?: number
          slug: string
          sort?: number
          title_ar: string
          title_en?: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          content_ar?: string
          content_en?: string
          created_at?: string
          id?: number
          slug?: string
          sort?: number
          title_ar?: string
          title_en?: string
          updated_at?: string
        }
        Relationships: []
      }
      payment_providers: {
        Row: {
          active: boolean
          adapter_code: string
          code: string
          config: NonNullable<Json>
          created_at: string
          id: number
          mode: string
          name: string
          secret_ref: string | null
          updated_at: string
          webhook_secret_ref: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          adapter_code?: string
          code: string
          config?: NonNullable<Json>
          created_at?: string
          id?: number
          mode?: string
          name: string
          secret_ref?: string | null
          updated_at?: string
          webhook_secret_ref?: string | null
        }
        Update: {
          active?: boolean
          adapter_code?: string
          code?: string
          config?: NonNullable<Json>
          created_at?: string
          id?: number
          mode?: string
          name?: string
          secret_ref?: string | null
          updated_at?: string
          webhook_secret_ref?: string | null
        }
        Relationships: []
      }
      payments: {
        Row: {
          amount: number
          created_at: string
          currency_code: string
          id: number
          idempotency_key: string
          order_id: number | null
          provider_id: number | null
          provider_ref: string | null
          status: string
          topup_id: number | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          currency_code: string
          id?: number
          idempotency_key: string
          order_id?: number | null
          provider_id?: number | null
          provider_ref?: string | null
          status?: string
          topup_id?: number | null
          updated_at?: string
          user_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          currency_code?: string
          id?: number
          idempotency_key?: string
          order_id?: number | null
          provider_id?: number | null
          provider_ref?: string | null
          status?: string
          topup_id?: number | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: false
            referencedRelation: "supported_currencies"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "payments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "payment_providers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_topup_id_fkey"
            columns: ["topup_id"]
            isOneToOne: false
            referencedRelation: "topups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      permissions: {
        Row: {
          code: string
          description: string
          id: number
        }
        ComputedFields: never
        Insert: {
          code: string
          description?: string
          id?: number
        }
        Update: {
          code?: string
          description?: string
          id?: number
        }
        Relationships: []
      }
      product_dynamic_fields: {
        Row: {
          active: boolean
          field_key: string
          field_type: string
          id: number
          label_ar: string
          label_en: string
          options: NonNullable<Json>
          product_id: number
          required: boolean
          sort: number
          validation: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          field_key: string
          field_type?: string
          id?: number
          label_ar: string
          label_en?: string
          options?: NonNullable<Json>
          product_id: number
          required?: boolean
          sort?: number
          validation?: NonNullable<Json>
        }
        Update: {
          active?: boolean
          field_key?: string
          field_type?: string
          id?: number
          label_ar?: string
          label_en?: string
          options?: NonNullable<Json>
          product_id?: number
          required?: boolean
          sort?: number
          validation?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "product_dynamic_fields_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_images: {
        Row: {
          alt_ar: string
          alt_en: string
          created_at: string
          id: number
          image_url: string
          is_primary: boolean
          product_id: number
          sort: number
        }
        ComputedFields: never
        Insert: {
          alt_ar?: string
          alt_en?: string
          created_at?: string
          id?: number
          image_url: string
          is_primary?: boolean
          product_id: number
          sort?: number
        }
        Update: {
          alt_ar?: string
          alt_en?: string
          created_at?: string
          id?: number
          image_url?: string
          is_primary?: boolean
          product_id?: number
          sort?: number
        }
        Relationships: [
          {
            foreignKeyName: "product_images_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_packages: {
        Row: {
          active: boolean
          created_at: string
          id: number
          metadata: NonNullable<Json>
          name: string
          name_en: string
          price: number
          product_id: number
          quantity: number
          sort: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: number
          metadata?: NonNullable<Json>
          name: string
          name_en?: string
          price: number
          product_id: number
          quantity: number
          sort?: number
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: number
          metadata?: NonNullable<Json>
          name?: string
          name_en?: string
          price?: number
          product_id?: number
          quantity?: number
          sort?: number
        }
        Relationships: [
          {
            foreignKeyName: "product_packages_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_variants: {
        Row: {
          active: boolean
          amount: number
          cost_price: number
          created_at: string
          id: number
          metadata: NonNullable<Json>
          name: string
          name_ar: string
          name_en: string
          price: number
          product_id: number
          provider_product_id: number | null
          provider_sku: string | null
          quantity: number | null
          sku: string | null
          sort: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          amount?: number
          cost_price?: number
          created_at?: string
          id?: number
          metadata?: NonNullable<Json>
          name: string
          name_ar?: string
          name_en?: string
          price: number
          product_id: number
          provider_product_id?: number | null
          provider_sku?: string | null
          quantity?: number | null
          sku?: string | null
          sort?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          amount?: number
          cost_price?: number
          created_at?: string
          id?: number
          metadata?: NonNullable<Json>
          name?: string
          name_ar?: string
          name_en?: string
          price?: number
          product_id?: number
          provider_product_id?: number | null
          provider_sku?: string | null
          quantity?: number | null
          sku?: string | null
          sort?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_variants_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "variants_provider_product_fk"
            columns: ["provider_product_id"]
            isOneToOne: false
            referencedRelation: "provider_products"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          active: boolean
          category_id: number
          color: string
          cost_price: number
          created_at: string
          delivery_days: number
          delivery_type: string
          description_ar: string
          description_en: string
          fulfillment: string
          id: number
          image_url: string | null
          is_archived: boolean
          is_featured: boolean
          max_qty: number
          min_qty: number
          name: string
          name_en: string
          optional_fields: NonNullable<Json>
          profit_margin_pct: number
          provider_field_map: NonNullable<Json>
          provider_id: number | null
          provider_product_id: number | null
          provider_sku: string | null
          purchase_model: string
          required_fields: NonNullable<Json>
          requirements_ar: string
          requirements_en: string
          slug: string | null
          sort: number
          target_label: string
          target_regex: string
          unit: string
          unit_price: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          category_id: number
          color?: string
          cost_price?: number
          created_at?: string
          delivery_days?: number
          delivery_type?: string
          description_ar?: string
          description_en?: string
          fulfillment?: string
          id?: number
          image_url?: string | null
          is_archived?: boolean
          is_featured?: boolean
          max_qty?: number
          min_qty?: number
          name: string
          name_en?: string
          optional_fields?: NonNullable<Json>
          profit_margin_pct?: number
          provider_field_map?: NonNullable<Json>
          provider_id?: number | null
          provider_product_id?: number | null
          provider_sku?: string | null
          purchase_model?: string
          required_fields?: NonNullable<Json>
          requirements_ar?: string
          requirements_en?: string
          slug?: string | null
          sort?: number
          target_label?: string
          target_regex?: string
          unit?: string
          unit_price?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          category_id?: number
          color?: string
          cost_price?: number
          created_at?: string
          delivery_days?: number
          delivery_type?: string
          description_ar?: string
          description_en?: string
          fulfillment?: string
          id?: number
          image_url?: string | null
          is_archived?: boolean
          is_featured?: boolean
          max_qty?: number
          min_qty?: number
          name?: string
          name_en?: string
          optional_fields?: NonNullable<Json>
          profit_margin_pct?: number
          provider_field_map?: NonNullable<Json>
          provider_id?: number | null
          provider_product_id?: number | null
          provider_sku?: string | null
          purchase_model?: string
          required_fields?: NonNullable<Json>
          requirements_ar?: string
          requirements_en?: string
          slug?: string | null
          sort?: number
          target_label?: string
          target_regex?: string
          unit?: string
          unit_price?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_provider_id_fk"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "providers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_provider_product_fk"
            columns: ["provider_product_id"]
            isOneToOne: false
            referencedRelation: "provider_products"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          balance: number
          banned: boolean
          created_at: string
          email: string | null
          frozen: boolean
          id: string
          is_admin: boolean
          is_wholesale: boolean
          lifetime_spend: number
          name: string
          phone: string | null
          preferred_currency: string
          preferred_language: string
          preferred_theme: string
          telegram_chat_id: string | null
          telegram_linked_at: string | null
          telegram_username: string | null
          updated_at: string
          vip_level: number
          vip_manual_note: string | null
          vip_manual_override: boolean
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          balance?: number
          banned?: boolean
          created_at?: string
          email?: string | null
          frozen?: boolean
          id: string
          is_admin?: boolean
          is_wholesale?: boolean
          lifetime_spend?: number
          name?: string
          phone?: string | null
          preferred_language?: string
          preferred_theme?: string
          updated_at?: string
          vip_level?: number
          vip_manual_note?: string | null
          vip_manual_override?: boolean
        }
        Update: {
          avatar_url?: string | null
          balance?: number
          banned?: boolean
          created_at?: string
          email?: string | null
          frozen?: boolean
          id?: string
          is_admin?: boolean
          is_wholesale?: boolean
          lifetime_spend?: number
          name?: string
          phone?: string | null
          preferred_language?: string
          preferred_theme?: string
          updated_at?: string
          vip_level?: number
          vip_manual_note?: string | null
          vip_manual_override?: boolean
        }
        Relationships: []
      }
      provider_logs: {
        Row: {
          action: string
          created_at: string
          duration_ms: number | null
          error: string | null
          error_message: string | null
          http_status: number | null
          id: number
          ok: boolean | null
          order_id: number | null
          provider_id: number | null
          queue_id: number | null
          request_summary: NonNullable<Json>
          response_summary: NonNullable<Json>
          status: string
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          duration_ms?: number | null
          error?: string | null
          error_message?: string | null
          http_status?: number | null
          id?: number
          ok?: boolean | null
          order_id?: number | null
          provider_id?: number | null
          queue_id?: number | null
          request_summary?: NonNullable<Json>
          response_summary?: NonNullable<Json>
          status?: string
        }
        Update: {
          action?: string
          created_at?: string
          duration_ms?: number | null
          error?: string | null
          error_message?: string | null
          http_status?: number | null
          id?: number
          ok?: boolean | null
          order_id?: number | null
          provider_id?: number | null
          queue_id?: number | null
          request_summary?: NonNullable<Json>
          response_summary?: NonNullable<Json>
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "provider_logs_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_logs_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "providers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_logs_queue_id_fkey"
            columns: ["queue_id"]
            isOneToOne: false
            referencedRelation: "provider_queue"
            referencedColumns: ["id"]
          },
        ]
      }
      provider_products: {
        Row: {
          active: boolean
          cost_price: number | null
          created_at: string
          currency: string
          currency_code: string
          external_name: string
          external_product_id: string
          external_sku: string
          id: number
          max_qty: number | null
          min_qty: number | null
          name: string
          name_en: string
          product_id: number | null
          provider_id: number
          provider_price: number | null
          raw_catalog: NonNullable<Json>
          raw_meta: NonNullable<Json>
          synced_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          cost_price?: number | null
          created_at?: string
          currency?: string
          currency_code?: string
          external_name: string
          external_product_id: string
          external_sku: string
          id?: number
          max_qty?: number | null
          min_qty?: number | null
          name: string
          name_en?: string
          product_id?: number | null
          provider_id: number
          provider_price?: number | null
          raw_catalog?: NonNullable<Json>
          raw_meta?: NonNullable<Json>
          synced_at?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          cost_price?: number | null
          created_at?: string
          currency?: string
          currency_code?: string
          external_name?: string
          external_product_id?: string
          external_sku?: string
          id?: number
          max_qty?: number | null
          min_qty?: number | null
          name?: string
          name_en?: string
          product_id?: number | null
          provider_id?: number
          provider_price?: number | null
          raw_catalog?: NonNullable<Json>
          raw_meta?: NonNullable<Json>
          synced_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "provider_products_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_products_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "providers"
            referencedColumns: ["id"]
          },
        ]
      }
      provider_queue: {
        Row: {
          attempts: number
          available_at: string
          completed_at: string | null
          created_at: string
          external_ref: string | null
          id: number
          last_error: string | null
          last_response_at: string | null
          lock_token: string | null
          locked_at: string | null
          max_attempts: number
          next_attempt_at: string
          order_id: number
          provider_id: number
          request_idempotency_key: string
          request_payload: NonNullable<Json>
          request_started_at: string | null
          response_payload: NonNullable<Json>
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          available_at?: string
          completed_at?: string | null
          created_at?: string
          external_ref?: string | null
          id?: number
          last_error?: string | null
          last_response_at?: string | null
          lock_token?: string | null
          locked_at?: string | null
          max_attempts?: number
          next_attempt_at?: string
          order_id: number
          provider_id: number
          request_idempotency_key: string
          request_payload?: NonNullable<Json>
          request_started_at?: string | null
          response_payload?: NonNullable<Json>
          status?: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          available_at?: string
          completed_at?: string | null
          created_at?: string
          external_ref?: string | null
          id?: number
          last_error?: string | null
          last_response_at?: string | null
          lock_token?: string | null
          locked_at?: string | null
          max_attempts?: number
          next_attempt_at?: string
          order_id?: number
          provider_id?: number
          request_idempotency_key?: string
          request_payload?: NonNullable<Json>
          request_started_at?: string | null
          response_payload?: NonNullable<Json>
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "provider_queue_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_queue_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "providers"
            referencedColumns: ["id"]
          },
        ]
      }
      provider_webhook_events: {
        Row: {
          event_id: string
          event_type: string
          id: number
          order_id: number | null
          payload_hash: string
          processed_at: string | null
          provider_id: number
          received_at: string
        }
        ComputedFields: never
        Insert: {
          event_id: string
          event_type: string
          id?: number
          order_id?: number | null
          payload_hash: string
          processed_at?: string | null
          provider_id: number
          received_at?: string
        }
        Update: {
          event_id?: string
          event_type?: string
          id?: number
          order_id?: number | null
          payload_hash?: string
          processed_at?: string | null
          provider_id?: number
          received_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "provider_webhook_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_webhook_events_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "providers"
            referencedColumns: ["id"]
          },
        ]
      }
      providers: {
        Row: {
          active: boolean
          adapter_code: string
          auth_type: string
          base_url: string
          code: string
          connection_status: string
          consecutive_failures: number
          created_at: string
          headers_config: NonNullable<Json>
          id: number
          last_checked_at: string | null
          last_error: string | null
          mode: string
          name: string
          notes: string
          request_config: NonNullable<Json>
          response_config: NonNullable<Json>
          secret_ref: string | null
          service_type: string
          supports_idempotency: boolean
          updated_at: string
          webhook_secret_ref: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          adapter_code?: string
          auth_type?: string
          base_url: string
          code: string
          connection_status?: string
          consecutive_failures?: number
          created_at?: string
          headers_config?: NonNullable<Json>
          id?: number
          last_checked_at?: string | null
          last_error?: string | null
          mode?: string
          name: string
          notes?: string
          request_config?: NonNullable<Json>
          response_config?: NonNullable<Json>
          secret_ref?: string | null
          service_type?: string
          supports_idempotency?: boolean
          updated_at?: string
          webhook_secret_ref?: string | null
        }
        Update: {
          active?: boolean
          adapter_code?: string
          auth_type?: string
          base_url?: string
          code?: string
          connection_status?: string
          consecutive_failures?: number
          created_at?: string
          headers_config?: NonNullable<Json>
          id?: number
          last_checked_at?: string | null
          last_error?: string | null
          mode?: string
          name?: string
          notes?: string
          request_config?: NonNullable<Json>
          response_config?: NonNullable<Json>
          secret_ref?: string | null
          service_type?: string
          supports_idempotency?: boolean
          updated_at?: string
          webhook_secret_ref?: string | null
        }
        Relationships: []
      }
      role_permissions: {
        Row: {
          created_at: string
          permission_id: number
          role_id: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          permission_id: number
          role_id: number
        }
        Update: {
          created_at?: string
          permission_id?: number
          role_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "role_permissions_permission_id_fkey"
            columns: ["permission_id"]
            isOneToOne: false
            referencedRelation: "permissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "role_permissions_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
        ]
      }
      roles: {
        Row: {
          code: string
          created_at: string
          description: string
          id: number
          is_system: boolean
          name_ar: string
          name_en: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          description?: string
          id?: number
          is_system?: boolean
          name_ar: string
          name_en?: string
        }
        Update: {
          code?: string
          created_at?: string
          description?: string
          id?: number
          is_system?: boolean
          name_ar?: string
          name_en?: string
        }
        Relationships: []
      }
      settings: {
        Row: {
          is_public: boolean
          key: string
          updated_at: string
          updated_by: string | null
          value: string
        }
        ComputedFields: never
        Insert: {
          is_public?: boolean
          key: string
          updated_at?: string
          updated_by?: string | null
          value?: string
        }
        Update: {
          is_public?: boolean
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: string
        }
        Relationships: [
          {
            foreignKeyName: "settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_reservations: {
        Row: {
          code_id: number
          created_at: string
          expires_at: string
          id: number
          order_id: number
          status: string
        }
        ComputedFields: never
        Insert: {
          code_id: number
          created_at?: string
          expires_at: string
          id?: number
          order_id: number
          status?: string
        }
        Update: {
          code_id?: number
          created_at?: string
          expires_at?: string
          id?: number
          order_id?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_reservations_code_id_fkey"
            columns: ["code_id"]
            isOneToOne: true
            referencedRelation: "digital_codes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_reservations_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      support_messages: {
        Row: {
          body: string
          created_at: string
          id: number
          is_internal: boolean
          is_staff: boolean
          sender_id: string | null
          ticket_id: number
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          id?: number
          is_internal?: boolean
          is_staff?: boolean
          sender_id?: string | null
          ticket_id: number
        }
        Update: {
          body?: string
          created_at?: string
          id?: number
          is_internal?: boolean
          is_staff?: boolean
          sender_id?: string | null
          ticket_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "support_messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_messages_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "support_tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      support_tickets: {
        Row: {
          assigned_to: string | null
          category: string
          closed_at: string | null
          created_at: string
          id: number
          last_message_at: string | null
          order_id: number | null
          priority: string
          status: string
          subject: string
          ticket_no: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          category?: string
          closed_at?: string | null
          created_at?: string
          id?: number
          last_message_at?: string | null
          order_id?: number | null
          priority?: string
          status?: string
          subject: string
          ticket_no: string
          updated_at?: string
          user_id: string
        }
        Update: {
          assigned_to?: string | null
          category?: string
          closed_at?: string | null
          created_at?: string
          id?: number
          last_message_at?: string | null
          order_id?: number | null
          priority?: string
          status?: string
          subject?: string
          ticket_no?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_tickets_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_tickets_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_tickets_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      supported_currencies: {
        Row: {
          code: string
          created_at: string
          decimals: number
          enabled: boolean
          is_default: boolean
          name_ar: string
          name_en: string
          symbol: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          decimals?: number
          enabled?: boolean
          is_default?: boolean
          name_ar: string
          name_en?: string
          symbol: string
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          decimals?: number
          enabled?: boolean
          is_default?: boolean
          name_ar?: string
          name_en?: string
          symbol?: string
          updated_at?: string
        }
        Relationships: []
      }
      system_logs: {
        Row: {
          context: NonNullable<Json>
          created_at: string
          id: number
          level: string
          message: string
          source: string
        }
        ComputedFields: never
        Insert: {
          context?: NonNullable<Json>
          created_at?: string
          id?: number
          level?: string
          message: string
          source: string
        }
        Update: {
          context?: NonNullable<Json>
          created_at?: string
          id?: number
          level?: string
          message?: string
          source?: string
        }
        Relationships: []
      }
      topup_methods: {
        Row: {
          account_info: string
          active: boolean
          c1: string
          c2: string
          created_at: string
          currency: string
          currency_code: string
          emoji: string
          fee_fixed: number
          fee_percent: number
          head: string
          head_en: string
          id: number
          image_url: string | null
          instructions_ar: string
          instructions_en: string
          integration_code: string | null
          max_amount: number | null
          min_amount: number
          name: string
          name_en: string
          payment_config: NonNullable<Json>
          payment_mode: string
          provider_id: number | null
          sort: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_info?: string
          active?: boolean
          c1?: string
          c2?: string
          created_at?: string
          currency?: string
          currency_code?: string
          emoji?: string
          fee_fixed?: number
          fee_percent?: number
          head?: string
          head_en?: string
          id?: number
          image_url?: string | null
          instructions_ar?: string
          instructions_en?: string
          integration_code?: string | null
          max_amount?: number | null
          min_amount?: number
          name: string
          name_en?: string
          payment_config?: NonNullable<Json>
          payment_mode?: string
          provider_id?: number | null
          sort?: number
          updated_at?: string
        }
        Update: {
          account_info?: string
          active?: boolean
          c1?: string
          c2?: string
          created_at?: string
          currency?: string
          currency_code?: string
          emoji?: string
          fee_fixed?: number
          fee_percent?: number
          head?: string
          head_en?: string
          id?: number
          image_url?: string | null
          instructions_ar?: string
          instructions_en?: string
          integration_code?: string | null
          max_amount?: number | null
          min_amount?: number
          name?: string
          name_en?: string
          payment_config?: NonNullable<Json>
          payment_mode?: string
          provider_id?: number | null
          sort?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "topup_methods_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: false
            referencedRelation: "supported_currencies"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "topup_methods_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "payment_providers"
            referencedColumns: ["id"]
          },
        ]
      }
      topups: {
        Row: {
          amount: number
          created_at: string
          credit: number
          currency_code: string
          exchange_rate_snapshot: number
          id: number
          idempotency_key: string | null
          image_path: string | null
          method_id: number | null
          method_name: string
          note: string | null
          payment_url: string | null
          proof_url: string | null
          provider_id: number | null
          provider_ref: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          transaction_ref: string | null
          txn: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          credit?: number
          currency_code?: string
          exchange_rate_snapshot?: number
          id?: number
          idempotency_key?: string | null
          image_path?: string | null
          method_id?: number | null
          method_name?: string
          note?: string | null
          payment_url?: string | null
          proof_url?: string | null
          provider_id?: number | null
          provider_ref?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          transaction_ref?: string | null
          txn?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          credit?: number
          currency_code?: string
          exchange_rate_snapshot?: number
          id?: number
          idempotency_key?: string | null
          image_path?: string | null
          method_id?: number | null
          method_name?: string
          note?: string | null
          payment_url?: string | null
          proof_url?: string | null
          provider_id?: number | null
          provider_ref?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          transaction_ref?: string | null
          txn?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "topups_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: false
            referencedRelation: "supported_currencies"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "topups_method_id_fkey"
            columns: ["method_id"]
            isOneToOne: false
            referencedRelation: "topup_methods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topups_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "payment_providers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topups_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topups_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          granted_by: string | null
          role_id: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          granted_by?: string | null
          role_id: number
          user_id: string
        }
        Update: {
          created_at?: string
          granted_by?: string | null
          role_id?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_roles_granted_by_fkey"
            columns: ["granted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_roles_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_roles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      vip_levels: {
        Row: {
          discount_percent: number
          enabled: boolean
          level: number
          lifetime_spend_usd: number
          name_ar: string
          name_en: string
          updated_at: string
          wholesale_only: boolean
        }
        ComputedFields: never
        Insert: {
          discount_percent?: number
          enabled?: boolean
          level: number
          lifetime_spend_usd?: number
          name_ar: string
          name_en: string
          updated_at?: string
          wholesale_only?: boolean
        }
        Update: {
          discount_percent?: number
          enabled?: boolean
          level?: number
          lifetime_spend_usd?: number
          name_ar?: string
          name_en?: string
          updated_at?: string
          wholesale_only?: boolean
        }
        Relationships: []
      }
      vip_product_exclusions: {
        Row: {
          created_at: string
          level: number
          product_id: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          level: number
          product_id: number
        }
        Update: {
          created_at?: string
          level?: number
          product_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "vip_product_exclusions_level_fkey"
            columns: ["level"]
            isOneToOne: false
            referencedRelation: "vip_levels"
            referencedColumns: ["level"]
          },
          {
            foreignKeyName: "vip_product_exclusions_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      withdrawals: {
        Row: {
          account_info: string
          amount: number
          created_at: string
          currency_code: string
          id: number
          idempotency_key: string | null
          method: string
          note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          account_info: string
          amount: number
          created_at?: string
          currency_code?: string
          id?: number
          idempotency_key?: string | null
          method: string
          note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          account_info?: string
          amount?: number
          created_at?: string
          currency_code?: string
          id?: number
          idempotency_key?: string | null
          method?: string
          note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "withdrawals_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: false
            referencedRelation: "supported_currencies"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "withdrawals_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "withdrawals_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_adjust_balance: {
        Args: {
          p_amount: number
          p_idempotency_key: string
          p_note: string
          p_user: string
        }
        Returns: Json
      }
      admin_assign_role: {
        Args: { p_grant: boolean; p_role: string; p_user: string }
        Returns: undefined
      }
      admin_clear_customer_vip_override: {
        Args: { p_user: string }
        Returns: number
      }
      admin_complete_manual_order: {
        Args: { p_note: string; p_order: number }
        Returns: undefined
      }
      admin_log_provider_action: {
        Args: { p_action: string; p_details: Json }
        Returns: undefined
      }
      admin_requeue_provider_job: {
        Args: { p_note?: string; p_queue_id: number }
        Returns: undefined
      }
      admin_review_topup: {
        Args: { p_id: number; p_note?: string; p_ok: boolean }
        Returns: Json
      }
      admin_review_topup_v2: {
        Args: { p_approve: boolean; p_id: number; p_note?: string }
        Returns: Json
      }
      admin_review_withdrawal: {
        Args: { p_id: number; p_note?: string; p_status: string }
        Returns: Json
      }
      admin_save_vip_level: {
        Args: {
          p_discount: number
          p_enabled: boolean
          p_level: number
          p_spend: number
        }
        Returns: undefined
      }
      admin_set_currency: {
        Args: { p_code: string; p_default: boolean; p_enabled: boolean }
        Returns: undefined
      }
      admin_set_customer_vip: {
        Args: {
          p_level: number
          p_note?: string
          p_user: string
          p_wholesale?: boolean
        }
        Returns: undefined
      }
      admin_set_exchange_rate: {
        Args: { p_note?: string; p_rate: number }
        Returns: undefined
      }
      admin_set_order: {
        Args: { p_id: number; p_note?: string; p_status: string }
        Returns: undefined
      }
      admin_set_user: {
        Args: { p_admin: boolean; p_banned: boolean; p_user: string }
        Returns: undefined
      }
      admin_set_user_state: {
        Args: {
          p_banned: boolean
          p_frozen: boolean
          p_note?: string
          p_user: string
        }
        Returns: undefined
      }
      admin_stats: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_stock_code_inventory: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_update_ticket: {
        Args: {
          p_assignee: string
          p_priority: string
          p_status: string
          p_ticket: number
        }
        Returns: undefined
      }
      bootstrap_first_admin: { Args: { p_user_id: string }; Returns: undefined }
      cancel_checkout: { Args: { p_order_id: number }; Returns: Json }
      claim_provider_job: {
        Args: Record<PropertyKey, never>
        Returns: {
          attempts: number
          available_at: string
          completed_at: string | null
          created_at: string
          external_ref: string | null
          id: number
          last_error: string | null
          last_response_at: string | null
          lock_token: string | null
          locked_at: string | null
          max_attempts: number
          next_attempt_at: string
          order_id: number
          provider_id: number
          request_idempotency_key: string
          request_payload: NonNullable<Json>
          request_started_at: string | null
          response_payload: NonNullable<Json>
          status: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "provider_queue"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      complete_automatic_topup: {
        Args: {
          p_amount: number
          p_currency: string
          p_event_id: string
          p_provider_id: number
          p_provider_ref: string
        }
        Returns: number
      }
      complete_provider_job: {
        Args: {
          p_external_ref: string
          p_lock_token: string
          p_queue_id: number
          p_response?: Json
        }
        Returns: undefined
      }
      confirm_checkout: { Args: { p_order_id: number }; Returns: Json }
      create_checkout_intent: {
        Args: {
          p_currency?: string
          p_dynamic_fields?: Json
          p_idempotency_key: string
          p_package_id: number
          p_product_id: number
          p_qty: number
          p_target: string
          p_variant_id: number
        }
        Returns: Json
      }
      create_support_ticket: {
        Args: {
          p_body: string
          p_category: string
          p_order?: number
          p_subject: string
        }
        Returns: number
      }
      fail_provider_job: {
        Args: {
          p_error: string
          p_lock_token: string
          p_queue_id: number
          p_retry_delay_seconds?: number
          p_retryable: boolean
        }
        Returns: undefined
      }
      has_permission: { Args: { p_code: string }; Returns: boolean }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      mark_notification_read: { Args: { p_id: number }; Returns: undefined }
      place_order_v3: {
        Args: {
          p_currency?: string
          p_idem: string
          p_product: number
          p_qty: number
          p_target: string
          p_variant: number
        }
        Returns: Json
      }
      place_order_v4: {
        Args: {
          p_currency?: string
          p_idem: string
          p_product: number
          p_qty: number
          p_recipient?: Json
          p_target: string
          p_variant: number
        }
        Returns: number
      }
      quote_product_price: {
        Args: { p_currency?: string; p_product: number }
        Returns: Json
      }
      refund_order: {
        Args: { p_note?: string; p_order_id: number }
        Returns: Json
      }
      reply_support_ticket: {
        Args: { p_body: string; p_internal?: boolean; p_ticket: number }
        Returns: number
      }
      request_withdrawal: {
        Args: { p_account: string; p_amount: number; p_method: string }
        Returns: number
      }
      submit_automatic_topup: {
        Args: {
          p_amount: number
          p_idem: string
          p_method: number
          p_payment_url: string
          p_provider_ref: string
          p_user_id: string
        }
        Returns: number
      }
      submit_topup: {
        Args: {
          p_amount: number
          p_image?: string
          p_method: number
          p_txn: string
        }
        Returns: number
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
