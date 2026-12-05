"use client";

import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { Alert, Button, Checkbox, Space, Tag, Typography } from "antd";
import {
  CheckCircleOutlined,
  DeleteOutlined,
  EyeInvisibleOutlined,
  ReloadOutlined,
  SafetyCertificateOutlined,
  StopOutlined,
  VideoCameraOutlined,
} from "@ant-design/icons";
import {
  attachVideoStream,
  broadcastReleaseOtherCameras,
  classifyCameraError,
  hasCameraSupport,
  requestFrontCameraStream,
  stopCameraStream,
  subscribeReleaseCameras,
  watchCameraStreamLifecycle,
} from "@/src/lib/camera";
import {
  buildEnrolledFaceTemplate,
  createFacePrivacyAnalyzer,
  euclideanDistance,
  type EnrolledFaceTemplate,
  type FacePrivacyAnalyzer,
  verifyFaceTemplate,
} from "@/src/lib/faceVision";
import {
  clearFaceTemplate,
  getEnrolledFaceTemplateMeta,
  getPrivacyGuardSettings,
  loadDecryptedFaceTemplate,
  saveEncryptedFaceTemplate,
  type EnrolledFaceTemplateMeta,
} from "@/src/lib/storage";
import { CameraPreview } from "@/src/components/CameraPreview";

const TEMPLATE_UPDATED_EVENT = "ehit:face-template-updated";
const REQUIRED_ENROLLMENT_SAMPLES = 5;

export function notifyFaceTemplateUpdated(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(TEMPLATE_UPDATED_EVENT));
  }
}

export type DecoyLockReason = "privacy_guard" | "manual_pin" | "quick_exit" | null;

interface PrivacyGuardMonitorProps {
  active: boolean;
  isLocked: boolean;
  lockReason: DecoyLockReason;
  onTriggerDecoy: (reason: string) => void;
  onRestoreFromDecoy: () => void;
}

/**
 * On-device Privacy Protection monitor.
 * Continuously enforces Conditions A-E locally inside the browser and handles
 * camera permission denial, disconnection, and mobile/PWA lifecycle events.
 */
