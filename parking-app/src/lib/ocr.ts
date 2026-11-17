import TextRecognition from "@react-native-ml-kit/text-recognition";
import type { TextRecognitionResult } from "@react-native-ml-kit/text-recognition";

/**
 * On-device license plate recognition for Philippine plates.
 *
 * Supported plate families
 * -------------------------
 *  - 4-wheel vehicles, new series .......... ABC 1234  (3 letters + 4 digits)
 *  - 4-wheel vehicles, old series .......... ABC 123   (3 letters + 3 digits)
 *  - Motorcycles, new series ............... AB 12345  (2 letters + 5 digits)
 *  - Motorcycles / conduction stickers ..... AB 1234   (2 letters + 4 digits)
 *  - Motorcycles, short .................... A 12345   (1 letter  + 5 digits)
 *  - Motorcycles, short old ................ A 1234    (1 letter  + 4 digits)
 *  - Motorcycles, old reversed ............. 123 ABC   (3 digits  + 3 letters)
 *  - Motorcycles, old reversed short ....... 1234 AB   (4 digits  + 2 letters)
 *  - Motorcycles, region prefix ............ A 123 BC  (1 letter  + 3 digits + 2 letters)
 *  - Conduction / temporary stickers ....... AB 123    (2 letters + 3 digits)
 *  - Special / government plates ........... ABCD 123  (4 letters + 3 digits)
 *  - Special long plates ................... ABC 12345 (3 letters + 5 digits)
 *  - Special / diplomatic .................. ABCD 1234 (4 letters + 4 digits)
 *
 * OCR output is noisy (O/0, I/1, S/5, B/8, ...), so every candidate is
 * compared against format "masks" (L = letter, D = digit). Characters that are
 * commonly confused by ML Kit are corrected positionally, then the candidate
 * is scored. Recognising every format means the guard never has to type the
 * plate number by hand.
 */

export interface PlateFrame {
  left: number;
  top: number;
  width: number;
  height: number;
}

export type PlateConfidence = "high" | "medium" | "low";

export type PlateTypeId =
  | "car_new"
  | "car_old"
  | "motorcycle_new"
  | "motorcycle_standard"
  | "motorcycle_short"
  | "motorcycle_short_old"
  | "motorcycle_old_reversed"
  | "motorcycle_old_reversed_short"
  | "motorcycle_region"
  | "conduction_sticker"
  | "special"
  | "special_long"
  | "special_wide"
  | "temporary"
  | "diplomatic"
  | "government"
  | "trailer"
  | "ebike";

export interface PlateTypeInfo {
  id: PlateTypeId;
  label: string;
  example: string;
  vehicleTypeHint: string | null;
}

export interface PlateCandidate {
  /** Human-readable plate, e.g. "ABC 1234". */
  plate: string;
  /** Compact plate, e.g. "ABC1234" — this is what is stored in the DB. */
  compact: string;
  type: PlateTypeId;
  typeLabel: string;
  typeExample: string;
  vehicleTypeHint: string | null;
  confidence: PlateConfidence;
  score: number;
  corrections: number;
  frame?: PlateFrame | null;
}

export interface OcrResult {
  rawText: string;
  /** Canonical compact plate, e.g. "ABC1234" — used for DB lookups/inserts. */
  candidatePlate: string | null;
  /** Display-friendly plate, e.g. "ABC 1234". */
  candidatePlateFormatted: string | null;
  confidence: PlateConfidence;
  frame?: PlateFrame | null;
  /** Detected plate family (format type). */
  plateType: PlateTypeInfo | null;
  /** Machine-readable plate family id, e.g. "car_new". */
  plateFormat: string | null;
  /** Best guess at the vehicle class, e.g. "CAR" or "MOTORCYCLE". */
  vehicleTypeHint: string | null;
  confidenceScore: number;
  /** All plausible plates found in the image, best first. */
  candidates: PlateCandidate[];
}

interface FormatSpec extends PlateTypeInfo {
  mask: string;
  priority: number;
}

