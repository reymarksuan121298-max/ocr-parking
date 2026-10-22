import { supabase } from "@/lib/supabase";

export const PLATE_IMAGE_BUCKET = "plate-images";

/**
 * Uploads a plate photo to Supabase Storage and returns the stored object path.
 * Returns null on failure so callers can continue logging the parking event.
 */
export async function uploadPlateImage(
  localUri: string,
  plateNumber: string,
  folder = "plates"
): Promise<string | null> {
  try {
    const safePlate =
      plateNumber.trim().toUpperCase().replace(/[^A-Z0-9]/g, "") || "UNKNOWN";
    const fileName = `${folder}/${safePlate}-${Date.now()}.jpg`;

    const response = await fetch(localUri);
    const blob = await response.blob();
    const { data, error } = await supabase.storage
      .from(PLATE_IMAGE_BUCKET)
      .upload(fileName, blob, { contentType: "image/jpeg" });

    if (error) {
      console.warn("[storage upload] failed:", error.message);
      return null;
    }
    return data?.path ?? null;
  } catch (err) {
    console.warn("[storage upload] failed:", err);
    return null;
  }
}
