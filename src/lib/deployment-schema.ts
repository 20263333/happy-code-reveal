import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

// Self-hosted migrations may contain integration fields absent from Cloud's generated schema.
type TelegramSettings = {
  company_id: string;
  bot_token: string | null;
  chat_id: string | null;
  enabled: boolean | null;
  mortgage_bot_token: string | null;
  mortgage_chat_id: string | null;
  mortgage_enabled: boolean | null;
  created_at: string | null;
  updated_at: string | null;
};
type WhatsappAccount = Database["public"]["Tables"]["whatsapp_accounts"];
type DeploymentDatabase = Omit<Database, "public"> & {
  public: Omit<Database["public"], "Tables"> & {
    Tables: Omit<Database["public"]["Tables"], "whatsapp_accounts"> & {
      whatsapp_accounts: Omit<WhatsappAccount, "Row" | "Insert" | "Update"> & {
        Row: WhatsappAccount["Row"] & { api_token: string | null };
        Insert: WhatsappAccount["Insert"] & { api_token?: string | null };
        Update: WhatsappAccount["Update"] & { api_token?: string | null };
      };
      company_telegram_settings: {
        Row: TelegramSettings;
        Insert: Partial<TelegramSettings> & { company_id: string };
        Update: Partial<TelegramSettings>;
        Relationships: [];
      };
    };
  };
};

/** Preserve the same session, transport and RLS; extend compile-time schema only. */
export function withDeploymentSchema(client: SupabaseClient<Database>): SupabaseClient<DeploymentDatabase> {
  return client as unknown as SupabaseClient<DeploymentDatabase>;
}