const PLATE_FORMATS: FormatSpec[] = [
  {
    id: "car_new",
    mask: "LLLDDDD",
    label: "4-Wheel Vehicle · New Series (3 letters + 4 digits)",
    example: "ABC 1234",
    vehicleTypeHint: "CAR",
    priority: 100,
  },
  {
    id: "motorcycle_new",
    mask: "LLDDDDD",
    label: "Motorcycle · New Series (2 letters + 5 digits)",
    example: "AB 12345",
    vehicleTypeHint: "MOTORCYCLE",
    priority: 98,
  },
  {
    id: "motorcycle_standard",
    mask: "LLDDDD",
    label: "Motorcycle / Conduction Sticker (2 letters + 4 digits)",
    example: "AB 1234",
    vehicleTypeHint: "MOTORCYCLE",
    priority: 94,
  },
  {
    id: "car_old",
    mask: "LLLDDD",
    label: "4-Wheel Vehicle · Old Series (3 letters + 3 digits)",
    example: "ABC 123",
    vehicleTypeHint: "CAR",
    priority: 92,
  },
  {
    id: "motorcycle_old_reversed",
    mask: "DDDLLL",
    label: "Motorcycle · Old Series (3 digits + 3 letters)",
    example: "123 ABC",
    vehicleTypeHint: "MOTORCYCLE",
    priority: 92,
  },
  {
    // Very common on Philippine motorcycles: a region prefix letter, a 3-digit
    // series, then a 2-letter suffix (e.g. "A 123 BC"). Missing this format was
    // causing the leading letter to be dropped and the suffix to be over-read.
    id: "motorcycle_region",
    mask: "LDDDLL",
    label: "Motorcycle · Region Prefix (1 letter + 3 digits + 2 letters)",
    example: "A 123 BC",
    vehicleTypeHint: "MOTORCYCLE",
    priority: 90,
  },
  {
    id: "motorcycle_short",
    mask: "LDDDDD",
    label: "Motorcycle / Conduction Sticker (1 letter + 5 digits)",
    example: "A 12345",
    vehicleTypeHint: "MOTORCYCLE",
    priority: 86,
  },
  {
    id: "motorcycle_old_reversed_short",
    mask: "DDDDLL",
    label: "Motorcycle · Old Series (4 digits + 2 letters)",
    example: "1234 AB",
    vehicleTypeHint: "MOTORCYCLE",
    priority: 84,
  },
  {
    id: "motorcycle_short_old",
    mask: "LDDDD",
    label: "Motorcycle / Conduction Sticker (1 letter + 4 digits)",
    example: "A 1234",
    vehicleTypeHint: "MOTORCYCLE",
    priority: 82,
  },
  {
    id: "conduction_sticker",
    mask: "LLDDD",
    label: "Conduction Sticker / Temporary Plate (2 letters + 3 digits)",
    example: "AB 123",
    vehicleTypeHint: null,
    priority: 78,
  },
  {
    id: "special",
    mask: "LLLLDDD",
    label: "Special / Government Plate (4 letters + 3 digits)",
    example: "ABCD 123",
    vehicleTypeHint: null,
    // Demote priority so standard 3-letter + 4-digit plates with a misread 1st digit (e.g. S instead of 5)
    // are not hijacked into 4-letter special plates unless matching a known prefix.
    priority: 65,
  },
  {
    id: "special_long",
    mask: "LLLDDDDD",
    label: "Special Plate (3 letters + 5 digits)",
    example: "ABC 12345",
    vehicleTypeHint: null,
    priority: 70,
  },
  {
    id: "special_wide",
    mask: "LLLLDDDD",
    label: "Special / Diplomatic Plate (4 letters + 4 digits)",
    example: "ABCD 1234",
    vehicleTypeHint: null,
    priority: 64,
  },
];

const SPECIAL_TYPES: Record<string, PlateTypeInfo> = {
  temporary: {
    id: "temporary",
    label: "Temporary / For-Registration Plate",
    example: "TMP 1234",
    vehicleTypeHint: null,
  },
  diplomatic: {
    id: "diplomatic",
    label: "Diplomatic Plate",
    example: "D 1234",
    vehicleTypeHint: "CAR",
  },
  government: {
    id: "government",
    label: "Government Vehicle Plate",
    example: "S 1234",
    vehicleTypeHint: "CAR",
  },
  trailer: {
    id: "trailer",
    label: "Trailer Plate",
    example: "TRL 123",
    vehicleTypeHint: "TRUCK",
  },
  ebike: {
    id: "ebike",
    label: "E-Bike Campus Plate",
    example: "EBK 1234",
    vehicleTypeHint: "E-BIKE",
  },
};

/**
 * Optical same-type character confusion maps.
 * Covers physical glyph similarities across standard license plate fonts (A-Z and 0-9).
 */
