import React, { useEffect, useState } from "react";
import { Alert, FlatList, ScrollView, StyleSheet, View } from "react-native";
import {
  Button,
  Chip,
  Dialog,
  Divider,
  FAB,
  IconButton,
  List,
  Portal,
  Text,
  TextInput,
} from "react-native-paper";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import MaterialCommunityIcons from "react-native-vector-icons/MaterialCommunityIcons";
import { supabase } from "@/lib/supabase";
import { useAuditLog } from "@/hooks/useAuditLog";
import { StatusPill } from "@/components/StatusPill";
import { VEHICLE_TYPES } from "@/constants/vehicleTypes";
import { generateUniqueEbikePlate } from "@/lib/ebikePlateGenerator";
import type { OwnerType, Vehicle, VehicleOwner } from "@/types/database";

const OWNER_TYPES: OwnerType[] = ["Student", "Faculty", "Staff", "Visitor"];

const ownerSchema = z.object({
  fname: z.string().min(1, "First name is required"),
  mname: z.string().optional(),
  lname: z.string().min(1, "Last name is required"),
  contact_no: z.string().optional(),
  type: z.enum(["Student", "Faculty", "Staff", "Visitor"]),
});
type OwnerForm = z.infer<typeof ownerSchema>;

export default function OwnersScreen() {
  const [owners, setOwners] = useState<VehicleOwner[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [dialogVisible, setDialogVisible] = useState(false);
  const [editing, setEditing] = useState<VehicleOwner | null>(null);
  const [typePickerVisible, setTypePickerVisible] = useState(false);

  // Detail Modal & Multi-Vehicle Management
  const [selectedOwnerForDetail, setSelectedOwnerForDetail] = useState<VehicleOwner | null>(null);
  const [addVehicleDialogVisible, setAddVehicleDialogVisible] = useState(false);
  const [addVehicleTypeVisible, setAddVehicleTypeVisible] = useState(false);
  const [newVehiclePlate, setNewVehiclePlate] = useState("");
  const [newVehicleType, setNewVehicleType] = useState<string>("CAR");
  const [isGeneratingEbike, setIsGeneratingEbike] = useState(false);
  const [vehicleSaving, setVehicleSaving] = useState(false);
  const [vehicleSaveError, setVehicleSaveError] = useState<string | null>(null);

  const { logAction } = useAuditLog();

  const {
    control,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm<OwnerForm>({
    resolver: zodResolver(ownerSchema),
    defaultValues: { fname: "", mname: "", lname: "", contact_no: "", type: "Student" },
  });

  const selectedType = watch("type");

  async function loadData() {
    const [{ data: oData }, { data: vData }] = await Promise.all([
      supabase.from("vehicle_owners").select("*").order("lname", { ascending: true }),
      supabase.from("vehicles").select("*").order("plate_number", { ascending: true }),
    ]);
    if (oData) setOwners(oData as VehicleOwner[]);
    if (vData) setVehicles(vData as Vehicle[]);
  }

  useEffect(() => {
    loadData();

    const channel = supabase
      .channel("owners_vehicles_realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "vehicle_owners" },
        () => loadData()
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "vehicles" },
        () => loadData()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  function openCreate() {
    setEditing(null);
    reset({ fname: "", mname: "", lname: "", contact_no: "", type: "Student" });
    setDialogVisible(true);
  }

  function openEdit(owner: VehicleOwner) {
    setSelectedOwnerForDetail(null);
    setEditing(owner);
    reset({
      fname: owner.fname,
      mname: owner.mname ?? "",
      lname: owner.lname,
      contact_no: owner.contact_no ?? "",
      type: owner.type,
    });
    setDialogVisible(true);
  }

  async function onSubmit(values: OwnerForm) {
    const payload = {
      fname: values.fname.trim(),
      mname: values.mname?.trim() || null,
      lname: values.lname.trim(),
      contact_no: values.contact_no?.trim() || null,
      type: values.type,
    };
    if (editing) {
      const { error } = await (supabase
        .from("vehicle_owners") as any)
        .update(payload)
        .eq("owner_id", editing.owner_id);
      if (!error) await logAction("Update Owner", `Updated owner ${payload.fname} ${payload.lname}`);
    } else {
      const { error } = await (supabase.from("vehicle_owners") as any).insert(payload);
      if (!error) await logAction("Create Owner", `Created owner ${payload.fname} ${payload.lname}`);
    }
    setDialogVisible(false);
    loadData();
  }

  function handleDelete(owner: VehicleOwner) {
    Alert.alert(
      "Confirm Deletion",
      `Are you sure you want to remove owner "${owner.fname} ${owner.lname}"? This will also remove all vehicles registered under this owner.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            const { error } = await supabase
              .from("vehicle_owners")
              .delete()
              .eq("owner_id", owner.owner_id);
            if (!error) {
              await logAction("Delete Owner", `Removed owner ${owner.fname} ${owner.lname}`);
              if (selectedOwnerForDetail?.owner_id === owner.owner_id) {
                setSelectedOwnerForDetail(null);
              }
              loadData();
            }
          },
        },
      ]
    );
  }

  function openAddVehicleForOwner(owner: VehicleOwner) {
    setNewVehiclePlate("");
    setNewVehicleType("CAR");
    setVehicleSaveError(null);
    setAddVehicleDialogVisible(true);
  }

  async function handleGenerateEbikePlateForOwner() {
    setIsGeneratingEbike(true);
    try {
      const generated = await generateUniqueEbikePlate();
      setNewVehiclePlate(generated);
    } finally {
      setIsGeneratingEbike(false);
    }
  }

  async function handleSaveNewVehicleForOwner() {
    if (!selectedOwnerForDetail) return;
    const cleanPlate = newVehiclePlate.trim().toUpperCase();
    if (cleanPlate.length < 3) {
      setVehicleSaveError("Plate number must be at least 3 characters.");
      return;
    }

    setVehicleSaving(true);
    setVehicleSaveError(null);
    try {
      const { data, error } = await (supabase.from("vehicles") as any).insert({
        plate_number: cleanPlate,
        owner_id: selectedOwnerForDetail.owner_id,
        vehicle_type: newVehicleType,
        status: "Outside",
      }).select().single();

      if (error || !data) {
        throw new Error(error?.message || "Failed to add vehicle.");
      }

      await logAction(
        "Register Vehicle",
        `Admin registered vehicle ${cleanPlate} (${newVehicleType}) for owner ${selectedOwnerForDetail.fname} ${selectedOwnerForDetail.lname}`
      );

      setAddVehicleDialogVisible(false);
      await loadData();
    } catch (err: any) {
      setVehicleSaveError(err.message || "Failed to add vehicle.");
    } finally {
      setVehicleSaving(false);
    }
  }

  function handleDeleteVehicle(vehicle: Vehicle) {
    Alert.alert(
      "Confirm Deletion",
      `Are you sure you want to delete vehicle "${vehicle.plate_number}"? This will also remove its associated parking records.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              await supabase.from("parking_records").delete().eq("vehicle_id", vehicle.vehicle_id);
              const { error } = await supabase.from("vehicles").delete().eq("vehicle_id", vehicle.vehicle_id);
              if (!error) {
                await logAction("Delete Vehicle", `Deleted vehicle ${vehicle.plate_number}`);
                loadData();
              }
            } catch (err) {
              console.warn("[delete vehicle error]", err);
            }
          },
        },
      ]
    );
  }

  const ownerVehicles = selectedOwnerForDetail
    ? vehicles.filter((v) => v.owner_id === selectedOwnerForDetail.owner_id)
    : [];

  return (
    <View style={styles.container}>
      <FlatList
        data={owners}
        keyExtractor={(item) => item.owner_id}
        renderItem={({ item }) => {
          const count = vehicles.filter((v) => v.owner_id === item.owner_id).length;
          return (
            <List.Item
              title={`${item.fname} ${item.mname ? item.mname + " " : ""}${item.lname}`}
              description={`${item.type}${item.contact_no ? " · " + item.contact_no : ""} · ${count} ${count === 1 ? "vehicle" : "vehicles"}`}
              onPress={() => setSelectedOwnerForDetail(item)}
              left={(props) => <List.Icon {...props} icon="account" color="#0267D2" />}
              right={(props) => (
                <View style={{ flexDirection: "row", alignItems: "center" }}>
                  <IconButton
                    icon="plus-circle-outline"
                    iconColor="#0267D2"
                    size={22}
                    onPress={() => {
                      setSelectedOwnerForDetail(item);
                      openAddVehicleForOwner(item);
                    }}
                  />
                  <IconButton icon="delete-outline" iconColor="#EF4444" size={22} onPress={() => handleDelete(item)} />
                </View>
              )}
            />
          );
        }}
      />

      <FAB icon="plus" color="#FFFFFF" style={styles.fab} onPress={openCreate} />

      {/* Owner Details & Registered Vehicles Dialog */}
      <Portal>
        <Dialog
          visible={!!selectedOwnerForDetail && !addVehicleDialogVisible}
          onDismiss={() => setSelectedOwnerForDetail(null)}
          style={styles.dialog}
        >
          {selectedOwnerForDetail && (
            <>
              <Dialog.Title style={styles.dialogTitle}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                  <View>
                    <Text variant="titleLarge" style={{ fontWeight: "800", color: "#0B192C" }}>
                      {selectedOwnerForDetail.fname} {selectedOwnerForDetail.lname}
                    </Text>
                    <Text style={{ fontSize: 13, color: "#64748B", marginTop: 2 }}>
                      {selectedOwnerForDetail.type} {selectedOwnerForDetail.contact_no ? `· ${selectedOwnerForDetail.contact_no}` : ""}
                    </Text>
                  </View>
                  <IconButton
                    icon="pencil"
                    size={20}
                    iconColor="#0267D2"
                    onPress={() => openEdit(selectedOwnerForDetail)}
                  />
                </View>
              </Dialog.Title>

              <Dialog.ScrollArea style={{ maxHeight: 360, paddingHorizontal: 0 }}>
                <ScrollView contentContainerStyle={{ padding: 16 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                    <Text variant="titleSmall" style={{ fontWeight: "700", color: "#0F172A" }}>
                      Registered Vehicles ({ownerVehicles.length})
                    </Text>
                    <Button
                      mode="contained-tonal"
                      compact
                      icon="plus"
                      onPress={() => openAddVehicleForOwner(selectedOwnerForDetail)}
                      buttonColor="#EFF6FF"
                      textColor="#0267D2"
                    >
                      Add Vehicle
                    </Button>
                  </View>

                  {ownerVehicles.length === 0 ? (
                    <View style={styles.emptyVehiclesBox}>
                      <MaterialCommunityIcons name="car-off" size={32} color="#94A3B8" />
                      <Text style={{ color: "#64748B", fontSize: 13, marginTop: 6 }}>
                        No vehicles registered for this owner yet.
                      </Text>
                      <Button
                        mode="contained"
                        icon="plus-circle"
                        buttonColor="#0267D2"
                        style={{ marginTop: 12 }}
                        onPress={() => openAddVehicleForOwner(selectedOwnerForDetail)}
                      >
                        Add First Vehicle
                      </Button>
                    </View>
                  ) : (
                    <View style={{ gap: 8 }}>
                      {ownerVehicles.map((veh) => (
                        <View key={veh.vehicle_id} style={styles.vehicleItemCard}>
                          <View style={{ flex: 1 }}>
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                              <Text style={styles.vehiclePlateText}>{veh.plate_number}</Text>
                              <Chip compact style={{ height: 22, backgroundColor: "#F1F5F9" }} textStyle={{ fontSize: 10, fontWeight: "700" }}>
                                {veh.vehicle_type}
                              </Chip>
                            </View>
                            <View style={{ marginTop: 4 }}>
                              <StatusPill status={veh.status} />
                            </View>
                          </View>
                          <IconButton
                            icon="delete-outline"
                            iconColor="#EF4444"
                            size={20}
                            onPress={() => handleDeleteVehicle(veh)}
                          />
                        </View>
                      ))}
                    </View>
                  )}
                </ScrollView>
              </Dialog.ScrollArea>

              <Dialog.Actions>
                <Button textColor="#64748B" onPress={() => setSelectedOwnerForDetail(null)}>
                  Close
                </Button>
                <Button
                  mode="contained"
                  buttonColor="#0267D2"
                  icon="plus"
                  onPress={() => openAddVehicleForOwner(selectedOwnerForDetail)}
                >
                  Add Vehicle
                </Button>
              </Dialog.Actions>
            </>
          )}
        </Dialog>

        {/* Add Vehicle Directly to Selected Owner Dialog */}
        <Dialog
          visible={addVehicleDialogVisible}
          onDismiss={() => !vehicleSaving && setAddVehicleDialogVisible(false)}
          style={styles.dialog}
        >
          <Dialog.Title style={styles.dialogTitle}>Add Vehicle for Owner</Dialog.Title>
          <Dialog.Content style={{ gap: 12 }}>
            {selectedOwnerForDetail && (
              <View style={styles.ownerLockedBanner}>
                <MaterialCommunityIcons name="account-check" size={20} color="#0267D2" />
                <Text style={{ fontSize: 13, fontWeight: "700", color: "#0F172A", marginLeft: 6 }}>
                  {selectedOwnerForDetail.fname} {selectedOwnerForDetail.lname} ({selectedOwnerForDetail.type})
                </Text>
              </View>
            )}

            <View>
              <Text variant="bodySmall" style={{ color: "#64748B", marginBottom: 4 }}>Vehicle Type *</Text>
              <Button
                mode="outlined"
                icon="menu-down"
                contentStyle={{ flexDirection: "row-reverse", justifyContent: "space-between" }}
                onPress={() => setAddVehicleTypeVisible(true)}
                textColor="#0F172A"
                style={styles.pickerButton}
              >
                {newVehicleType}
              </Button>
            </View>

            <View>
              <TextInput
                label="Plate Number *"
                value={newVehiclePlate}
                onChangeText={(t) => setNewVehiclePlate(t.toUpperCase())}
                autoCapitalize="characters"
                mode="outlined"
                outlineColor="#CBD5E1"
                activeOutlineColor="#0267D2"
              />

              {newVehicleType === "E-BIKE" && (
                <Button
                  mode="text"
                  icon="lightning-bolt"
                  compact
                  loading={isGeneratingEbike}
                  textColor="#059669"
                  style={{ alignSelf: "flex-start", marginTop: 4 }}
                  onPress={handleGenerateEbikePlateForOwner}
                >
                  Auto-Generate Unique E-Bike Plate
                </Button>
              )}
            </View>

            {vehicleSaveError && (
              <Text style={{ color: "#DC2626", fontSize: 12 }}>{vehicleSaveError}</Text>
            )}
          </Dialog.Content>

          <Dialog.Actions>
            <Button textColor="#64748B" disabled={vehicleSaving} onPress={() => setAddVehicleDialogVisible(false)}>
              Cancel
            </Button>
            <Button
              mode="contained"
              buttonColor="#0267D2"
              loading={vehicleSaving}
              disabled={vehicleSaving}
              onPress={handleSaveNewVehicleForOwner}
            >
              Save Vehicle
            </Button>
          </Dialog.Actions>
        </Dialog>

        {/* Vehicle Type Picker Dialog for Add Vehicle */}
        <Dialog visible={addVehicleTypeVisible} onDismiss={() => setAddVehicleTypeVisible(false)} style={styles.dialog}>
          <Dialog.Title style={styles.dialogTitle}>Select Vehicle Type</Dialog.Title>
          <Dialog.ScrollArea style={{ maxHeight: 350, paddingHorizontal: 0 }}>
            <FlatList
              data={VEHICLE_TYPES}
              keyExtractor={(item) => item}
              renderItem={({ item }) => (
                <List.Item
                  title={item}
                  titleStyle={newVehicleType === item ? { color: "#0267D2", fontWeight: "700" } : undefined}
                  left={(props) => (
                    <List.Icon
                      {...props}
                      icon={newVehicleType === item ? "check-circle" : "circle-outline"}
                      color={newVehicleType === item ? "#0267D2" : "#94A3B8"}
                    />
                  )}
                  onPress={() => {
                    setNewVehicleType(item);
                    setAddVehicleTypeVisible(false);
                    if (item === "E-BIKE" && !newVehiclePlate) {
                      handleGenerateEbikePlateForOwner();
                    }
                  }}
                />
              )}
            />
          </Dialog.ScrollArea>
          <Dialog.Actions>
            <Button textColor="#0267D2" onPress={() => setAddVehicleTypeVisible(false)}>Close</Button>
          </Dialog.Actions>
        </Dialog>

        {/* Create / Edit Owner Dialog */}
        <Dialog visible={dialogVisible} onDismiss={() => setDialogVisible(false)} style={styles.dialog}>
          <Dialog.Title style={styles.dialogTitle}>{editing ? "Edit Owner" : "New Vehicle Owner"}</Dialog.Title>
          <Dialog.Content style={{ gap: 12 }}>
            <Controller
              control={control}
              name="fname"
              render={({ field }) => (
                <TextInput
                  label="First Name *"
                  value={field.value}
                  onChangeText={field.onChange}
                  mode="outlined"
                  outlineColor="#CBD5E1"
                  activeOutlineColor="#0267D2"
                  error={!!errors.fname}
                />
              )}
            />
            <Controller
              control={control}
              name="mname"
              render={({ field }) => (
                <TextInput
                  label="Middle Name (optional)"
                  value={field.value}
                  onChangeText={field.onChange}
                  mode="outlined"
                  outlineColor="#CBD5E1"
                  activeOutlineColor="#0267D2"
                />
              )}
            />
            <Controller
              control={control}
              name="lname"
              render={({ field }) => (
                <TextInput
                  label="Last Name *"
                  value={field.value}
                  onChangeText={field.onChange}
                  mode="outlined"
                  outlineColor="#CBD5E1"
                  activeOutlineColor="#0267D2"
                  error={!!errors.lname}
                />
              )}
            />
            <Controller
              control={control}
              name="contact_no"
              render={({ field }) => (
                <TextInput
                  label="Contact Number"
                  value={field.value}
                  onChangeText={field.onChange}
                  mode="outlined"
                  outlineColor="#CBD5E1"
                  activeOutlineColor="#0267D2"
                  keyboardType="phone-pad"
                />
              )}
            />

            <View>
              <Text variant="bodySmall" style={{ color: "#64748B", marginBottom: 4 }}>Owner Category</Text>
              <Button
                mode="outlined"
                icon="menu-down"
                contentStyle={{ flexDirection: "row-reverse", justifyContent: "space-between" }}
                onPress={() => setTypePickerVisible(true)}
                textColor="#0F172A"
                style={styles.pickerButton}
              >
                {selectedType}
              </Button>
            </View>
          </Dialog.Content>
          <Dialog.Actions>
            <Button textColor="#64748B" onPress={() => setDialogVisible(false)}>Cancel</Button>
            <Button mode="contained" buttonColor="#0267D2" onPress={handleSubmit(onSubmit)}>Save</Button>
          </Dialog.Actions>
        </Dialog>

        {/* Owner Category Picker Dialog */}
        <Dialog visible={typePickerVisible} onDismiss={() => setTypePickerVisible(false)} style={styles.dialog}>
          <Dialog.Title style={styles.dialogTitle}>Select Category</Dialog.Title>
          <Dialog.ScrollArea style={{ maxHeight: 260, paddingHorizontal: 0 }}>
            <FlatList
              data={OWNER_TYPES}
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
                    setValue("type", item);
                    setTypePickerVisible(false);
                  }}
                />
              )}
            />
          </Dialog.ScrollArea>
          <Dialog.Actions>
            <Button textColor="#0267D2" onPress={() => setTypePickerVisible(false)}>Close</Button>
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
  dialog: { backgroundColor: "#FFFFFF", borderRadius: 16 },
  dialogTitle: { fontWeight: "800", color: "#0B192C" },
  pickerButton: { borderColor: "#CBD5E1", borderRadius: 8 },
  emptyVehiclesBox: {
    padding: 24,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F8FAFC",
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "#CBD5E1",
  },
  vehicleItemCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#FFFFFF",
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  vehiclePlateText: {
    fontSize: 15,
    fontWeight: "800",
    color: "#0F172A",
    letterSpacing: 0.5,
  },
  ownerLockedBanner: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#EFF6FF",
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#BFDBFE",
  },
});