export function PrivacyGuardMonitor({
  active,
  isLocked,
  lockReason,
  onTriggerDecoy,
  onRestoreFromDecoy,
}: PrivacyGuardMonitorProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const isLockedRef = useRef(isLocked);
  const lockReasonRef = useRef(lockReason);
  const onTriggerDecoyRef = useRef(onTriggerDecoy);
  const onRestoreFromDecoyRef = useRef(onRestoreFromDecoy);

  useEffect(() => {
    isLockedRef.current = isLocked;
  }, [isLocked]);

  useEffect(() => {
    lockReasonRef.current = lockReason;
  }, [lockReason]);

  useEffect(() => {
    onTriggerDecoyRef.current = onTriggerDecoy;
  }, [onTriggerDecoy]);

  useEffect(() => {
    onRestoreFromDecoyRef.current = onRestoreFromDecoy;
  }, [onRestoreFromDecoy]);

  const [cameraState, setCameraState] = useState<"off" | "starting" | "watching" | "unavailable">("off");

  useEffect(() => {
    if (!active) {
      return;
    }

    let disposed = false;
    let stream: MediaStream | null = null;
    let analyzer: FacePrivacyAnalyzer | null = null;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    let unwatchStream: (() => void) | null = null;
    let enrolledTemplate: EnrolledFaceTemplate | null = null;
    let restoreStreak = 0;
    let unverifiedStreak = 0;
    let startInFlight = false;

    const clearTimer = () => {
      if (timerId) {
        clearTimeout(timerId);
        timerId = null;
      }
    };

    const releaseMonitorHardware = () => {
      clearTimer();
      if (unwatchStream) {
        unwatchStream();
        unwatchStream = null;
      }
      if (analyzer) {
        analyzer.close();
        analyzer = null;
      }
      stopCameraStream(stream, videoRef.current);
      stream = null;
    };

    const reloadTemplate = async () => {
      enrolledTemplate = await loadDecryptedFaceTemplate();
    };

    const triggerUnavailableDecoy = (reason: string) => {
      releaseMonitorHardware();
      if (!disposed) {
        setCameraState("unavailable");
        onTriggerDecoyRef.current(reason);
      }
    };

    const scheduleNextTick = () => {
      if (disposed) return;
      const pg = getPrivacyGuardSettings();
      const interval = isLockedRef.current ? (pg.lowFps ? 900 : 500) : pg.lowFps ? 900 : 350;
      clearTimer();
      timerId = setTimeout(runTick, interval);
    };

    const runTick = async () => {
      if (disposed) return;

      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        triggerUnavailableDecoy("Application backgrounded — screen protected.");
        return;
      }

      // If locked manually via Disguised Mode / PIN test, pause monitoring until unlocked via PIN.
      if (isLockedRef.current && lockReasonRef.current !== "privacy_guard") {
        scheduleNextTick();
        return;
      }

      const video = videoRef.current;
      if (!video || !analyzer || !stream) {
        triggerUnavailableDecoy("Verification camera unavailable — screen protected.");
        return;
      }

      if (video.readyState < 2 || !video.videoWidth) {
        scheduleNextTick();
        return;
      }

      const shouldComputeDescriptor = Boolean(enrolledTemplate);

      try {
        const analysis = await analyzer.analyzeFrame(video, {
          computeDescriptor: shouldComputeDescriptor,
        });

        if (disposed) return;

        if (!isLockedRef.current) {
          // Condition B: Face disappears
          if (analysis.faceCount === 0) {
            restoreStreak = 0;
            onTriggerDecoyRef.current("No face visible — screen protected.");
            scheduleNextTick();
            return;
          }

          // Condition C: Another person appears
          if (analysis.faceCount > 1) {
            restoreStreak = 0;
            onTriggerDecoyRef.current("Multiple faces detected — screen protected.");
            scheduleNextTick();
            return;
          }

          // Condition A: Authorized user turns away
          if (analysis.headPose?.isTurnedAway) {
            restoreStreak = 0;
            onTriggerDecoyRef.current("User turned away — screen protected.");
            scheduleNextTick();
            return;
          }

          // Condition D: Unauthorized person (or unverified identity when template exists)
          if (enrolledTemplate) {
            const match = verifyFaceTemplate(enrolledTemplate, analysis, "monitor");
            if (!match) {
              unverifiedStreak += 1;
              if (unverifiedStreak >= 2) {
                unverifiedStreak = 0;
                restoreStreak = 0;
                onTriggerDecoyRef.current("Identity could not be verified — screen protected.");
                scheduleNextTick();
                return;
              }
            } else if (!match.matched) {
              unverifiedStreak = 0;
              restoreStreak = 0;
              onTriggerDecoyRef.current("Unauthorized viewer — screen protected.");
              scheduleNextTick();
              return;
            } else {
              unverifiedStreak = 0;
            }
          }
        } else if (lockReasonRef.current === "privacy_guard") {
          // Condition E: Authorized user returns, verified, facing screen
          const singleFrontalFace =
            analysis.faceCount === 1 && Boolean(analysis.headPose?.isFacingScreen);

          if (!singleFrontalFace) {
            restoreStreak = 0;
          } else if (enrolledTemplate) {
            const match = verifyFaceTemplate(enrolledTemplate, analysis, "restore");
            if (match?.matched && (match.method === "128d" || enrolledTemplate.algorithm === "mediapipe_3d_geometry")) {
              restoreStreak += 1;
              if (restoreStreak >= 2) {
                restoreStreak = 0;
                onRestoreFromDecoyRef.current();
              }
            } else {
              restoreStreak = 0;
            }
          } else {
            restoreStreak += 1;
            if (restoreStreak >= 2) {
              restoreStreak = 0;
              onRestoreFromDecoyRef.current();
            }
          }
        }
      } catch {
        triggerUnavailableDecoy("Verification error — screen protected.");
        return;
      }

      scheduleNextTick();
    };

    const startMonitor = async () => {
      if (disposed || startInFlight) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        triggerUnavailableDecoy("Application backgrounded — screen protected.");
        return;
      }
      if (!hasCameraSupport()) {
        triggerUnavailableDecoy("Camera API unavailable — screen protected.");
        return;
      }

      startInFlight = true;
      releaseMonitorHardware();
      if (!disposed) setCameraState("starting");

      try {
        await reloadTemplate();
        const nextStream = await requestFrontCameraStream({ width: 640, height: 480 });
        if (disposed) {
          stopCameraStream(nextStream);
          return;
        }
        stream = nextStream;

        unwatchStream = watchCameraStreamLifecycle(nextStream, (reason) => {
          triggerUnavailableDecoy(reason);
        });

        if (videoRef.current) {
          await attachVideoStream(videoRef.current, nextStream);
        }

        const nextAnalyzer = await createFacePrivacyAnalyzer();
        if (disposed) {
          nextAnalyzer.close();
          releaseMonitorHardware();
          return;
        }
        analyzer = nextAnalyzer;
        restoreStreak = 0;
        unverifiedStreak = 0;
        setCameraState("watching");
        scheduleNextTick();
      } catch (err) {
        const info = classifyCameraError(err);
        triggerUnavailableDecoy(info.message);
      } finally {
        startInFlight = false;
      }
    };

    const handleVisibilityChange = () => {
      if (disposed) return;
      if (document.visibilityState === "hidden") {
        triggerUnavailableDecoy("Application moved to background — screen protected.");
      } else if (document.visibilityState === "visible") {
        // Keep decoy active until Condition E verifies the returning user.
        if (lockReasonRef.current === "privacy_guard" || !isLockedRef.current) {
          startMonitor();
        }
      }
    };

    const handlePageHide = () => {
      if (!disposed) {
        triggerUnavailableDecoy("Page hidden — screen protected.");
      }
    };

    const handlePageShow = () => {
      if (!disposed && document.visibilityState === "visible" && !stream) {
        startMonitor();
      }
    };

    const handleTemplateUpdated = () => {
      reloadTemplate().catch(() => { });
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("pageshow", handlePageShow);
    window.addEventListener(TEMPLATE_UPDATED_EVENT, handleTemplateUpdated);

    startMonitor();

    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("pageshow", handlePageShow);
      window.removeEventListener(TEMPLATE_UPDATED_EVENT, handleTemplateUpdated);
      releaseMonitorHardware();
    };
  }, [active]);

  if (!active) return null;

  return (
    <div style={{ maxWidth: 880, margin: "8px auto 0", padding: "0 14px" }}>
      {/* Use 1x1 opacity:0 rather than display:none so iOS Safari and Android PWA keep decoding frames */}
      <video
        ref={videoRef}
        muted
        playsInline
        autoPlay
        aria-hidden="true"
        style={{
          position: "fixed",
          width: 1,
          height: 1,
          opacity: 0,
          pointerEvents: "none",
          bottom: 0,
          right: 0,
        }}
      />
      {!isLocked && (
        <Space wrap size={8} align="center">
          <Tag
            icon={<VideoCameraOutlined />}
            color={cameraState === "watching" ? "green" : cameraState === "unavailable" ? "orange" : "default"}
          >
            {cameraState === "watching"
              ? "Privacy Protection Active (On-Device)"
              : cameraState === "starting"
                ? "Starting Privacy Protection..."
                : "Camera Unavailable — Screen Protected"}
          </Tag>
          <Button
            size="small"
            icon={<EyeInvisibleOutlined />}
            onClick={() => onTriggerDecoy("Hidden manually.")}
          >
            Hide Screen Now
          </Button>
        </Space>
      )}
    </div>
  );
}

