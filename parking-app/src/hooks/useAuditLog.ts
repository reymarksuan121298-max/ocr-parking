import { useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/context/AuthContext";

/**
 * Every meaningful write in the app should call logAction() so the
 * `logs` table stays a complete audit trail without each screen having
 * to remember to do it inline.
 */
export function useAuditLog() {
  const { profile } = useAuth();

  // Memoised so effects that depend on logAction (e.g. AlertsScreen) don't
  // re-fire on every render.
  const logAction = useCallback(
    async (action: string, description?: string) => {
      if (!profile) {
        return;
      }
      const { error } = await (supabase.from("logs") as any).insert({
        user_id: profile.id,
        action,
        description: description ?? null,
      });
      if (error) {
        console.warn("[audit log] failed:", error.message);
      }
    },
    [profile],
  );

  return { logAction };
}
