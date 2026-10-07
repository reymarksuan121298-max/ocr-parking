import React from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "react-native-paper";

const COLORS: Record<string, { bg: string; fg: string; dot: string }> = {
  Parked: { bg: "#DCFCE7", fg: "#166534", dot: "#22C55E" },
  // "Inside" still exists in the Postgres vehicle_status enum, so keep it
  // styled even though the app no longer writes it.
  Inside: { bg: "#DCFCE7", fg: "#166534", dot: "#22C55E" },
  Outside: { bg: "#F1F5F9", fg: "#475569", dot: "#94A3B8" },
  Exited: { bg: "#F1F5F9", fg: "#475569", dot: "#94A3B8" },
};

// Deliberately NOT a muted grey: an unrecognised status previously rendered
// exactly like "Outside", which made typos and new enum values look valid.
const UNKNOWN = { bg: "#FEF3C7", fg: "#92400E", dot: "#F59E0B" };

export function StatusPill({ status }: { status: string }) {
  const colors = COLORS[status] ?? UNKNOWN;
  return (
    <View style={[styles.pill, { backgroundColor: colors.bg }]}>
      <View style={[styles.dot, { backgroundColor: colors.dot }]} />
      <Text style={[styles.text, { color: colors.fg }]}>{status}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
    alignSelf: "flex-start",
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 6,
  },
  text: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
});