export const LETTER_OPTICAL_CONFUSIONS: Record<string, string[]> = {
  W: ["H", "M"],
  H: ["W", "M", "N"],
  M: ["W", "N"],
  N: ["H", "M"],
  B: ["R", "D"],
  D: ["O", "Q", "B"],
  O: ["Q", "D", "C"],
  Q: ["O", "D"],
  C: ["G", "O"],
  G: ["C", "O"],
  V: ["U", "Y"],
  U: ["V"],
  I: ["L", "T", "J"],
  L: ["I", "J"],
  K: ["X"],
  X: ["K"],
  P: ["R", "F"],
  F: ["E", "P"],
  S: ["Z"],
  Z: ["S"],
};

export const DIGIT_OPTICAL_CONFUSIONS: Record<string, string[]> = {
  "5": ["6", "3"],
  "6": ["5", "8"],
  "8": ["0", "3", "9"],
  "0": ["8", "9", "6"],
  "1": ["7"],
  "7": ["1", "2"],
  "2": ["7"],
  "3": ["8", "5"],
  "4": ["9"],
  "9": ["4", "8"],
};

// Characters ML Kit commonly confuses in digit positions.
export const DIGIT_FROM_LETTER: Record<string, string> = {
  O: "0",
  Q: "0",
  D: "0",
  I: "1",
  L: "1",
  T: "1",
  J: "1",
  Z: "2",
  E: "3",
  A: "4",
  S: "5",
  G: "6",
  C: "6",
  B: "8",
  R: "8",
  P: "9",
};

// Characters ML Kit commonly confuses in letter positions.
export const LETTER_FROM_DIGIT: Record<string, string> = {
  "0": "O",
  "1": "I",
  "2": "Z",
  "3": "E",
  "4": "A",
  "5": "S",
  "6": "G",
  "7": "T",
  "8": "B",
  "9": "P",
};

interface NormalizedMatch {
  compact: string;
  corrections: number;
}

function normalizeWithMask(text: string, mask: string): NormalizedMatch | null {
  let compact = "";
  let corrections = 0;

  for (let i = 0; i < mask.length; i += 1) {
    const char = text[i];
    const expected = mask[i];

    if (expected === "D") {
      if (char >= "0" && char <= "9") {
        compact += char;
      } else if (DIGIT_FROM_LETTER[char]) {
        compact += DIGIT_FROM_LETTER[char];
        corrections += 1;
      } else {
        return null;
      }
    } else if (char >= "A" && char <= "Z") {
      compact += char;
    } else if (LETTER_FROM_DIGIT[char]) {
      compact += LETTER_FROM_DIGIT[char];
      corrections += 1;
    } else {
      return null;
    }
  }

  // Allow a little OCR noise, but not so much that random words look like plates.
  const maxCorrections = mask.length >= 6 ? 2 : 1;
  if (corrections > maxCorrections) return null;

  return { compact, corrections };
}

function formatPlate(mask: string, compact: string): string {
  let formatted = "";
  for (let i = 0; i < mask.length; i += 1) {
    if (i > 0 && mask[i] !== mask[i - 1]) formatted += " ";
    formatted += compact[i];
  }
  return formatted;
}

function resolveSpecialType(
  base: FormatSpec,
  compact: string
): PlateTypeInfo {
  if (/^EBK[A-Z0-9]{4,5}$/.test(compact)) {
    return SPECIAL_TYPES.ebike;
  }
  if (/^(TMP|TEMP|FORREG|REG)\d/.test(compact)) {
    return SPECIAL_TYPES.temporary;
  }
  if (/^TRL\d/.test(compact)) {
    return SPECIAL_TYPES.trailer;
  }
  if (/^(UN|CD|DP)\d/.test(compact) || /^D\d{4,6}$/.test(compact)) {
    return SPECIAL_TYPES.diplomatic;
  }
  if (/^S\d{4,6}$/.test(compact)) {
    return SPECIAL_TYPES.government;
  }
  return {
    id: base.id,
    label: base.label,
    example: base.example,
    vehicleTypeHint: base.vehicleTypeHint,
  };
}

export function scoreToConfidence(score: number): PlateConfidence {
  if (score >= 106) return "high";
  if (score >= 85) return "medium";
  return "low";
}

interface LineEntry {
  text: string;
  frame?: PlateFrame | null;
}

function toLineEntries(result: TextRecognitionResult): LineEntry[] {
  const entries: LineEntry[] = [];

  for (const block of result.blocks ?? []) {
    for (const line of block.lines ?? []) {
      if (line.text.trim()) {
        entries.push({ text: line.text, frame: line.frame ?? block.frame ?? null });
      }
    }
  }

  if (entries.length === 0) {
    for (const line of result.text.split(/\r?\n/)) {
      if (line.trim()) entries.push({ text: line, frame: null });
    }
  }

  return entries;
}

