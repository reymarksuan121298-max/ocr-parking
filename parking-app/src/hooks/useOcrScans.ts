import { useCallback, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/context/AuthContext";
import { uploadPlateImage } from "@/lib/storage";
import type { OcrScan, OcrScanAction } from "@/types/database";

export interface SaveOcrScanInput {
  plateNumber: string;
  plateFormat?: string | null;
  plateType?: string | null;
  vehicleType?: string | null;
  confidence: string;
  confidenceScore?: number;
  rawText?: string | null;
  vehicleId?: string | null;
  matched?: boolean;
  action?: OcrScanAction;
  /** Local (cropped) photo URI. Uploaded before the row is inserted. */
  photoUri?: string | null;
}

export interface SavedOcrScan {
  scanId: string;
  imagePath: string | null;
}

/**
 * Persists every OCR scan to `public.ocr_scans`, including unregistered plates.
 * This is what makes the scanner work without any manual data entry: the plate,
 * detected plate type, vehicle-type hint, confidence and photo are saved
 * automatically the moment OCR succeeds.
 */
export function useOcrScans() {
  const { profile } = useAuth();
  const [saving, setSaving] = useState(false);

  const saveOcrScan = useCallback(
    async (input: SaveOcrScanInput): Promise<SavedOcrScan | null> => {
      if (!profile) return null;

      setSaving(true);
      try {
        const imagePath = input.photoUri
          ? await uploadPlateImage(input.photoUri, input.plateNumber, "scans")
          : null;

        const payload = {
          user_id: profile.id,
          vehicle_id: input.vehicleId ?? null,
          plate_number: input.plateNumber.trim().toUpperCase(),
          plate_format: input.plateFormat ?? null,
          plate_type: input.plateType ?? null,
          vehicle_type: input.vehicleType ?? null,
          confidence: input.confidence,
          confidence_score: input.confidenceScore ?? 0,
          raw_text: input.rawText ?? null,
          image_path: imagePath,
          matched: input.matched ?? false,
          action: input.action ?? "pending",
        };

        const { data, error } = await (supabase.from("ocr_scans") as any)
          .insert(payload)
          .select("scan_id")
          .single();

        if (error) {
          console.warn("[ocr scan] failed to save:", error.message);
          return null;
        }

        return { scanId: data.scan_id, imagePath };
      } catch (err) {
        console.warn("[ocr scan] failed to save:", err);
        return null;
      } finally {
        setSaving(false);
      }
    },
    [profile]
  );

  const updateOcrScan = useCallback(
    async (
      scanId: string,
      updates: Partial<
        Pick<
          OcrScan,
          | "action"
          | "vehicle_id"
          | "parking_record_id"
          | "image_path"
          | "matched"
          | "vehicle_type"
          | "plate_number"
          | "plate_format"
          | "plate_type"
          | "confidence"
          | "confidence_score"
        >
      >
    ): Promise<boolean> => {
      try {
        const { error } = await (supabase.from("ocr_scans") as any)
          .update(updates)
          .eq("scan_id", scanId);
        if (error) {
          console.warn("[ocr scan] failed to update:", error.message);
          return false;
        }
        return true;
      } catch (err) {
        console.warn("[ocr scan] failed to update:", err);
        return false;
      }
    },
    []
  );

  return { saveOcrScan, updateOcrScan, saving };
}
