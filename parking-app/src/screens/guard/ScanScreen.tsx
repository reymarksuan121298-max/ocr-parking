import React, { useCallback, useEffect, useRef, useState } from "react";
import { Animated, AppState, type AppStateStatus, Easing, Image, ScrollView, StyleSheet, View } from "react-native";
import { ActivityIndicator, Button, Chip, Dialog, IconButton, Portal, Text, TextInput } from "react-native-paper";
import MaterialCommunityIcons from "react-native-vector-icons/MaterialCommunityIcons";
import {
  Camera,
  type CameraRuntimeError,
  useCameraDevice,
  useCameraPermission,
} from "react-native-vision-camera";
import { useIsFocused } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { GuardStackParamList } from "@/navigation/RootNavigator";
import type { OcrResult } from "@/lib/ocr";
import { scanPlate } from "@/lib/plateScanner";
import { Palette } from "@/theme/colors";
import { StatusPill } from "@/components/StatusPill";
import { SAMPLE_PLATES, type SamplePlateItem } from "@/constants/samplePlates";

import { useVehicleByPlate } from "@/hooks/useVehicleByPlate";
import { useParkingRecords } from "@/hooks/useParkingRecords";
import { useOcrScans } from "@/hooks/useOcrScans";
import type { Vehicle } from "@/types/database";

type Props = NativeStackScreenProps<GuardStackParamList, "Scan">;

