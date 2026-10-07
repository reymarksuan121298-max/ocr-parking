import "react-native-url-polyfill/auto";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";
import Config from "react-native-config";
import type { Database } from "@/types/database";

const supabaseUrl = Config.SUPABASE_URL ?? "";
const supabaseAnonKey = Config.SUPABASE_ANON_KEY ?? "";

if (!supabaseUrl || !supabaseAnonKey) {
  const missing = [
    !supabaseUrl ? "SUPABASE_URL" : null,
    !supabaseAnonKey ? "SUPABASE_ANON_KEY" : null,
  ]
    .filter(Boolean)
    .join(" and ");

  // Without this the only symptom is supabase-js's bare "supabaseUrl is
  // required", which says nothing about how to fix it.
  throw new Error(
    `[supabase] ${missing} is missing from the native build. ` +
      "Copy .env.example to .env at the project root and fill in your Supabase " +
      "project values, then rebuild the native app — react-native-config reads " +
      ".env at build time, so a Metro reload is not enough.",
  );
}

export const supabase = createClient<Database>(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
