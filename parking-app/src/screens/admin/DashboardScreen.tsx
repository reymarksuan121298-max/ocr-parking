import React, { useEffect, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { Surface, Text } from "react-native-paper";
import MaterialCommunityIcons from "react-native-vector-icons/MaterialCommunityIcons";
import { supabase } from "@/lib/supabase";

interface Stats {
  parkedNow: number;
  entriesToday: number;
  exitsToday: number;
  registeredVehicles: number;
}

export default function DashboardScreen() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  async function loadStats(showRefreshIndicator = false) {
    if (showRefreshIndicator) {
      setRefreshing(true);
    }

    try {
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);

      const results = await Promise.all([
        supabase
          .from("parking_records")
          .select("*", { count: "exact", head: true })
          .eq("status", "Parked"),
        supabase
          .from("parking_records")
          .select("*", { count: "exact", head: true })
          .gte("time_in", startOfDay.toISOString()),
        supabase
          .from("parking_records")
          .select("*", { count: "exact", head: true })
          .eq("status", "Exited")
          .gte("time_out", startOfDay.toISOString()),
        supabase.from("vehicles").select("*", { count: "exact", head: true }),
      ]);

      // `count` is null on failure, and `?? 0` would silently render a network
      // blip as "0 vehicles on campus".
      const failed = results.find((r) => r.error);
      if (failed?.error) {
        throw new Error(failed.error.message);
      }

      const [parkedNow, entriesToday, exitsToday, registeredVehicles] = results;

      setStats({
        parkedNow: parkedNow.count ?? 0,
        entriesToday: entriesToday.count ?? 0,
        exitsToday: exitsToday.count ?? 0,
        registeredVehicles: registeredVehicles.count ?? 0,
      });
      setLoadError(null);
    } catch {
      setLoadError("Could not load dashboard figures. Pull down to retry.");
    } finally {
      setRefreshing(false);
    }
  }

  useEffect(() => {
    loadStats();

    const channel = supabase
      .channel("dashboard_realtime")
      .on("postgres_changes", { event: "*", schema: "public", table: "parking_records" }, () =>
        loadStats(),
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "vehicles" }, () =>
        loadStats(),
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const cards = [
    {
      label: "Currently Parked",
      value: stats?.parkedNow,
      color: "#059669",
      bgColor: "#ECFDF5",
      icon: "car-clock",
      desc: "Live vehicles on campus",
    },
    {
      label: "Entries Today",
      value: stats?.entriesToday,
      color: "#2563EB",
      bgColor: "#EFF6FF",
      icon: "car-arrow-right",
      desc: "Total recorded check-ins",
    },
    {
      label: "Exits Today",
      value: stats?.exitsToday,
      color: "#7C3AED",
      bgColor: "#F5F3FF",
      icon: "car-arrow-left",
      desc: "Total departed vehicles",
    },
    {
      label: "Registered Vehicles",
      value: stats?.registeredVehicles,
      color: "#D97706",
      bgColor: "#FFFBEB",
      icon: "shield-car",
      desc: "Total enrolled in system",
    },
  ];

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.container}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => loadStats(true)}
          colors={["#2563EB"]}
        />
      }
      showsVerticalScrollIndicator={false}>
      <View style={styles.header}>
        <Text variant="headlineSmall" style={styles.title}>
          System Overview
        </Text>
        <Text variant="bodyMedium" style={styles.subtitle}>
          Real-time activity & parking metrics
        </Text>
      </View>

      {loadError ? (
        <Surface style={styles.errorCard} elevation={1}>
          <Text variant="bodyMedium" style={styles.errorText}>
            {loadError}
          </Text>
        </Surface>
      ) : null}

      <View style={styles.grid}>
        {cards.map((c) => (
          <Surface key={c.label} style={styles.card} elevation={1}>
            <View style={styles.cardTop}>
              <View style={[styles.iconWrapper, { backgroundColor: c.bgColor }]}>
                <MaterialCommunityIcons name={c.icon as any} size={24} color={c.color} />
              </View>
            </View>
            <Text variant="displaySmall" style={[styles.value, { color: c.color }]}>
              {c.value !== undefined ? c.value : "—"}
            </Text>
            <Text variant="titleSmall" style={styles.label}>
              {c.label}
            </Text>
            <Text variant="bodySmall" style={styles.desc}>
              {c.desc}
            </Text>
          </Surface>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#F8FAFC",
  },
  container: {
    padding: 20,
    paddingBottom: 32,
  },
  header: {
    marginBottom: 20,
  },
  title: {
    fontWeight: "800",
    color: "#0F172A",
    letterSpacing: -0.5,
  },
  subtitle: {
    color: "#64748B",
    marginTop: 2,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 16,
  },
  card: {
    width: "48%",
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  cardTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  iconWrapper: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  value: {
    fontWeight: "800",
    fontSize: 32,
    lineHeight: 38,
  },
  label: {
    fontWeight: "700",
    color: "#1E293B",
    marginTop: 6,
  },
  desc: {
    color: "#94A3B8",
    marginTop: 2,
    fontSize: 11,
  },
  errorCard: {
    backgroundColor: "#FEF2F2",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#FECACA",
    padding: 14,
    marginBottom: 16,
  },
  errorText: {
    color: "#B91C1C",
    fontWeight: "600",
  },
});
