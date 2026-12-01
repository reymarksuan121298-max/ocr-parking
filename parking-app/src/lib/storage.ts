import RNFS from "react-native-fs";
import { supabase } from "@/lib/supabase";

export const PLATE_IMAGE_BUCKET = "plate-images";

const BASE64_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const BASE64_LOOKUP = new Uint8Array(256);
for (let i = 0; i < BASE64_CHARS.length; i++) {
  BASE64_LOOKUP[BASE64_CHARS.charCodeAt(i)] = i;
}

/**
 * Fast, pure TypeScript base64-to-ArrayBuffer decoder for React Native.
 * Avoids browser-only window.atob / fetch blob polyfill crashes.
 */
function decodeBase64ToArrayBuffer(base64: string): ArrayBuffer {
  let bufferLength = base64.length * 0.75;
  const len = base64.length;
  let i = 0;
  let p = 0;
  let encoded1: number;
  let encoded2: number;
  let encoded3: number;
  let encoded4: number;

  if (base64[base64.length - 1] === "=") {
    bufferLength--;
    if (base64[base64.length - 2] === "=") {
      bufferLength--;
    }
  }

  const arraybuffer = new ArrayBuffer(bufferLength);
  const bytes = new Uint8Array(arraybuffer);

  for (i = 0; i < len; i += 4) {
    encoded1 = BASE64_LOOKUP[base64.charCodeAt(i)];
    encoded2 = BASE64_LOOKUP[base64.charCodeAt(i + 1)];
    encoded3 = BASE64_LOOKUP[base64.charCodeAt(i + 2)];
    encoded4 = BASE64_LOOKUP[base64.charCodeAt(i + 3)];

    bytes[p++] = (encoded1 << 2) | (encoded2 >> 4);
    bytes[p++] = ((encoded2 & 15) << 4) | (encoded3 >> 2);
    bytes[p++] = ((encoded3 & 3) << 6) | (encoded4 & 63);
  }

  return arraybuffer;
}

/**
 * Uploads a plate photo to Supabase Storage and returns the stored object path.
 * Uses native filesystem reads (RNFS) + binary ArrayBuffer upload to avoid
 * React Native OkHttp "Network request failed" when calling fetch on file:// URIs.
 * Returns null on failure so callers can gracefully continue logging the parking event.
 */
export async function uploadPlateImage(
  localUri: string,
  plateNumber: string,
  folder = "plates"
): Promise<string | null> {
  try {
    if (!localUri || localUri.startsWith("sample://")) return null;

    const safePlate =
      plateNumber.trim().toUpperCase().replace(/[^A-Z0-9]/g, "") || "UNKNOWN";
    const fileName = `${folder}/${safePlate}-${Date.now()}.jpg`;

    let arrayBuffer: ArrayBuffer;

    if (localUri.startsWith("http://") || localUri.startsWith("https://")) {
      const response = await fetch(localUri);
      arrayBuffer = await response.arrayBuffer();
    } else {
      // Decode URL encoding and strip file:// protocol for RNFS local access
      let cleanPath = localUri.startsWith("file://")
        ? decodeURI(localUri.replace(/^file:\/\//, ""))
        : localUri;

      let fileExists = await RNFS.exists(cleanPath);
      if (!fileExists && cleanPath !== localUri) {
        fileExists = await RNFS.exists(localUri);
        if (fileExists) cleanPath = localUri;
      }

      if (!fileExists) {
        console.warn("[storage upload] Local file does not exist:", cleanPath);
        return null;
      }

      const base64Data = await RNFS.readFile(cleanPath, "base64");
      arrayBuffer = decodeBase64ToArrayBuffer(base64Data);
    }

    const { data, error } = await supabase.storage
      .from(PLATE_IMAGE_BUCKET)
      .upload(fileName, arrayBuffer, {
        contentType: "image/jpeg",
        upsert: true,
      });

    if (error) {
      console.warn("[storage upload] failed:", error.message);
      return null;
    }

    return data?.path ?? null;
  } catch (err: any) {
    console.warn("[storage upload] failed:", err?.message ?? err);
    return null;
  }
}
