import { useCallback, useState } from "react";
import { supabase } from "@/lib/supabase";
import type { Vehicle } from "@/types/database";
import {
  LETTER_OPTICAL_CONFUSIONS,
  DIGIT_OPTICAL_CONFUSIONS,
  DIGIT_FROM_LETTER,
  LETTER_FROM_DIGIT,
} from "@/lib/ocr";

/**
 * Builds standard spacing and punctuation variants for a plate.
 */
function addFormattingVariants(target: Set<string>, compact: string) {
  if (!compact) return;
  target.add(compact);

  // E-Bike: EBK + 4-5 alphanumeric chars (e.g. EBK 1234, EBK-1234, EBK 8A2F)
  const ebkMatch = compact.match(/^(EBK)([A-Z0-9]{4,5})$/);
  if (ebkMatch) {
    target.add(`${ebkMatch[1]} ${ebkMatch[2]}`);
    target.add(`${ebkMatch[1]}-${ebkMatch[2]}`);
    return;
  }

  // Standard 4-wheel: 3 letters + 3-4 digits (e.g. ABC 1234, ABC 123)
  const carMatch = compact.match(/^([A-Z]{3})(\d{3,4})$/);
  if (carMatch) {
    target.add(`${carMatch[1]} ${carMatch[2]}`);
    target.add(`${carMatch[1]}-${carMatch[2]}`);
    return;
  }

  // Motorcycle / conduction: 2 letters + 3-5 digits (e.g. AB 12345, AB 1234)
  const mcMatch = compact.match(/^([A-Z]{2})(\d{3,5})$/);
  if (mcMatch) {
    target.add(`${mcMatch[1]} ${mcMatch[2]}`);
    target.add(`${mcMatch[1]}-${mcMatch[2]}`);
    return;
  }

  // Reversed motorcycle: 3-4 digits + 2-3 letters (e.g. 123 ABC, 1234 AB)
  const revMatch = compact.match(/^(\d{3,4})([A-Z]{2,3})$/);
  if (revMatch) {
    target.add(`${revMatch[1]} ${revMatch[2]}`);
    target.add(`${revMatch[1]}-${revMatch[2]}`);
    return;
  }

  // Motorcycle region: 1 letter + 3 digits + 2 letters (e.g. A 123 BC)
  const regMatch = compact.match(/^([A-Z])(\d{3})([A-Z]{2})$/);
  if (regMatch) {
    target.add(`${regMatch[1]} ${regMatch[2]} ${regMatch[3]}`);
    target.add(`${regMatch[1]}-${regMatch[2]}-${regMatch[3]}`);
    return;
  }

  // 1 letter + digits (e.g. A 1234)
  const shortMatch = compact.match(/^([A-Z])(\d{4,5})$/);
  if (shortMatch) {
    target.add(`${shortMatch[1]} ${shortMatch[2]}`);
    target.add(`${shortMatch[1]}-${shortMatch[2]}`);
    return;
  }

  // Fallback: single space at letter/digit boundary if any
  for (let i = 1; i < compact.length; i += 1) {
    const isCurLetter = compact[i] >= "A" && compact[i] <= "Z";
    const isPrevLetter = compact[i - 1] >= "A" && compact[i - 1] <= "Z";
    if (isCurLetter !== isPrevLetter) {
      target.add(`${compact.slice(0, i)} ${compact.slice(i)}`);
      target.add(`${compact.slice(0, i)}-${compact.slice(i)}`);
    }
  }
}

/**
 * Generates all candidate plate numbers to query in Supabase.
 * Includes formatting variations (spaces/hyphens) as well as high-probability
 * optical and cross-type OCR character confusions (e.g. W <-> H, 5 <-> S, B <-> 8, 0 <-> O).
 */
