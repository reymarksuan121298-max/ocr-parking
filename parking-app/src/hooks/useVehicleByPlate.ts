import { useCallback, useState } from "react";
import { supabase } from "@/lib/supabase";
import type { Vehicle } from "@/types/database";

/**
 * Builds the common ways a plate may have been stored in `vehicles`:
 * compact ("ABC1234"), spaced ("ABC 1234") and dashed ("ABC-1234").
 * This keeps OCR lookups working even when rows were entered by hand.
 */
function plateVariants(plateNumber: string): string[] {
  const raw = plateNumber.trim().toUpperCase();
  const compact = raw.replace(/[^A-Z0-9]/g, "");
  const variants = new Set<string>();

  if (raw) variants.add(raw);
  if (compact) {
    variants.add(compact);
    for (let i = 1; i < compact.length; i += 1) {
      variants.add(`${compact.slice(0, i)} ${compact.slice(i)}`);
      variants.add(`${compact.slice(0, i)}-${compact.slice(i)}`);
    }
  }

  return Array.from(variants);
}

export function useVehicleByPlate() {
  const [loading, setLoading] = useState(false);

  const findVehicleByPlate = useCallback(async (plateNumber: string): Promise<Vehicle | null> => {
    setLoading(true);
    try {
      const variants = plateVariants(plateNumber);
      if (variants.length === 0) return null;

      const { data, error } = await supabase
        .from("vehicles")
        .select("*, owner:vehicle_owners(*)")
        .in("plate_number", variants)
        .limit(1);

      if (error) {
        console.warn("[vehicle lookup] error:", error.message);
        return null;
      }
      return ((data?.[0] as unknown) as Vehicle) ?? null;
    } finally {
      setLoading(false);
    }
  }, []);

  return { findVehicleByPlate, loading };
}
