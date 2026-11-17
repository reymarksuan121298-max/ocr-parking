export interface SamplePlateItem {
  plate: string;
  category: "new" | "old" | "temporary" | "ebike";
  categoryLabel: string;
  formatDescription: string;
  vehicleTypeHint: string;
  statusHint: "registered" | "unregistered";
  plateFormat: string;
}

export const SAMPLE_PLATES: SamplePlateItem[] = [
  // ── New Series (4-Wheel & Motorcycle) ──────────────────────
  {
    plate: "ABC 1234",
    category: "new",
    categoryLabel: "New Series",
    formatDescription: "4-Wheel New Series · 3 Letters + 4 Digits",
    vehicleTypeHint: "CAR",
    statusHint: "registered",
    plateFormat: "car_new",
  },
  {
    plate: "NAA 9876",
    category: "new",
    categoryLabel: "New Series",
    formatDescription: "4-Wheel New Series · Private Sedan",
    vehicleTypeHint: "CAR",
    statusHint: "unregistered",
    plateFormat: "car_new",
  },
  {
    plate: "NDB 4521",
    category: "new",
    categoryLabel: "New Series",
    formatDescription: "4-Wheel New Series · SUV / Van",
    vehicleTypeHint: "SUV",
    statusHint: "unregistered",
    plateFormat: "car_new",
  },
  {
    plate: "AB 12345",
    category: "new",
    categoryLabel: "New Series",
    formatDescription: "Motorcycle New Series · 2 Letters + 5 Digits",
    vehicleTypeHint: "MOTORCYCLE",
    statusHint: "registered",
    plateFormat: "motorcycle_new",
  },

  // ── Old Series (4-Wheel & Motorcycle) ──────────────────────
  {
    plate: "ABC 123",
    category: "old",
    categoryLabel: "Old Series",
    formatDescription: "4-Wheel Old Series · 3 Letters + 3 Digits",
    vehicleTypeHint: "CAR",
    statusHint: "registered",
    plateFormat: "car_old",
  },
  {
    plate: "WXY 789",
    category: "old",
    categoryLabel: "Old Series",
    formatDescription: "4-Wheel Old Series · 3 Letters + 3 Digits",
    vehicleTypeHint: "CAR",
    statusHint: "unregistered",
    plateFormat: "car_old",
  },
  {
    plate: "123 ABC",
    category: "old",
    categoryLabel: "Old Series",
    formatDescription: "Motorcycle Old Series · 3 Digits + 3 Letters",
    vehicleTypeHint: "MOTORCYCLE",
    statusHint: "unregistered",
    plateFormat: "motorcycle_old_reversed",
  },
  {
    plate: "1234 AB",
    category: "old",
    categoryLabel: "Old Series",
    formatDescription: "Motorcycle Old Short · 4 Digits + 2 Letters",
    vehicleTypeHint: "MOTORCYCLE",
    statusHint: "unregistered",
    plateFormat: "motorcycle_old_reversed_short",
  },
  {
    plate: "A 123 BC",
    category: "old",
    categoryLabel: "Old Series",
    formatDescription: "Motorcycle Region Prefix · 1L + 3D + 2L",
    vehicleTypeHint: "MOTORCYCLE",
    statusHint: "unregistered",
    plateFormat: "motorcycle_region",
  },

  // ── Temporary & Conduction Stickers ────────────────────────
  {
    plate: "TMP 1234",
    category: "temporary",
    categoryLabel: "Temporary",
    formatDescription: "Temporary / For-Registration Plate",
    vehicleTypeHint: "CAR",
    statusHint: "registered",
    plateFormat: "temporary",
  },
  {
    plate: "TEMP 5678",
    category: "temporary",
    categoryLabel: "Temporary",
    formatDescription: "Temporary Dealer Plate · 4 Letters + 4 Digits",
    vehicleTypeHint: "SUV",
    statusHint: "unregistered",
    plateFormat: "temporary",
  },
  {
    plate: "AB 1234",
    category: "temporary",
    categoryLabel: "Temporary",
    formatDescription: "Conduction Sticker · 2 Letters + 4 Digits",
    vehicleTypeHint: "CAR",
    statusHint: "unregistered",
    plateFormat: "motorcycle_standard",
  },
  {
    plate: "AB 123",
    category: "temporary",
    categoryLabel: "Temporary",
    formatDescription: "Conduction Sticker · 2 Letters + 3 Digits",
    vehicleTypeHint: "CAR",
    statusHint: "unregistered",
    plateFormat: "conduction_sticker",
  },

  // ── E-Bike (Campus Unique Identifier) ──────────────────────
  {
    plate: "EBK-1024",
    category: "ebike",
    categoryLabel: "E-Bike",
    formatDescription: "E-Bike Campus Plate · Registered",
    vehicleTypeHint: "E-BIKE",
    statusHint: "registered",
    plateFormat: "ebike",
  },
  {
    plate: "EBK-8A2F",
    category: "ebike",
    categoryLabel: "E-Bike",
    formatDescription: "E-Bike Campus Plate · Unregistered Sample",
    vehicleTypeHint: "E-BIKE",
    statusHint: "unregistered",
    plateFormat: "ebike",
  },
];