export function plateVariants(plateNumber: string): string[] {
  const raw = plateNumber.trim().toUpperCase();
  const compact = raw.replace(/[^A-Z0-9]/g, "");
  const exactVariants = new Set<string>();

  if (raw) exactVariants.add(raw);
  addFormattingVariants(exactVariants, compact);

  const confusionCompactVariants = new Set<string>();

  // Single-character substitutions across all positions
  for (let i = 0; i < compact.length; i += 1) {
    const char = compact[i];

    // Same-type letter confusion (e.g. H <-> W, B <-> R, etc.)
    const letterAlts = LETTER_OPTICAL_CONFUSIONS[char];
    if (letterAlts) {
      for (const alt of letterAlts) {
        confusionCompactVariants.add(compact.slice(0, i) + alt + compact.slice(i + 1));
      }
    }

    // Same-type digit confusion (e.g. 5 <-> 6, 8 <-> 0, etc.)
    const digitAlts = DIGIT_OPTICAL_CONFUSIONS[char];
    if (digitAlts) {
      for (const alt of digitAlts) {
        confusionCompactVariants.add(compact.slice(0, i) + alt + compact.slice(i + 1));
      }
    }

    // Cross-type: Letter that might be a Digit (e.g. S -> 5, O -> 0, B -> 8)
    const asDigit = DIGIT_FROM_LETTER[char];
    if (asDigit && asDigit !== char) {
      confusionCompactVariants.add(compact.slice(0, i) + asDigit + compact.slice(i + 1));
    }

    // Cross-type: Digit that might be a Letter (e.g. 5 -> S, 0 -> O, 8 -> B)
    const asLetter = LETTER_FROM_DIGIT[char];
    if (asLetter && asLetter !== char) {
      confusionCompactVariants.add(compact.slice(0, i) + asLetter + compact.slice(i + 1));
    }
  }

  // Double-character substitutions for combined W/H + 5/S (e.g. HAES432 -> WAE5432)
  if (compact.length >= 6) {
    const doubleVariants: string[] = [];
    confusionCompactVariants.forEach((firstPass) => {
      for (let j = 0; j < firstPass.length; j += 1) {
        const char = firstPass[j];
        const letterAlts = LETTER_OPTICAL_CONFUSIONS[char];
        if (letterAlts) {
          for (const alt of letterAlts) {
            doubleVariants.push(firstPass.slice(0, j) + alt + firstPass.slice(j + 1));
          }
        }
        const asDigit = DIGIT_FROM_LETTER[char];
        if (asDigit && asDigit !== char) {
          doubleVariants.push(firstPass.slice(0, j) + asDigit + firstPass.slice(j + 1));
        }
      }
    });
    doubleVariants.slice(0, 40).forEach((v) => confusionCompactVariants.add(v));
  }

  const allVariants = new Set<string>(exactVariants);
  confusionCompactVariants.forEach((variant) => {
    addFormattingVariants(allVariants, variant);
  });

  return Array.from(allVariants).slice(0, 80);
}

export function useVehicleByPlate() {
  const [loading, setLoading] = useState(false);

  const findVehicleByPlate = useCallback(async (plateNumber: string): Promise<Vehicle | null> => {
    setLoading(true);
    try {
      const raw = plateNumber.trim().toUpperCase();
      const compact = raw.replace(/[^A-Z0-9]/g, "");
      const variants = plateVariants(plateNumber);
      if (variants.length === 0) return null;

      const { data, error } = await supabase
        .from("vehicles")
        .select("*, owner:vehicle_owners(*)")
        .in("plate_number", variants)
        .limit(5);

      if (error) {
        console.warn("[vehicle lookup] error:", error.message);
        return null;
      }

      if (!data || data.length === 0) return null;

      // Prioritize exact match if present, otherwise return best confusion match
      const exactMatch = data.find((row: any) => {
        const rowCompact = (row.plate_number ?? "").replace(/[^A-Z0-9]/g, "").toUpperCase();
        return rowCompact === compact;
      });

      return ((exactMatch ?? data[0]) as unknown as Vehicle) ?? null;
    } finally {
      setLoading(false);
    }
  }, []);

  return { findVehicleByPlate, loading };
}
