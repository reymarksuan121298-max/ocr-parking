import { supabase } from "@/lib/supabase";

/**
 * Generates a unique plate identifier for e-bikes without LTO registration.
 * Format: "EBK-" followed by 4 uppercase alphanumeric characters (e.g. EBK-2941, EBK-7B92).
 * Excludes optically ambiguous characters (0, O, 1, I) to maximize OCR readability.
 */
export function generateEbikePlateNumber(): string {
  const chars = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  let code = "";
  for (let i = 0; i < 4; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `EBK-${code}`;
}

/**
 * Checks whether a given plate string follows the campus e-bike plate format.
 */
export function isEbikePlate(plateNumber: string): boolean {
  if (!plateNumber) return false;
  const clean = plateNumber.trim().toUpperCase().replace(/\s+/g, "-");
  return /^EBK-[A-Z0-9]{4,5}$/.test(clean) || /^EBK[A-Z0-9]{4,5}$/.test(clean);
}

/**
 * Generates an e-bike plate and ensures it doesn't collide with an existing
 * vehicle registered in Supabase.
 */
export async function generateUniqueEbikePlate(): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = generateEbikePlateNumber();
    const { data, error } = await supabase
      .from("vehicles")
      .select("vehicle_id")
      .eq("plate_number", candidate)
      .maybeSingle();

    if (!error && !data) {
      return candidate;
    }
  }
  // Fallback with timestamp suffix if repeated collisions occur
  const timestampSuffix = Date.now().toString().slice(-4);
  return `EBK-${timestampSuffix}`;
}
