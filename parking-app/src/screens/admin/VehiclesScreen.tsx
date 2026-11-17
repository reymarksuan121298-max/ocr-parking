import React, { useEffect, useState } from "react";
import { Alert, FlatList, StyleSheet, View } from "react-native";
import { Button, Dialog, FAB, IconButton, List, Portal, Text, TextInput } from "react-native-paper";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { supabase } from "@/lib/supabase";
import { useAuditLog } from "@/hooks/useAuditLog";
import { StatusPill } from "@/components/StatusPill";
import { VEHICLE_TYPES } from "@/constants/vehicleTypes";
import { generateUniqueEbikePlate } from "@/lib/ebikePlateGenerator";
import type { Vehicle, VehicleOwner } from "@/types/database";

const vehicleSchema = z.object({
  plate_number: z.string().min(3, "Plate number is required"),
  owner_id: z.string().min(1, "Select an owner"),
  vehicle_type: z.string().min(1, "Select a vehicle type"),
});
type VehicleForm = z.infer<typeof vehicleSchema>;

export default function VehiclesScreen() {
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [owners, setOwners] = useState<VehicleOwner[]>([]);
  const [dialogVisible, setDialogVisible] = useState(false);
  const [editing, setEditing] = useState<Vehicle | null>(null);
  const [ownerSelectVisible, setOwnerSelectVisible] = useState(false);
  const [ownerSearchQuery, setOwnerSearchQuery] = useState("");
  const [typeSelectVisible, setTypeSelectVisible] = useState(false);
  const [isGeneratingEbike, setIsGeneratingEbike] = useState(false);
  const { logAction } = useAuditLog();

  const {
    control,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm<VehicleForm>({
    resolver: zodResolver(vehicleSchema),
    defaultValues: { plate_number: "", owner_id: "", vehicle_type: "CAR" },
  });

  const selectedOwnerId = watch("owner_id");
  const selectedOwner = owners.find((o) => o.owner_id === selectedOwnerId);
  const selectedType = watch("vehicle_type");

  async function loadData() {
    const [{ data: v }, { data: o }] = await Promise.all([
      supabase.from("vehicles").select("*, owner:vehicle_owners(*)").order("plate_number"),
      supabase.from("vehicle_owners").select("*").order("lname"),
    ]);
    setVehicles((v as Vehicle[]) ?? []);
    setOwners((o as VehicleOwner[]) ?? []);
  }

  useEffect(() => {
    loadData();

    const channel = supabase
      .channel("vehicles_realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "vehicles" },
        () => loadData()
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "vehicle_owners" },
        () => loadData()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  function openCreate() {
    setEditing(null);
    reset({ plate_number: "", owner_id: "", vehicle_type: "CAR" });
    setDialogVisible(true);
  }

  function openEdit(vehicle: Vehicle) {
    setEditing(vehicle);
    reset({
      plate_number: vehicle.plate_number,
      owner_id: vehicle.owner_id,
      vehicle_type: vehicle.vehicle_type,
    });
    setDialogVisible(true);
  }

  async function onSubmit(values: VehicleForm) {
    if (editing) {
      const { error } = await (supabase
        .from("vehicles") as any)
        .update({
          plate_number: values.plate_number.trim(),
          owner_id: values.owner_id,
          vehicle_type: values.vehicle_type,
        })
        .eq("vehicle_id", editing.vehicle_id);
      if (!error) {
        await logAction("Update Vehicle", `Updated vehicle ${values.plate_number}`);
      }
    } else {
      const { error } = await (supabase.from("vehicles") as any).insert({
        plate_number: values.plate_number.trim(),
        owner_id: values.owner_id,
        vehicle_type: values.vehicle_type,
      });
      if (!error) {
        await logAction("Register Vehicle", `Registered vehicle ${values.plate_number}`);
      }
    }
    setDialogVisible(false);
    loadData();
  }

  function handleDelete() {
    if (!editing) return;
    const targetVehicle = editing;
    Alert.alert(
      "Confirm Deletion",
      `Are you sure you want to delete vehicle with plate "${targetVehicle.plate_number}"? This will also remove its associated records.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              // First delete associated parking records if any
              await supabase.from("parking_records").delete().eq("vehicle_id", targetVehicle.vehicle_id);

              const { error } = await supabase.from("vehicles").delete().eq("vehicle_id", targetVehicle.vehicle_id);
              if (error) {
                console.warn("[handleDelete vehicle error]:", error.message);
                return;
              }
              await logAction("Delete Vehicle", `Deleted vehicle ${targetVehicle.plate_number}`);
              setDialogVisible(false);
              loadData();
            } catch (err) {
              console.warn("[handleDelete vehicle failed]:", err);
            }
          },
        },
      ]
    );
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={vehicles}
        keyExtractor={(item) => item.vehicle_id}
        renderItem={({ item }) => (
          <List.Item
            title={item.plate_number}
            description={`${item.vehicle_type}${item.owner ? " · " + item.owner.fname + " " + item.owner.lname : ""}`}
            left={(props) => <List.Icon {...props} icon="car" />}
            right={() => (
              <View style={styles.pillWrap}>
                <StatusPill status={item.status} />
              </View>
            )}
            onPress={() => openEdit(item)}
          />
        )}
      />

      <FAB icon="plus" color="#FFFFFF" style={styles.fab} onPress={openCreate} />

      <Portal>
        <Dialog visible={dialogVisible} onDismiss={() => setDialogVisible(false)} style={styles.dialog}>
          <Dialog.Title style={styles.dialogTitle}>{editing ? "Edit Vehicle" : "Register Vehicle"}</Dialog.Title>
          <Dialog.Content style={{ gap: 12 }}>
            <View>
              <Controller
                control={control}
                name="plate_number"
                render={({ field }) => (
                  <TextInput
                    label="Plate Number *"
                    value={field.value}
                    onChangeText={(t) => field.onChange(t.toUpperCase())}
                    autoCapitalize="characters"
                    mode="outlined"
                    outlineColor="#CBD5E1"
                    activeOutlineColor="#0267D2"
                    error={!!errors.plate_number}
                  />
                )}
              />

              {selectedType === "E-BIKE" && (
                <Button
                  mode="text"
                  icon="lightning-bolt"
                  compact
                  loading={isGeneratingEbike}
                  textColor="#059669"
                  style={{ alignSelf: "flex-start", marginTop: 4 }}
                  onPress={async () => {
                    setIsGeneratingEbike(true);
                    try {
                      const generated = await generateUniqueEbikePlate();
                      setValue("plate_number", generated);
                    } finally {
                      setIsGeneratingEbike(false);
                    }
                  }}
                >
                  Auto-Generate Unique E-Bike Plate
                </Button>
              )}
            </View>

            <View>
              <Text variant="bodySmall" style={{ color: "#64748B", marginBottom: 4 }}>Vehicle Type *</Text>
              <Button
                mode="outlined"
                icon="menu-down"
                contentStyle={{ flexDirection: "row-reverse", justifyContent: "space-between" }}
                onPress={() => setTypeSelectVisible(true)}
                textColor="#0F172A"
                style={styles.pickerButton}
              >
                {selectedType || "Select Vehicle Type"}
              </Button>
              {errors.vehicle_type && <Text style={{ color: "#DC2626", fontSize: 12, marginTop: 4 }}>{errors.vehicle_type.message}</Text>}
            </View>

            <View>
              <Text variant="bodySmall" style={{ color: "#64748B", marginBottom: 4 }}>Vehicle Owner</Text>
              <Button
                mode="outlined"
                icon="account"
                contentStyle={{ flexDirection: "row-reverse", justifyContent: "space-between" }}
                onPress={() => setOwnerSelectVisible(true)}
                textColor="#0F172A"
                style={styles.pickerButton}
              >
                {selectedOwner
                  ? `${selectedOwner.fname} ${selectedOwner.lname} (${selectedOwner.type})`
                  : "Select Owner"}
              </Button>
              {errors.owner_id && <Text style={{ color: "#DC2626", fontSize: 12, marginTop: 4 }}>{errors.owner_id.message}</Text>}
            </View>
          </Dialog.Content>
          <Dialog.Actions>
            {editing && (
              <Button textColor="#DC2626" onPress={handleDelete}>
                Delete
              </Button>
            )}
            <Button textColor="#64748B" onPress={() => setDialogVisible(false)}>Cancel</Button>
            <Button mode="contained" buttonColor="#0267D2" onPress={handleSubmit(onSubmit)}>Save</Button>
          </Dialog.Actions>
        </Dialog>

        {/* Vehicle Type Picker Dialog */}
        <Dialog visible={typeSelectVisible} onDismiss={() => setTypeSelectVisible(false)} style={styles.dialog}>
          <Dialog.Title style={styles.dialogTitle}>Select Vehicle Type</Dialog.Title>
          <Dialog.ScrollArea style={{ maxHeight: 350, paddingHorizontal: 0 }}>
            <FlatList
              data={VEHICLE_TYPES}
              keyExtractor={(item) => item}
              renderItem={({ item }) => (
                <List.Item
                  title={item}
                  titleStyle={selectedType === item ? { color: "#0267D2", fontWeight: "700" } : undefined}
                  left={(props) => (
                    <List.Icon
                      {...props}
                      icon={selectedType === item ? "check-circle" : "circle-outline"}
                      color={selectedType === item ? "#0267D2" : "#94A3B8"}
                    />
                  )}
                  onPress={() => {
                    setValue("vehicle_type", item);
                    setTypeSelectVisible(false);
                  }}
                />
              )}
            />
          </Dialog.ScrollArea>
          <Dialog.Actions>
            <Button textColor="#0267D2" onPress={() => setTypeSelectVisible(false)}>Close</Button>
          </Dialog.Actions>
        </Dialog>

        {/* Owner Picker Dialog */}
        <Dialog
          visible={ownerSelectVisible}
          onDismiss={() => {
            setOwnerSelectVisible(false);
            setOwnerSearchQuery("");
          }}
          style={styles.dialog}
        >
          <Dialog.Title style={styles.dialogTitle}>Select Owner</Dialog.Title>
          <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
            <TextInput
              placeholder="Search owner by name or category..."
              value={ownerSearchQuery}
              onChangeText={setOwnerSearchQuery}
              mode="outlined"
              dense
              left={<TextInput.Icon icon="magnify" />}
              outlineColor="#CBD5E1"
              activeOutlineColor="#0267D2"
            />
          </View>
          <Dialog.ScrollArea style={{ maxHeight: 360, paddingHorizontal: 0 }}>
            <FlatList
              data={owners.filter((o) => {
                const query = ownerSearchQuery.toLowerCase().trim();
                if (!query) return true;
                const fullName = `${o.fname} ${o.lname}`.toLowerCase();
                return fullName.includes(query) || (o.type && o.type.toLowerCase().includes(query));
              })}
              keyExtractor={(o) => o.owner_id}
              ListEmptyComponent={
                <View style={{ padding: 20, alignItems: "center" }}>
                  <Text style={{ color: "#64748B", fontSize: 13 }}>No owners found.</Text>
                </View>
              }
              renderItem={({ item: o }) => (
                <List.Item
                  title={`${o.fname} ${o.lname}`}
                  description={o.type}
                  titleStyle={selectedOwnerId === o.owner_id ? { color: "#0267D2", fontWeight: "700" } : undefined}
                  left={(props) => (
                    <List.Icon
                      {...props}
                      icon={selectedOwnerId === o.owner_id ? "check-circle" : "account-outline"}
                      color={selectedOwnerId === o.owner_id ? "#0267D2" : "#94A3B8"}
                    />
                  )}
                  onPress={() => {
                    setValue("owner_id", o.owner_id);
                    setOwnerSelectVisible(false);
                    setOwnerSearchQuery("");
                  }}
                />
              )}
            />
          </Dialog.ScrollArea>
          <Dialog.Actions>
            <Button
              textColor="#0267D2"
              onPress={() => {
                setOwnerSelectVisible(false);
                setOwnerSearchQuery("");
              }}
            >
              Close
            </Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F8FAFC" },
  fab: {
    position: "absolute",
    right: 20,
    bottom: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#0267D2",
    elevation: 5,
    shadowColor: "#0267D2",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
  },
  pillWrap: { justifyContent: "center", paddingLeft: 8 },
  dialog: { backgroundColor: "#FFFFFF", borderRadius: 16 },
  dialogTitle: { fontWeight: "800", color: "#0B192C" },
  pickerButton: { borderColor: "#CBD5E1", borderRadius: 8 },
});