export default function ScanScreen({ navigation }: Props) {
  const isFocused = useIsFocused();
  const camera = useRef<Camera>(null);
  const device = useCameraDevice("back");
  const { hasPermission, requestPermission } = useCameraPermission();
  const [processing, setProcessing] = useState(false);
  const [autoScanEnabled, setAutoScanEnabled] = useState(true);
  const [statusMessage, setStatusMessage] = useState<string>("ALIGN VEHICLE / PLATE IN VIEW");
  const isScanningRef = useRef(false);

  // AppState & Camera Resource Management
  const [appState, setAppState] = useState<AppStateStatus>(AppState.currentState);
  const [cameraError, setCameraError] = useState<CameraRuntimeError | null>(null);
  const [isRetrying, setIsRetrying] = useState(false);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      setAppState(nextState);
      if (nextState === "active") {
        setCameraError(null);
      }
    });
    return () => subscription.remove();
  }, []);

  // Modal State for Scanned Plate
  const [modalVisible, setModalVisible] = useState(false);
  const [sampleDialogVisible, setSampleDialogVisible] = useState(false);
  const [sampleCategory, setSampleCategory] = useState<"all" | "new" | "old" | "temporary" | "ebike">("all");
  const isCameraActive = isFocused && appState === "active" && !modalVisible && !sampleDialogVisible && !cameraError && !isRetrying;
  const [scannedPlate, setScannedPlate] = useState<string>("");
  const [isEditingPlate, setIsEditingPlate] = useState(false);
  const [editedPlateText, setEditedPlateText] = useState("");
  const [scannedPhotoUri, setScannedPhotoUri] = useState<string | null>(null);
  const [scannedOcrResult, setScannedOcrResult] = useState<OcrResult | null>(null);
  const [matchedVehicle, setMatchedVehicle] = useState<Vehicle | null>(null);
  const [loggingAction, setLoggingAction] = useState<"entry" | "exit" | null>(null);
  const [savedScanId, setSavedScanId] = useState<string | null>(null);
  const [scanImagePath, setScanImagePath] = useState<string | null>(null);
  const pendingPlateRef = useRef<{ plate: string } | null>(null);

  const { findVehicleByPlate } = useVehicleByPlate();
  const { logEntryOrExit, submitting } = useParkingRecords();
  const { saveOcrScan, updateOcrScan } = useOcrScans();

  // High-Tech Scanning Laser Animation
  const laserAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const scanLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(laserAnim, {
          toValue: 1,
          duration: 1800,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(laserAnim, {
          toValue: 0,
          duration: 1800,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ])
    );
    if (isCameraActive) {
      scanLoop.start();
    } else {
      scanLoop.stop();
    }
    return () => scanLoop.stop();
  }, [isCameraActive, laserAnim]);

  useEffect(() => {
    if (!hasPermission) requestPermission();
  }, [hasPermission, requestPermission]);

  // Handle scanned plate -> persist scan, then open pop-up modal
  const handleScannedPlate = useCallback(
    async (croppedUri: string, ocrResult: OcrResult) => {
      if (!ocrResult.candidatePlate) return;

      // Look up in database (with optical & cross-type confusion matching)
      const vehicle = await findVehicleByPlate(ocrResult.candidatePlate);
      setMatchedVehicle(vehicle);

      // If registered vehicle matched (even via optical confusion like W <-> H or S <-> 5),
      // resolve to the registered plate number!
      const resolvedPlate = vehicle?.plate_number ?? ocrResult.candidatePlate;
      const resolvedPlateFormatted = vehicle?.plate_number ?? (ocrResult.candidatePlateFormatted ?? ocrResult.candidatePlate);

      setStatusMessage(`DETECTED: ${resolvedPlateFormatted}`);
      setScannedPlate(resolvedPlate);
      setIsEditingPlate(false);
      setEditedPlateText(resolvedPlate);
      setScannedPhotoUri(croppedUri);
      setScannedOcrResult(ocrResult);

      // Save the scan automatically — no manual typing required. Unregistered
      // plates are stored too so every gate scan is auditable.
      const saved = await saveOcrScan({
        plateNumber: resolvedPlate,
        plateFormat: ocrResult.plateFormat,
        plateType: ocrResult.plateType?.label ?? null,
        vehicleType: ocrResult.vehicleTypeHint ?? vehicle?.vehicle_type ?? null,
        confidence: ocrResult.confidence,
        confidenceScore: ocrResult.confidenceScore,
        rawText: ocrResult.rawText,
        vehicleId: vehicle?.vehicle_id ?? null,
        matched: Boolean(vehicle),
        action: vehicle ? "pending" : "unregistered",
        photoUri: croppedUri,
      });
      setSavedScanId(saved?.scanId ?? null);
      setScanImagePath(saved?.imagePath ?? null);

      setModalVisible(true);
    },
    [findVehicleByPlate, saveOcrScan]
  );

  // Quick edit handler
  const handleApplyPlateChange = useCallback(
    async (newPlateNumber: string) => {
      const clean = newPlateNumber.trim().toUpperCase();
      if (!clean) return;

      setIsEditingPlate(false);
      setScannedPlate(clean);
      setEditedPlateText(clean);

      const vehicle = await findVehicleByPlate(clean);
      setMatchedVehicle(vehicle);

      if (savedScanId) {
        await updateOcrScan(savedScanId, {
          plate_number: clean,
          matched: Boolean(vehicle),
          vehicle_id: vehicle?.vehicle_id ?? null,
        });
      }
    },
    [findVehicleByPlate, savedScanId, updateOcrScan]
  );

  const transientErrorTimerRef = useRef<NodeJS.Timeout | null>(null);

  const clearTransientErrorTimer = useCallback(() => {
    if (transientErrorTimerRef.current) {
      clearTimeout(transientErrorTimerRef.current);
      transientErrorTimerRef.current = null;
    }
  }, []);

  const handleCameraInitialized = useCallback(() => {
    clearTransientErrorTimer();
    setCameraError(null);
  }, [clearTransientErrorTimer]);

  const handleCameraStarted = useCallback(() => {
    clearTransientErrorTimer();
    setCameraError(null);
  }, [clearTransientErrorTimer]);

  const handleCameraError = useCallback(
    (error: CameraRuntimeError) => {
      console.warn("[ScanScreen] CameraRuntimeError:", error.code, error.message);

      const isTransient =
        error.code === "session/invalid-output-configuration" ||
        error.code === "session/camera-not-ready";

      if (isTransient) {
        // CameraX automatically attempts session reconfiguration on orientation/stream changes.
        // Do not prematurely unbind CameraX surfaces or show blocking error overlay unless it fails to recover.
        if (!transientErrorTimerRef.current) {
          transientErrorTimerRef.current = setTimeout(() => {
            transientErrorTimerRef.current = null;
            setCameraError(error);
          }, 3000);
        }
        return;
      }

      // Hard hardware / permission error: set immediately so UI shows instructions / manual entry
      clearTransientErrorTimer();
      setCameraError(error);
    },
    [clearTransientErrorTimer]
  );

  const handleRetryCamera = useCallback(() => {
    clearTransientErrorTimer();
    setIsRetrying(true);
    setCameraError(null);
    setStatusMessage("INITIALIZING CAMERA...");
    setTimeout(() => {
      setIsRetrying(false);
    }, 400);
  }, [clearTransientErrorTimer]);

  useEffect(() => {
    return () => {
      clearTransientErrorTimer();
    };
  }, [clearTransientErrorTimer]);

  const handleOpenManualEntry = useCallback(() => {
    setScannedPlate("");
    setEditedPlateText("");
    setIsEditingPlate(true);
    setScannedPhotoUri(null);
    setScannedOcrResult(null);
    setMatchedVehicle(null);
    setSavedScanId(null);
    setScanImagePath(null);
    setModalVisible(true);
  }, []);

  const handleSelectSamplePlate = useCallback(
    async (item: SamplePlateItem) => {
      setSampleDialogVisible(false);
      const compact = item.plate.replace(/[^A-Z0-9]/g, "").toUpperCase();
      const syntheticResult: OcrResult = {
        rawText: item.plate,
        candidatePlate: compact,
        candidatePlateFormatted: item.plate,
        confidence: "high",
        plateType: {
          id: item.plateFormat as any,
          label: item.formatDescription,
          example: item.plate,
          vehicleTypeHint: item.vehicleTypeHint,
        },
        plateFormat: item.plateFormat,
        vehicleTypeHint: item.vehicleTypeHint,
        confidenceScore: 100,
        candidates: [
          {
            plate: item.plate,
            compact,
            type: item.plateFormat as any,
            typeLabel: item.formatDescription,
            typeExample: item.plate,
            vehicleTypeHint: item.vehicleTypeHint,
            confidence: "high",
            score: 100,
            corrections: 0,
          },
        ],
      };

      await handleScannedPlate("sample://plate", syntheticResult);
    },
    [handleScannedPlate]
  );

  // Periodic Auto-Scan loop (paused when camera not active or modal is open)
  useEffect(() => {
    if (!isCameraActive || !autoScanEnabled || !hasPermission || !device) return;

    const intervalId = setInterval(async () => {
      if (isScanningRef.current || !camera.current || !isCameraActive) return;
      isScanningRef.current = true;
      try {
        const photo = await camera.current.takePhoto({ flash: "off" });
        const photoUri = `file://${photo.path}`;
        const scan = await scanPlate(photoUri);

        if (!scan.candidatePlate) {
          pendingPlateRef.current = null;
          setStatusMessage("ALIGN VEHICLE / PLATE IN VIEW");
          return;
        }

        // High confidence is accepted immediately. Anything less must be seen
        // twice in a row, so one noisy frame cannot save the wrong plate.
        if (scan.confidence === "high") {
          pendingPlateRef.current = null;
          clearInterval(intervalId);
          await handleScannedPlate(scan.croppedUri, scan);
          return;
        }

        if (scan.confidence === "medium") {
          const pending = pendingPlateRef.current;
          if (pending && pending.plate === scan.candidatePlate) {
            pendingPlateRef.current = null;
            clearInterval(intervalId);
            await handleScannedPlate(scan.croppedUri, scan);
            return;
          }

          pendingPlateRef.current = { plate: scan.candidatePlate };
          setStatusMessage(
            `CONFIRMING ${scan.candidatePlateFormatted ?? scan.candidatePlate}...`
          );
          return;
        }

        // Low confidence: keep scanning, never auto-accept.
        pendingPlateRef.current = null;
        setStatusMessage("ALIGN VEHICLE / PLATE IN VIEW");
      } catch (err) {
        // Skip frame
      } finally {
        isScanningRef.current = false;
      }
    }, 1600);

    return () => {
      clearInterval(intervalId);
    };
  }, [isCameraActive, autoScanEnabled, hasPermission, device, handleScannedPlate]);

  // Manual Capture button
  async function handleManualCapture() {
    if (!camera.current || processing || modalVisible || isScanningRef.current || !isCameraActive) return;
    isScanningRef.current = true;
    setProcessing(true);
    setStatusMessage("ANALYZING TARGET...");
    try {
      const photo = await camera.current.takePhoto({ flash: "auto" });
      const photoUri = `file://${photo.path}`;
      const scan = await scanPlate(photoUri);

      if (scan.candidatePlate) {
        pendingPlateRef.current = null;
        await handleScannedPlate(scan.croppedUri, scan);
      } else if (scan.plateType?.id === "temporary") {
        setStatusMessage("TEMPORARY PLATE DETECTED — REGISTER VEHICLE");
      } else {
        setStatusMessage("NO PLATE DETECTED. ALIGN & RETRY.");
      }
    } catch (err) {
      setStatusMessage("SCAN FAILED. RETRY.");
    } finally {
      isScanningRef.current = false;
      setProcessing(false);
    }
  }

  // Commit Log from Modal
  async function handleCommitLog(targetVehicle: Vehicle, forceAction?: "entry" | "exit") {
    const action = forceAction ?? (targetVehicle.status === "Parked" ? "exit" : "entry");
    setLoggingAction(action);
    const result = await logEntryOrExit(
      targetVehicle,
      scannedPhotoUri ?? undefined,
      action,
      scanImagePath
    );

    if (result && savedScanId) {
      await updateOcrScan(savedScanId, {
        action,
        vehicle_id: targetVehicle.vehicle_id,
        parking_record_id: result.record.record_id,
        matched: true,
        vehicle_type: targetVehicle.vehicle_type,
      });
    }

    setLoggingAction(null);
    if (result) {
      setModalVisible(false);
      resetScanState();
      navigation.navigate("LiveStatus");
    }
  }

  function resetScanState() {
    setMatchedVehicle(null);
    setScannedPhotoUri(null);
    setScannedOcrResult(null);
    setSavedScanId(null);
    setScanImagePath(null);
    pendingPlateRef.current = null;
    setStatusMessage("ALIGN VEHICLE / PLATE IN VIEW");
  }

  function handleDismissModal() {
    setModalVisible(false);
    resetScanState();
  }

  function handleNavigateToConfirm() {
    setModalVisible(false);
    const safePhotoUri = scannedPhotoUri || "sample://manual-entry";
    const safeOcrResult: OcrResult = scannedOcrResult || {
      rawText: scannedPlate,
      candidatePlate: scannedPlate.replace(/[^A-Z0-9]/g, "").toUpperCase(),
      candidatePlateFormatted: scannedPlate,
      confidence: "high",
      frame: null,
      plateType: null,
      plateFormat: null,
      vehicleTypeHint: null,
      confidenceScore: 100,
      candidates: [],
    };
    navigation.navigate("ConfirmPlate", {
      photoUri: safePhotoUri,
      ocrResult: safeOcrResult,
      scanId: savedScanId ?? undefined,
      imagePath: scanImagePath,
    });
  }

  if (!hasPermission) {
    return (
      <View style={styles.center}>
        <MaterialCommunityIcons name="camera-off" size={48} color={Palette.danger} />
        <Text style={{ color: "#0F172A", marginTop: 12, fontWeight: "700" }}>Camera Access Required</Text>
        <Button mode="contained" onPress={requestPermission} buttonColor={Palette.primary} style={{ marginTop: 16 }}>
          Grant Camera Permission
        </Button>
      </View>
    );
  }

  if (!device) {
    return (
      <View style={styles.center}>
        <Text style={{ color: "#0F172A" }}>No camera device found.</Text>
      </View>
    );
  }

  const laserTranslateY = laserAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [10, 170],
  });

  return (
    <View style={styles.container}>
      <Camera
        ref={camera}
        style={StyleSheet.absoluteFill}
        device={device}
        isActive={isCameraActive}
        photo
        photoQualityBalance="speed"
        onError={handleCameraError}
        onInitialized={handleCameraInitialized}
        onStarted={handleCameraStarted}
      />

      {/* Top HUD Bar */}
      <View style={styles.topBar}>
        <View style={styles.topHeaderCard}>
          <View style={styles.liveIndicator}>
            <View style={styles.livePulse} />
            <Text style={styles.liveLabel}>AI OCR SCANNER</Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Chip
              icon={autoScanEnabled ? "radar" : "pause-circle"}
              selected={autoScanEnabled}
              onPress={() => {
                pendingPlateRef.current = null;
                setAutoScanEnabled((prev) => !prev);
              }}
              style={[styles.modeChip, autoScanEnabled ? styles.activeChip : undefined]}
              textStyle={{ color: autoScanEnabled ? "#0267D2" : "#64748B", fontSize: 11, fontWeight: "700" }}
            >
              {autoScanEnabled ? "AUTO SCAN ACTIVE" : "MANUAL MODE"}
            </Chip>
            <IconButton
              icon="tag-multiple-outline"
              iconColor="#0267D2"
              size={20}
              onPress={() => setSampleDialogVisible(true)}
              style={{ margin: 0, backgroundColor: "#EFF6FF" }}
            />
            <IconButton
              icon="keyboard-outline"
              iconColor="#0267D2"
              size={20}
              onPress={handleOpenManualEntry}
              style={{ margin: 0, backgroundColor: "#EFF6FF" }}
            />
          </View>
        </View>
      </View>

      {/* Camera Error / Device Resource Conflict Overlay */}
      {cameraError && (
        <View style={styles.errorOverlay}>
          <View style={styles.errorCard}>
            <View style={styles.errorIconCircle}>
              <MaterialCommunityIcons
                name={
                  cameraError.code.includes("in-use") || cameraError.code.includes("max-cameras")
                    ? "camera-off"
                    : "alert-circle-outline"
                }
                size={40}
                color="#EF4444"
              />
            </View>
            <Text style={styles.errorCardTitle}>
              {cameraError.code.includes("in-use") || cameraError.code.includes("max-cameras")
                ? "Camera In Use by Another App"
                : "Camera Unavailable"}
            </Text>
            <Text style={styles.errorCardMessage}>
              {cameraError.code.includes("in-use") || cameraError.code.includes("max-cameras")
                ? "Another application on this phone (such as Facebook Messenger, a phone/video call, or the device camera app) is currently holding the camera hardware.\n\nPlease close the other application or end the call to resume live scanning."
                : cameraError.code === "session/invalid-output-configuration"
                ? "The camera stream was temporarily interrupted during initialization. Tap 'Retry Camera' to restart the scanner, or use 'Manual Entry' below."
                : cameraError.message || "An unexpected error occurred while accessing the camera."}
            </Text>

            <View style={styles.errorActionRow}>
              <Button
                mode="contained"
                icon="refresh"
                onPress={handleRetryCamera}
                loading={isRetrying}
                buttonColor="#0267D2"
                style={styles.errorRetryButton}
              >
                Retry Camera
              </Button>
              <Button
                mode="outlined"
                icon="keyboard-outline"
                onPress={handleOpenManualEntry}
                textColor="#0267D2"
                style={styles.errorManualButton}
              >
                Manual Entry
              </Button>
            </View>
          </View>
        </View>
      )}

      {/* Mask & Facial/Biometric Style Viewfinder (Hidden during Error Overlay) */}
      {!cameraError && (
        <View style={styles.maskContainer} pointerEvents="none">
          <View style={styles.maskTop} />
          <View style={styles.maskMiddleRow}>
            <View style={styles.maskSide} />

            <View style={styles.reticleContainer}>
              {/* Outer Biometric Brackets */}
              <View style={[styles.corner, styles.topLeft]} />
              <View style={[styles.corner, styles.topRight]} />
              <View style={[styles.corner, styles.bottomLeft]} />
              <View style={[styles.corner, styles.bottomRight]} />

              {/* Center Crosshairs & AI Facial Mesh Markers */}
              <View style={styles.centerCrosshair}>
                <View style={styles.crosshairH} />
                <View style={styles.crosshairV} />
              </View>

              {/* Corner Node Dots */}
              <View style={[styles.nodeDot, { top: 12, left: 12 }]} />
              <View style={[styles.nodeDot, { top: 12, right: 12 }]} />
              <View style={[styles.nodeDot, { bottom: 12, left: 12 }]} />
              <View style={[styles.nodeDot, { bottom: 12, right: 12 }]} />

              {/* Animated Laser Beam */}
              <Animated.View
                style={[
                  styles.laserBeam,
                  {
                    transform: [{ translateY: laserTranslateY }],
                  },
                ]}
              >
                <View style={styles.laserLine} />
                <View style={styles.laserGlow} />
              </Animated.View>
            </View>

            <View style={styles.maskSide} />
          </View>

          <View style={styles.maskBottom}>
            <View style={styles.hudBadge}>
              <MaterialCommunityIcons name="line-scan" size={16} color="#00E5FF" style={{ marginRight: 6 }} />
              <Text style={styles.hudText}>{statusMessage}</Text>
            </View>
            <Text style={styles.hudSub}>Position vehicle plate within recognition brackets</Text>
          </View>
        </View>
      )}

      {/* Bottom Action Controls */}
      <View style={styles.controls}>
        {processing ? (
          <ActivityIndicator animating size="large" color="#00E5FF" />
        ) : cameraError ? (
          <Button
            mode="contained"
            icon="keyboard-outline"
            onPress={handleOpenManualEntry}
            style={styles.captureButton}
            contentStyle={styles.buttonContent}
            buttonColor="#0267D2"
          >
            ENTER PLATE MANUALLY
          </Button>
        ) : (
          <Button
            mode="contained"
            icon="camera-iris"
            onPress={handleManualCapture}
            style={styles.captureButton}
            contentStyle={styles.buttonContent}
            buttonColor="#0267D2"
            disabled={!isCameraActive}
          >
            CAPTURE & ANALYZE
          </Button>
        )}
      </View>

      {/* Scanned Plate Action Modal */}
      <Portal>
        <Dialog visible={modalVisible} onDismiss={handleDismissModal} style={styles.dialog}>
          <Dialog.Title style={styles.dialogTitle}>
            <View style={styles.dialogHeader}>
              <MaterialCommunityIcons name="shield-check" size={24} color="#0267D2" />
              <Text variant="titleLarge" style={styles.dialogHeaderTitle}>
                Vehicle Identified
              </Text>
            </View>
          </Dialog.Title>

          <Dialog.ScrollArea style={styles.dialogScroll}>
            <View style={styles.dialogContent}>
              {/* Cropped Photo */}
              {scannedPhotoUri && !scannedPhotoUri.startsWith("sample://") && (
                <Image source={{ uri: scannedPhotoUri }} style={styles.modalPhoto} resizeMode="cover" />
              )}
              {scannedPhotoUri && scannedPhotoUri.startsWith("sample://") && (
                <View style={[styles.modalPhoto, { backgroundColor: "#F8FAFC", justifyContent: "center", alignItems: "center", borderWidth: 1, borderColor: "#E2E8F0" }]}>
                  <MaterialCommunityIcons name="car-outline" size={32} color="#0267D2" />
                  <Text style={{ fontSize: 11, color: "#64748B", fontWeight: "700", marginTop: 4 }}>SAMPLE TEST ROUTE</Text>
                </View>
              )}

              {/* License Plate Display with Inline Edit */}
              <View style={styles.plateBanner}>
                <View style={styles.plateBannerHeader}>
                  <Text style={styles.plateBannerLabel}>LICENSE PLATE</Text>
                  <IconButton
                    icon={isEditingPlate ? "close" : "pencil"}
                    size={16}
                    iconColor="#00E5FF"
                    onPress={() => {
                      if (!isEditingPlate) {
                        setEditedPlateText(scannedPlate);
                      }
                      setIsEditingPlate(!isEditingPlate);
                    }}
                    style={{ margin: 0 }}
                  />
                </View>

                {isEditingPlate ? (
                  <View style={styles.editRow}>
                    <TextInput
                      value={editedPlateText}
                      onChangeText={(t) => setEditedPlateText(t.toUpperCase())}
                      autoCapitalize="characters"
                      mode="outlined"
                      dense
                      style={styles.editInput}
                      outlineColor="#0267D2"
                      activeOutlineColor="#00E5FF"
                      textColor="#0F172A"
                      autoFocus
                    />
                    <Button
                      mode="contained"
                      compact
                      onPress={() => handleApplyPlateChange(editedPlateText)}
                      buttonColor="#0267D2"
                      style={{ marginLeft: 8 }}
                    >
                      Save
                    </Button>
                  </View>
                ) : (
                  <Text style={styles.plateBannerText}>
                    {matchedVehicle?.plate_number ?? scannedOcrResult?.candidatePlateFormatted ?? scannedPlate}
                  </Text>
                )}
              </View>

              {/* OCR detection details — filled in automatically */}
              {scannedOcrResult && (
                <View style={styles.detectedTypeCard}>
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>Plate Type:</Text>
                    <Text style={styles.detailValue}>
                      {scannedOcrResult.plateType?.label ?? "Unrecognized format"}
                    </Text>
                  </View>
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>OCR Confidence:</Text>
                    <Text
                      style={[
                        styles.detailValue,
                        { color: scannedOcrResult.confidence === "high" ? "#059669" : "#D97706" },
                      ]}
                    >
                      {scannedOcrResult.confidence.toUpperCase()} ({scannedOcrResult.confidenceScore})
                    </Text>
                  </View>
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>Database:</Text>
                    <Text
                      style={[
                        styles.detailValue,
                        { color: savedScanId ? "#059669" : "#DC2626" },
                      ]}
                    >
                      {savedScanId ? "SCAN SAVED" : "NOT SAVED"}
                    </Text>
                  </View>
                  {!matchedVehicle && scannedOcrResult.vehicleTypeHint && (
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>Detected Vehicle:</Text>
                      <Text style={styles.detailValue}>{scannedOcrResult.vehicleTypeHint}</Text>
                    </View>
                  )}
                </View>
              )}

              {matchedVehicle ? (
                <View style={styles.vehicleDetailsCard}>
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>Owner:</Text>
                    <Text style={styles.detailValue}>
                      {matchedVehicle.owner?.fname} {matchedVehicle.owner?.lname} ({matchedVehicle.owner?.type})
                    </Text>
                  </View>
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>Vehicle Type:</Text>
                    <Text style={styles.detailValue}>{matchedVehicle.vehicle_type}</Text>
                  </View>
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>Current Status:</Text>
                    <StatusPill status={matchedVehicle.status} />
                  </View>
                </View>
              ) : (
                <View style={styles.unregisteredBox}>
                  <MaterialCommunityIcons name="alert-circle-outline" size={24} color="#DC2626" />
                  <Text style={styles.unregisteredText}>
                    Plate{" "}
                    <Text style={{ fontWeight: "800" }}>
                      {scannedOcrResult?.candidatePlateFormatted ?? scannedPlate}
                    </Text>{" "}
                    is not in the registry.
                  </Text>
                </View>
              )}

              {/* Action Buttons */}
              {matchedVehicle ? (
                <View style={{ gap: 10, marginTop: 6 }}>
                  <Button
                    mode={matchedVehicle.status === "Parked" ? "outlined" : "contained"}
                    icon="car-arrow-right"
                    buttonColor={matchedVehicle.status === "Parked" ? undefined : "#059669"}
                    textColor={matchedVehicle.status === "Parked" ? "#059669" : "#FFFFFF"}
                    loading={submitting && loggingAction === "entry"}
                    onPress={() => handleCommitLog(matchedVehicle, "entry")}
                    style={[
                      styles.modalActionBtn,
                      matchedVehicle.status === "Parked" ? { borderColor: "#059669" } : undefined,
                    ]}
                    contentStyle={{ paddingVertical: 6 }}
                  >
                    {matchedVehicle.status === "Parked" ? "RE-LOG AS PARKED (ENTRY)" : "LOG AS PARKED (ENTRY)"}
                  </Button>

                  <Button
                    mode={matchedVehicle.status === "Parked" ? "contained" : "outlined"}
                    icon="car-arrow-left"
                    buttonColor={matchedVehicle.status === "Parked" ? "#7C3AED" : undefined}
                    textColor={matchedVehicle.status === "Parked" ? "#FFFFFF" : "#7C3AED"}
                    loading={submitting && loggingAction === "exit"}
                    onPress={() => handleCommitLog(matchedVehicle, "exit")}
                    style={[
                      styles.modalActionBtn,
                      matchedVehicle.status !== "Parked" ? { borderColor: "#7C3AED" } : undefined,
                    ]}
                    contentStyle={{ paddingVertical: 6 }}
                  >
                    LOG AS EXITED (EXIT)
                  </Button>
                </View>
              ) : (
                <View style={{ gap: 10, marginTop: 6 }}>
                  <Button
                    mode="contained"
                    icon="plus-circle"
                    buttonColor="#16A34A"
                    onPress={handleNavigateToConfirm}
                    style={styles.modalActionBtn}
                    contentStyle={{ paddingVertical: 6 }}
                  >
                    Register Vehicle & Owner
                  </Button>
                  <Button
                    mode="contained-tonal"
                    icon="alert-octagon-outline"
                    onPress={() => {
                      setModalVisible(false);
                      navigation.navigate("Alerts", {
                        flaggedPlate: scannedPlate,
                        photoUri: scannedPhotoUri ?? undefined,
                      });
                    }}
                  >
                    Flag as Unregistered Alert
                  </Button>
                </View>
              )}
            </View>
          </Dialog.ScrollArea>

          <Dialog.Actions>
            <Button textColor="#64748B" onPress={handleDismissModal}>
              Cancel / Scan Next
            </Button>
          </Dialog.Actions>
        </Dialog>

        {/* Sample Plates Quick-Test Route Dialog */}
        <Dialog
          visible={sampleDialogVisible}
          onDismiss={() => setSampleDialogVisible(false)}
          style={styles.dialog}
        >
          <Dialog.Title style={styles.dialogTitle}>
            <View style={styles.dialogHeader}>
              <MaterialCommunityIcons name="tag-multiple-outline" size={24} color="#0267D2" />
              <Text variant="titleLarge" style={styles.dialogHeaderTitle}>
                Sample Plates Routing
              </Text>
            </View>
          </Dialog.Title>

          <Dialog.ScrollArea style={[styles.dialogScroll, { maxHeight: 460 }]}>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: 8, paddingBottom: 16 }}>
              <Text style={{ fontSize: 13, color: "#64748B", marginBottom: 10 }}>
                Select a sample Philippine plate to simulate OCR recognition and test the live gate routing flow:
              </Text>

              {/* Category Filter Chips */}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginBottom: 12 }}>
                {(
                  [
                    { key: "all", label: "All Formats" },
                    { key: "new", label: "New Series" },
                    { key: "old", label: "Old Series" },
                    { key: "temporary", label: "Temporary" },
                    { key: "ebike", label: "E-Bike" },
                  ] as const
                ).map((cat) => (
                  <Chip
                    key={cat.key}
                    selected={sampleCategory === cat.key}
                    onPress={() => setSampleCategory(cat.key)}
                    style={{
                      backgroundColor: sampleCategory === cat.key ? "#EFF6FF" : "#F1F5F9",
                      borderColor: sampleCategory === cat.key ? "#0267D2" : "transparent",
                      borderWidth: 1,
                    }}
                    textStyle={{
                      color: sampleCategory === cat.key ? "#0267D2" : "#475569",
                      fontSize: 12,
                      fontWeight: sampleCategory === cat.key ? "700" : "500",
                    }}
                  >
                    {cat.label}
                  </Chip>
                ))}
              </ScrollView>

              {/* Sample Plates List */}
              <View style={{ gap: 8 }}>
                {SAMPLE_PLATES.filter(
                  (item) => sampleCategory === "all" || item.category === sampleCategory
                ).map((item, idx) => (
                  <Button
                    key={`${item.plate}-${idx}`}
                    mode="outlined"
                    onPress={() => handleSelectSamplePlate(item)}
                    style={{
                      borderColor: item.statusHint === "registered" ? "#BFDBFE" : "#FED7AA",
                      borderRadius: 10,
                      backgroundColor: item.statusHint === "registered" ? "#F8FAFC" : "#FFFBEB",
                    }}
                    contentStyle={{
                      paddingVertical: 4,
                      justifyContent: "space-between",
                      flexDirection: "row-reverse",
                    }}
                  >
                    <View style={{ flex: 1, alignItems: "flex-start" }}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                        <Text style={{ fontWeight: "800", fontSize: 15, color: "#0F172A", letterSpacing: 0.5 }}>
                          {item.plate}
                        </Text>
                        <Chip
                          compact
                          textStyle={{
                            fontSize: 10,
                            fontWeight: "700",
                            color:
                              item.category === "ebike"
                                ? "#059669"
                                : item.category === "temporary"
                                ? "#D97706"
                                : item.category === "old"
                                ? "#7C3AED"
                                : "#0267D2",
                          }}
                          style={{
                            height: 22,
                            backgroundColor:
                              item.category === "ebike"
                                ? "#ECFDF5"
                                : item.category === "temporary"
                                ? "#FEF3C7"
                                : item.category === "old"
                                ? "#F5F3FF"
                                : "#EFF6FF",
                          }}
                        >
                          {item.categoryLabel}
                        </Chip>
                      </View>
                      <Text style={{ fontSize: 11, color: "#64748B", marginTop: 2 }}>
                        {item.formatDescription} · {item.vehicleTypeHint}
                      </Text>
                    </View>
                  </Button>
                ))}
              </View>
            </ScrollView>
          </Dialog.ScrollArea>

          <Dialog.Actions>
            <Button textColor="#64748B" onPress={() => setSampleDialogVisible(false)}>
              Close
            </Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000" },
  center: { flex: 1, justifyContent: "center", alignItems: "center", padding: 24, backgroundColor: "#F8FAFC" },
  topBar: {
    position: "absolute",
    top: 48,
    width: "100%",
    paddingHorizontal: 20,
    zIndex: 10,
  },
  topHeaderCard: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "rgba(11, 25, 44, 0.85)",
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 30,
    borderWidth: 1,
    borderColor: "rgba(2, 103, 210, 0.4)",
  },
  liveIndicator: {
    flexDirection: "row",
    alignItems: "center",
  },
  livePulse: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#00E5FF",
    marginRight: 8,
  },
  liveLabel: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 1,
  },
  modeChip: {
    backgroundColor: "rgba(255, 255, 255, 0.15)",
    height: 30,
  },
  activeChip: {
    backgroundColor: "rgba(2, 103, 210, 0.25)",
    borderColor: "#0267D2",
    borderWidth: 1,
  },
  // Mask & Targeting Overlay
  maskContainer: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 5,
  },
  maskTop: {
    flex: 1,
    backgroundColor: "rgba(11, 25, 44, 0.65)",
  },
  maskMiddleRow: {
    height: 190,
    flexDirection: "row",
  },
  maskSide: {
    flex: 1,
    backgroundColor: "rgba(11, 25, 44, 0.65)",
  },
  reticleContainer: {
    width: 300,
    height: 190,
    position: "relative",
    backgroundColor: "rgba(2, 103, 210, 0.04)",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(0, 229, 255, 0.2)",
    overflow: "hidden",
  },
  // Recognition Corners (HUD style)
  corner: {
    position: "absolute",
    width: 24,
    height: 24,
    borderColor: "#00E5FF",
  },
  topLeft: {
    top: 0,
    left: 0,
    borderTopWidth: 3.5,
    borderLeftWidth: 3.5,
    borderTopLeftRadius: 16,
  },
  topRight: {
    top: 0,
    right: 0,
    borderTopWidth: 3.5,
    borderRightWidth: 3.5,
    borderTopRightRadius: 16,
  },
  bottomLeft: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 3.5,
    borderLeftWidth: 3.5,
    borderBottomLeftRadius: 16,
  },
  bottomRight: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 3.5,
    borderRightWidth: 3.5,
    borderBottomRightRadius: 16,
  },
  centerCrosshair: {
    position: "absolute",
    top: "50%",
    left: "50%",
    width: 20,
    height: 20,
    transform: [{ translateX: -10 }, { translateY: -10 }],
    alignItems: "center",
    justifyContent: "center",
  },
  crosshairH: {
    position: "absolute",
    width: 14,
    height: 1.5,
    backgroundColor: "rgba(0, 229, 255, 0.5)",
  },
  crosshairV: {
    position: "absolute",
    width: 1.5,
    height: 14,
    backgroundColor: "rgba(0, 229, 255, 0.5)",
  },
  nodeDot: {
    position: "absolute",
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#00E5FF",
  },
  laserBeam: {
    position: "absolute",
    left: 0,
    right: 0,
    height: 20,
    justifyContent: "center",
  },
  laserLine: {
    height: 2,
    backgroundColor: "#00E5FF",
    shadowColor: "#00E5FF",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 8,
  },
  laserGlow: {
    position: "absolute",
    left: 0,
    right: 0,
    top: -4,
    bottom: -4,
    backgroundColor: "rgba(0, 229, 255, 0.15)",
  },
  maskBottom: {
    flex: 1.3,
    backgroundColor: "rgba(11, 25, 44, 0.65)",
    alignItems: "center",
    paddingTop: 24,
  },
  hudBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(11, 25, 44, 0.9)",
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(0, 229, 255, 0.3)",
  },
  hudText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 1.2,
  },
  hudSub: {
    color: "rgba(255, 255, 255, 0.6)",
    fontSize: 12,
    marginTop: 8,
  },
  controls: {
    position: "absolute",
    bottom: 36,
    width: "100%",
    alignItems: "center",
    paddingHorizontal: 24,
    zIndex: 10,
  },
  captureButton: {
    borderRadius: 28,
    elevation: 4,
    shadowColor: "#0267D2",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 10,
  },
  buttonContent: {
    paddingHorizontal: 28,
    paddingVertical: 8,
  },
  dialog: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    overflow: "hidden",
  },
  dialogTitle: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 4,
  },
  dialogHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  dialogHeaderTitle: {
    fontWeight: "800",
    color: "#0F172A",
  },
  dialogScroll: {
    maxHeight: 520,
    paddingHorizontal: 0,
  },
  dialogContent: {
    padding: 16,
    gap: 14,
  },
  modalPhoto: {
    width: "100%",
    height: 100,
    borderRadius: 12,
    backgroundColor: "#E2E8F0",
  },
  plateBanner: {
    backgroundColor: "#0F172A",
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 16,
    alignItems: "center",
  },
  plateBannerHeader: {
    width: "100%",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  plateBannerLabel: {
    color: "#94A3B8",
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 1.5,
  },
  plateBannerText: {
    color: "#00E5FF",
    fontSize: 26,
    fontWeight: "900",
    letterSpacing: 2,
    marginTop: 2,
  },
  editRow: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    marginTop: 6,
  },
  editInput: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    height: 38,
    fontSize: 16,
    fontWeight: "700",
  },
  vehicleDetailsCard: {
    backgroundColor: "#F8FAFC",
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    gap: 6,
  },
  detectedTypeCard: {
    backgroundColor: "#EFF6FF",
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: "#BFDBFE",
    gap: 6,
  },
  detailRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  detailLabel: {
    color: "#64748B",
    fontSize: 12,
    fontWeight: "600",
  },
  detailValue: {
    color: "#0F172A",
    fontSize: 13,
    fontWeight: "700",
  },
  unregisteredBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FEF2F2",
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: "#FECACA",
  },
  unregisteredText: {
    color: "#991B1B",
    fontSize: 13,
    flex: 1,
  },
  modalActionBtn: {
    borderRadius: 10,
  },
  errorOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(15, 23, 42, 0.94)",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
    zIndex: 20,
  },
  errorCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 24,
    alignItems: "center",
    width: "100%",
    maxWidth: 380,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.2,
    shadowRadius: 16,
    elevation: 10,
  },
  errorIconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#FEE2E2",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 16,
  },
  errorCardTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: "#0F172A",
    textAlign: "center",
    marginBottom: 8,
  },
  errorCardMessage: {
    fontSize: 13,
    color: "#64748B",
    textAlign: "center",
    lineHeight: 20,
    marginBottom: 20,
  },
  errorActionRow: {
    flexDirection: "row",
    gap: 12,
    width: "100%",
  },
  errorRetryButton: {
    flex: 1,
    borderRadius: 10,
  },
  errorManualButton: {
    flex: 1,
    borderRadius: 10,
    borderColor: "#0267D2",
  },
});