/**
 * Generates every alphanumeric string worth testing for a line of OCR text.
 *
 * Primary variants are whole words / adjacent word groups — these are trusted
 * first. Fallback variants are sliding windows over the compacted line, used
 * only when no whole-token candidate was found (e.g. the plate is fused with
 * surrounding text like "LTOABC1234PH").
 */
function collectVariants(lineText: string): {
  primary: Map<string, number>;
  fallback: Map<string, number>;
} {
  const primary = new Map<string, number>();
  const fallback = new Map<string, number>();

  const add = (target: Map<string, number>, value: string, boost: number) => {
    const compact = value.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (compact.length < 5 || compact.length > 9) return;
    const previous = target.get(compact);
    if (previous === undefined || boost > previous) {
      target.set(compact, boost);
    }
  };

  const words = lineText.toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);

  for (let i = 0; i < words.length; i += 1) {
    add(primary, words[i], 8);
    if (i + 1 < words.length) add(primary, words[i] + words[i + 1], 12);
    if (i + 2 < words.length) add(primary, words[i] + words[i + 1] + words[i + 2], 10);
  }

  const compactLine = words.join("");
  for (let length = 5; length <= 9; length += 1) {
    for (let start = 0; start + length <= compactLine.length; start += 1) {
      const window = compactLine.slice(start, start + length);
      // Only keep windows that are not already trusted as a whole token.
      if (!primary.has(window)) add(fallback, window, 0);
    }
  }

  return { primary, fallback };
}

/**
 * Generates high-probability optical variants for a normalized plate.
 * For example, if plate is "HAE5432" (mask LLLDDDD), the 'H' in letter position
 * has optical confusion 'W' or 'M', yielding "WAE5432".
 * If '5' is in digit position, optical confusions include '6' or '3'.
 * Covers all letters (A-Z) and numbers (0-9) according to optical topology.
 */
export function generateOpticalVariants(
  compact: string,
  mask: string,
  maxVariants = 25
): string[] {
  const variants = new Set<string>();

  for (let i = 0; i < mask.length; i += 1) {
    const char = compact[i];
    const expected = mask[i];

    if (expected === "L") {
      const opticalAlts = LETTER_OPTICAL_CONFUSIONS[char];
      if (opticalAlts) {
        for (const alt of opticalAlts) {
          const variant = compact.slice(0, i) + alt + compact.slice(i + 1);
          variants.add(variant);
          if (variants.size >= maxVariants) return Array.from(variants);
        }
      }
    } else if (expected === "D") {
      const opticalAlts = DIGIT_OPTICAL_CONFUSIONS[char];
      if (opticalAlts) {
        for (const alt of opticalAlts) {
          const variant = compact.slice(0, i) + alt + compact.slice(i + 1);
          variants.add(variant);
          if (variants.size >= maxVariants) return Array.from(variants);
        }
      }
    }
  }

  return Array.from(variants);
}

interface CandidateAccumulator {
  bestByPlate: Map<string, PlateCandidate>;
}

function considerVariants(
  accumulator: CandidateAccumulator,
  variants: Map<string, number>,
  frame: PlateFrame | null | undefined,
  penalty = 0
): number {
  let matches = 0;

  variants.forEach((boost, compact) => {
    for (const spec of PLATE_FORMATS) {
      if (compact.length !== spec.mask.length) continue;

      const normalized = normalizeWithMask(compact, spec.mask);
      if (!normalized) continue;

      const typeInfo = resolveSpecialType(spec, normalized.compact);
      const isUnverifiedSpecial =
        (spec.id === "special" || spec.id === "special_wide") &&
        typeInfo.id === spec.id;
      const specialPenalty = isUnverifiedSpecial ? 14 : 0;

      const firstDigitRun = normalized.compact.match(/\d+/)?.[0] ?? "";
      const leadingZeroPenalty = firstDigitRun.startsWith("0") ? 8 : 0;
      const score =
        spec.priority +
        boost -
        penalty -
        specialPenalty -
        normalized.corrections * 10 -
        leadingZeroPenalty +
        (normalized.corrections === 0 ? 10 : 0);

      const candidate: PlateCandidate = {
        plate: formatPlate(spec.mask, normalized.compact),
        compact: normalized.compact,
        type: typeInfo.id,
        typeLabel: typeInfo.label,
        typeExample: typeInfo.example,
        vehicleTypeHint: typeInfo.vehicleTypeHint,
        confidence: scoreToConfidence(score),
        score,
        corrections: normalized.corrections,
        frame: frame ?? null,
      };

      matches += 1;

      const existing = accumulator.bestByPlate.get(normalized.compact);
      if (!existing || candidate.score > existing.score) {
        accumulator.bestByPlate.set(normalized.compact, candidate);
      }

      // Generate optical confusion variants (W <-> H, S <-> 5, B <-> 8, 0 <-> O, etc.)
      const opticalVariants = generateOpticalVariants(normalized.compact, spec.mask, 6);
      for (const opticalCompact of opticalVariants) {
        const opticalScore = candidate.score - 4;
        const opticalCandidate: PlateCandidate = {
          plate: formatPlate(spec.mask, opticalCompact),
          compact: opticalCompact,
          type: typeInfo.id,
          typeLabel: typeInfo.label,
          typeExample: typeInfo.example,
          vehicleTypeHint: typeInfo.vehicleTypeHint,
          confidence: scoreToConfidence(opticalScore),
          score: opticalScore,
          corrections: normalized.corrections + 1,
          frame: frame ?? null,
        };

        const existingOptical = accumulator.bestByPlate.get(opticalCompact);
        if (!existingOptical || opticalCandidate.score > existingOptical.score) {
          accumulator.bestByPlate.set(opticalCompact, opticalCandidate);
        }
      }
    }
  });

  return matches;
}

