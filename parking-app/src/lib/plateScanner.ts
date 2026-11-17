import { cropPlateImage } from "./cropPlate";
import {
  recognizePlate,
  type OcrResult,
  type PlateCandidate,
  type PlateConfidence,
} from "./ocr";

/**
 * Two-pass, crop-first plate scanning.
 *
 * The first pass runs ML Kit over the whole camera frame to locate the plate.
 * That frame is usually downscaled and the plate occupies a small number of
 * pixels, which is exactly when characters get dropped or hallucinated
 * ("A 123 BC" -> "123 HBC"). The located plate is then cropped and scanned a
 * second time, so the recogniser sees the plate at (nearly) native resolution.
 *
 * Candidates from both passes are merged:
 *  - the crop pass gets a ranking bonus because it is the higher-quality read;
 *  - a plate read identically by both passes gets an agreement bonus and its
 *    confidence is bumped up one level.
 */

const CROP_PASS_WEIGHT = 18;
const AGREEMENT_BONUS = 12;

export interface PlateScanResult extends OcrResult {
  /** Cropped plate photo (or the original when cropping is unavailable). */
  croppedUri: string;
  /** True when a second OCR pass actually ran on the cropped plate. */
  usedCropPass: boolean;
}

function bumpConfidence(level: PlateConfidence): PlateConfidence {
  if (level === "low") return "medium";
  return "high";
}

function mergePasses(first: OcrResult, second: OcrResult | null): OcrResult {
  if (!second) return first;

  const passes = [first, second];

  // How many passes independently produced each plate.
  const votes = new Map<string, number>();
  passes.forEach((pass) => {
    const seen = new Set<string>();
    pass.candidates.forEach((candidate) => {
      if (seen.has(candidate.compact)) return;
      seen.add(candidate.compact);
      votes.set(candidate.compact, (votes.get(candidate.compact) ?? 0) + 1);
    });
  });

  const ranked: { candidate: PlateCandidate; rank: number }[] = [];
  passes.forEach((pass, passIndex) => {
    const passWeight = passIndex === 0 ? 0 : CROP_PASS_WEIGHT;
    pass.candidates.forEach((candidate) => {
      const agreement = (votes.get(candidate.compact) ?? 1) - 1;
      ranked.push({
        candidate,
        rank: candidate.score + passWeight + agreement * AGREEMENT_BONUS,
      });
    });
  });

  if (ranked.length === 0) return first;

  ranked.sort((a, b) => b.rank - a.rank);

  const seen = new Set<string>();
  const candidates: PlateCandidate[] = [];
  ranked.forEach((entry) => {
    if (seen.has(entry.candidate.compact)) return;
    seen.add(entry.candidate.compact);
    candidates.push(entry.candidate);
  });

  const best = candidates[0];
  const agreement = votes.get(best.compact) ?? 1;

  return {
    rawText: [first.rawText, second.rawText].filter(Boolean).join(" | "),
    candidatePlate: best.compact,
    candidatePlateFormatted: best.plate,
    confidence: agreement > 1 ? bumpConfidence(best.confidence) : best.confidence,
    // Frames from the second pass are relative to the cropped image, so only
    // the first-pass frame can be used to crop the photo for display.
    frame: first.frame ?? null,
    plateType: {
      id: best.type,
      label: best.typeLabel,
      example: best.typeExample,
      vehicleTypeHint: best.vehicleTypeHint,
    },
    plateFormat: best.type,
    vehicleTypeHint: best.vehicleTypeHint,
    confidenceScore: best.score,
    candidates: candidates.slice(0, 5),
  };
}

/**
 * Scans a captured photo and returns the best plate plus the cropped photo
 * that should be shown to the guard.
 */
export async function scanPlate(photoUri: string): Promise<PlateScanResult> {
  const first = await recognizePlate(photoUri);

  // Prefer the framed plate; fall back to the strongest candidate's box.
  const frame = first.frame ?? first.candidates[0]?.frame ?? null;

  let croppedUri = photoUri;
  let second: OcrResult | null = null;

  // Only pay for a second pass (and a full JPEG decode in the crop module) when
  // the first pass actually located text. If it found nothing there is no frame
  // to crop, and decoding every frame would just burn memory.
  if (first.candidates.length > 0) {
    try {
      const crop = await cropPlateImage(photoUri, frame);
      if (crop && crop !== photoUri) {
        croppedUri = crop;
        second = await recognizePlate(crop);
      }
    } catch (err) {
      console.warn("[plateScanner] crop pass failed:", err);
    }
  }

  const merged = mergePasses(first, second);

  return {
    ...merged,
    croppedUri,
    usedCropPass: Boolean(second),
  };
}