interface PrivacyGuardEnrollmentProps {
  mode?: "registration" | "settings";
  onEnrolled?: (meta: EnrolledFaceTemplateMeta) => void;
  onDeleted?: () => void;
}

/**
 * Multi-sample local face enrollment component reused in Registration and Settings.
 * Reuses shared camera access/preview and stores an AES-GCM encrypted descriptor locally.
 */
export function PrivacyGuardEnrollment({
  mode = "settings",
  onEnrolled,
  onDeleted,
}: PrivacyGuardEnrollmentProps) {
  const sourceId = useId();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const analyzerRef = useRef<FacePrivacyAnalyzer | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unwatchLifecycleRef = useRef<(() => void) | null>(null);

  const [meta, setMeta] = useState<EnrolledFaceTemplateMeta>({ enrolled: false });
  const [biometricConsent, setBiometricConsent] = useState(false);
  const [stage, setStage] = useState<"idle" | "starting" | "capturing" | "enrolled" | "error">("idle");
  const [progress, setProgress] = useState(0);
  const [faceAligned, setFaceAligned] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const stopEnrollmentCamera = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (unwatchLifecycleRef.current) {
      unwatchLifecycleRef.current();
      unwatchLifecycleRef.current = null;
    }
    if (analyzerRef.current) {
      analyzerRef.current.close();
      analyzerRef.current = null;
    }
    stopCameraStream(streamRef.current, videoRef.current);
    streamRef.current = null;
    setFaceAligned(false);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      const currentMeta = getEnrolledFaceTemplateMeta();
      setMeta(currentMeta);
      if (currentMeta.enrolled) {
        setStage("enrolled");
        setBiometricConsent(true);
      }
    });

    const unsubRelease = subscribeReleaseCameras(sourceId, () => {
      if (streamRef.current) {
        stopEnrollmentCamera();
        setStage(getEnrolledFaceTemplateMeta().enrolled ? "enrolled" : "idle");
        setStatusMsg("Camera paused because another camera check was started.");
      }
    });

    const handleVis = () => {
      if (document.visibilityState === "hidden" && streamRef.current) {
        stopEnrollmentCamera();
        setStage(getEnrolledFaceTemplateMeta().enrolled ? "enrolled" : "idle");
        setStatusMsg("Enrollment cancelled because the app moved to the background.");
      }
    };
    document.addEventListener("visibilitychange", handleVis);

    return () => {
      active = false;
      unsubRelease();
      document.removeEventListener("visibilitychange", handleVis);
      stopEnrollmentCamera();
    };
  }, [sourceId, stopEnrollmentCamera]);

  const startEnrollment = async () => {
    if (!biometricConsent) {
      setErrorMsg("Please accept the on-device biometric processing consent first.");
      return;
    }

    broadcastReleaseOtherCameras(sourceId);
    stopEnrollmentCamera();
    setErrorMsg(null);
    setProgress(5);
    setStage("starting");
    setStatusMsg("Requesting front camera permission and loading local face recognition models...");

    if (!hasCameraSupport()) {
      setStage("error");
      setErrorMsg("No browser camera API is available on this device.");
      return;
    }

    try {
      const stream = await requestFrontCameraStream({ width: 480, height: 360 });
      streamRef.current = stream;

      unwatchLifecycleRef.current = watchCameraStreamLifecycle(stream, (reason) => {
        stopEnrollmentCamera();
        setStage("error");
        setErrorMsg(reason);
      });

      if (videoRef.current) {
        await attachVideoStream(videoRef.current, stream);
      }

      const analyzer = await createFacePrivacyAnalyzer();
      if (!streamRef.current) {
        analyzer.close();
        return;
      }
      analyzerRef.current = analyzer;
      setStage("capturing");
      setProgress(15);
      setStatusMsg("Position your face inside the oval guide and look straight at the camera.");

      const samples128: number[][] = [];
      const geometrySamples: number[][] = [];
      let lastSampleAt = 0;
      let attempts = 0;
      const consentAcceptedAt = new Date().toISOString();

      const step = async () => {
        if (!streamRef.current || !analyzerRef.current || !videoRef.current) return;
        attempts += 1;

        if (attempts > 120) {
          stopEnrollmentCamera();
          setStage("error");
          setErrorMsg("Enrollment timed out. Ensure good lighting, remove obstructions, and try again.");
          return;
        }

        try {
          const now = Date.now();
          const analysis = await analyzerRef.current.analyzeFrame(videoRef.current, {
            computeDescriptor: now - lastSampleAt >= 320,
          });

          if (!streamRef.current) return;

          if (analysis.faceCount === 0) {
            setFaceAligned(false);
            setStatusMsg("No face detected — position your face in front of the camera.");
          } else if (analysis.faceCount > 1) {
            setFaceAligned(false);
            setStatusMsg("Multiple faces detected — please make sure only you are in frame.");
          } else if (analysis.faceCoverageRatio < 0.18) {
            setFaceAligned(false);
            setStatusMsg("Move slightly closer so your face fills the guide.");
          } else if (!analysis.isCentered) {
            setFaceAligned(false);
            setStatusMsg("Center your face inside the oval guide.");
          } else if (!analysis.headPose?.isFacingScreen) {
            setFaceAligned(false);
            setStatusMsg("Look straight at the screen without turning your head.");
          } else {
            setFaceAligned(true);
            if (now - lastSampleAt >= 320 && analysis.descriptor128) {
              // Consistency guard so an unrelated face swap mid-capture is rejected
              if (samples128.length > 0) {
                const dist = euclideanDistance(analysis.descriptor128, samples128[0]);
                if (dist > 0.44) {
                  setStatusMsg("Face shifted too much — hold steady and look at the camera.");
                  timerRef.current = setTimeout(step, 200);
                  return;
                }
              }

              samples128.push(analysis.descriptor128);
              if (analysis.geometryVector) {
                geometrySamples.push(analysis.geometryVector);
              }
              lastSampleAt = now;

              const count = Math.max(samples128.length, geometrySamples.length);
              setProgress(Math.min(95, 20 + Math.round((count / REQUIRED_ENROLLMENT_SAMPLES) * 75)));
              setStatusMsg(`Hold steady — captured sample ${count} of ${REQUIRED_ENROLLMENT_SAMPLES}...`);

              if (count >= REQUIRED_ENROLLMENT_SAMPLES) {
                const template = buildEnrolledFaceTemplate({
                  samples128,
                  geometrySamples,
                  consentAcceptedAt,
                });
                await saveEncryptedFaceTemplate(template);
                stopEnrollmentCamera();
                notifyFaceTemplateUpdated();
                const updatedMeta = getEnrolledFaceTemplateMeta();
                setMeta(updatedMeta);
                setProgress(100);
                setStage("enrolled");
                setStatusMsg(
                  `Face enrolled (${template.sampleCount} samples). Encrypted template saved locally on this device only.`
                );
                onEnrolled?.(updatedMeta);
                return;
              }
            }
          }
        } catch {
          setStatusMsg("Adjust lighting and keep your face steady...");
        }

        timerRef.current = setTimeout(step, 200);
      };

      timerRef.current = setTimeout(step, 220);
    } catch (err) {
      stopEnrollmentCamera();
      setStage("error");
      setErrorMsg(classifyCameraError(err).message);
    }
  };

  const handleDeleteTemplate = () => {
    stopEnrollmentCamera();
    clearFaceTemplate({ disableGuard: true });
    notifyFaceTemplateUpdated();
    setMeta({ enrolled: false });
    setStage("idle");
    setProgress(0);
    setErrorMsg(null);
    setStatusMsg("Enrolled facial template deleted from this device.");
    onDeleted?.();
  };

  const isCameraOpen = stage === "starting" || stage === "capturing";

  return (
    <Space orientation="vertical" size={10} style={{ width: "100%" }}>
      <Alert
        type="info"
        showIcon
        icon={<SafetyCertificateOutlined />}
        title="On-Device Biometric Privacy"
        description={
          "Camera frames are processed locally on your device using MediaPipe facial landmarks and a local facial recognition model. " +
          "No video recordings or facial photographs are saved or uploaded. Only an encrypted mathematical facial descriptor is stored in this browser."
        }
      />

      {meta.enrolled && (
        <Tag color="green" icon={<CheckCircleOutlined />} style={{ width: "fit-content" }}>
          Face Template Enrolled ({meta.sampleCount ?? 1} samples · Encrypted Locally)
        </Tag>
      )}

      {!meta.enrolled && (
        <Checkbox
          checked={biometricConsent}
          onChange={(e) => {
            setBiometricConsent(e.target.checked);
            if (e.target.checked) setErrorMsg(null);
          }}
        >
          I consent to local on-device biometric processing to create and store an encrypted facial descriptor on this device only.
        </Checkbox>
      )}

      <CameraPreview
        videoRef={videoRef}
        active={isCameraOpen}
        showFramingGuide
        faceAligned={faceAligned}
        statusLabel={stage === "starting" ? "Starting Camera" : "Enrollment Preview"}
        statusColor={faceAligned ? "green" : "blue"}
        progress={isCameraOpen ? progress : undefined}
        maxWidth={300}
      />

      {statusMsg && (
        <Typography.Text type="secondary" style={{ fontSize: 13 }}>
          {statusMsg}
        </Typography.Text>
      )}

      {errorMsg && <Alert type="error" showIcon title={errorMsg} />}

      <Space wrap>
        {!isCameraOpen ? (
          <Button
            type={meta.enrolled ? "default" : "primary"}
            icon={meta.enrolled ? <ReloadOutlined /> : <SafetyCertificateOutlined />}
            onClick={startEnrollment}
            disabled={!meta.enrolled && !biometricConsent}
          >
            {meta.enrolled
              ? mode === "registration"
                ? "Re-capture Face Samples"
                : "Re-enroll Face"
              : "Capture & Enroll Face"}
          </Button>
        ) : (
          <Button
            icon={<StopOutlined />}
            onClick={() => {
              stopEnrollmentCamera();
              setStage(meta.enrolled ? "enrolled" : "idle");
              setStatusMsg("Enrollment paused. Camera closed.");
            }}
          >
            Cancel Capture
          </Button>
        )}

        {meta.enrolled && !isCameraOpen && (
          <Button danger icon={<DeleteOutlined />} onClick={handleDeleteTemplate}>
            Delete Facial Template
          </Button>
        )}
      </Space>
    </Space>
  );
}