function considerLine(
  accumulator: CandidateAccumulator,
  lineText: string,
  frame: PlateFrame | null | undefined,
  penalty = 0
): void {
  const { primary, fallback } = collectVariants(lineText);

  const primaryMatches = considerVariants(accumulator, primary, frame, penalty);
  if (primaryMatches === 0) {
    // Sliding windows can clip a leading/trailing character, so always rank
    // them below a whole-token read of the same plate.
    considerVariants(accumulator, fallback, frame, penalty + 12);
  }
}

function detectPlateStructure(rawText: string) {
  const text = rawText.toUpperCase();
  if (/FOR\s*REGISTRATION|TEMPORARY|CONDUCTION/.test(text)) {
    return SPECIAL_TYPES.temporary;
  }
  return null;
}

function mergeFrames(
  first?: PlateFrame | null,
  second?: PlateFrame | null
): PlateFrame | null {
  if (!first) return second ?? null;
  if (!second) return first;

  const left = Math.min(first.left, second.left);
  const top = Math.min(first.top, second.top);
  const right = Math.max(first.left + first.width, second.left + second.width);
  const bottom = Math.max(first.top + first.height, second.top + second.height);

  return { left, top, width: right - left, height: bottom - top };
}

/**
 * Runs on-device OCR against a captured photo and extracts the most likely
 * license plate, its bounding box, its format type and a vehicle-class hint.
 */
export async function recognizePlate(photoPath: string): Promise<OcrResult> {
  const result = await TextRecognition.recognize(photoPath);
  const rawText = result.text.replace(/\s+/g, " ").trim().toUpperCase();
  const lines = toLineEntries(result);

  const accumulator: CandidateAccumulator = { bestByPlate: new Map() };

  lines.forEach((line, index) => {
    considerLine(accumulator, line.text, line.frame);

    // Plates are sometimes split across two OCR lines.
    const next = lines[index + 1];
    if (next) {
      considerLine(
        accumulator,
        `${line.text} ${next.text}`,
        mergeFrames(line.frame, next.frame),
        4
      );
    }
  });

  const candidates = Array.from(accumulator.bestByPlate.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

  let top = candidates[0] ?? null;

  // If the plate was not readable but the image clearly contains a temporary
  // plate, surface that so the guard knows the vehicle still needs a real plate.
  const structureType = detectPlateStructure(rawText);
  if (structureType && !top) {
    return {
      rawText,
      candidatePlate: null,
      candidatePlateFormatted: null,
      confidence: "low",
      frame: null,
      plateType: structureType,
      plateFormat: structureType.id,
      vehicleTypeHint: structureType.vehicleTypeHint,
      confidenceScore: 0,
      candidates: [],
    };
  }

  return {
    rawText,
    candidatePlate: top?.compact ?? null,
    candidatePlateFormatted: top?.plate ?? null,
    confidence: top?.confidence ?? "low",
    frame: top?.frame ?? null,
    plateType: top
      ? {
          id: top.type,
          label: top.typeLabel,
          example: top.typeExample,
          vehicleTypeHint: top.vehicleTypeHint,
        }
      : null,
    plateFormat: top?.type ?? null,
    vehicleTypeHint: top?.vehicleTypeHint ?? null,
    confidenceScore: top?.score ?? 0,
    candidates,
  };
}
