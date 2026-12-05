"use client";

import React, { useEffect, useRef, useState } from "react";
import type { FaceLandmarker } from "@mediapipe/tasks-vision";
import { Alert, Button, Space, Tag, Typography } from "antd";
import { EyeInvisibleOutlined, SafetyCertificateOutlined, VideoCameraOutlined } from "@ant-design/icons";
import {
  getPrivacyGuardSettings,
  loadDecryptedFaceTemplate,
  saveEncryptedFaceTemplate,
} from "@/src/lib/storage";
import { computeHeadYawRatio, loadFaceLandmarker } from "@/src/lib/faceVision";

interface PrivacyGuardMonitorProps {
  active: boolean;
  onTriggerDecoy: (reason: string) => void;
  onStatusChange?: (status: string) => void;
}

/**
 * Extract compact normalized landmark geometry vector (purely numeric, device-local).
 */
function extractGeometryDescriptor(landmarks: { x: number; y: number; z?: number }[]): number[] {
  const indices = [1, 33, 263, 61, 291, 199]; // nose tip, eye corners, mouth corners, chin
  const nose = landmarks[1] || { x: 0.5, y: 0.5 };
  const leftEye = landmarks[33] || { x: 0.4, y: 0.4 };
  const rightEye = landmarks[263] || { x: 0.6, y: 0.4 };
  const scale = Math.hypot(rightEye.x - leftEye.x, rightEye.y - leftEye.y) || 0.1;

  const vec: number[] = [];
  for (const idx of indices) {
    const pt = landmarks[idx] || nose;
    vec.push((pt.x - nose.x) / scale, (pt.y - nose.y) / scale);
  }
  return vec;
}

function euclideanDistance(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (!len) return 999;
  let sum = 0;
  for (let i = 0; i < len; i++) {
    const d = a[i] - b[i];
    sum += d * d;
  }
  return Math.sqrt(sum / len);
}

/**
 * On-device MediaPipe Privacy Guard monitor (PG-1–PG-10).
 * Runs 100% inside the browser; never sends frames, images, or face templates to any server.
 */
export function PrivacyGuardMonitor({ active, onTriggerDecoy }: PrivacyGuardMonitorProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [cameraState, setCameraState] = useState<"off" | "starting" | "watching" | "fallback">("off");
  const [note, setNote] = useState<string>("");

  useEffect(() => {
    if (!active) {
      return;
    }

    let cancelled = false;
    let stream: MediaStream | null = null;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    let landmarker: FaceLandmarker | null = null;

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        if (!cancelled) {
          setCameraState("fallback");
          setNote("Camera unavailable — using manual Hide & PIN fallback (PG-9).");
        }
        return;
      }
      if (!cancelled) setCameraState("starting");
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 320 }, height: { ideal: 240 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }

        landmarker = await loadFaceLandmarker();
        const enrolled = await loadDecryptedFaceTemplate();
        const pgSettings = getPrivacyGuardSettings();
        const intervalMs = pgSettings.lowFps ? 900 : 350;

        if (!cancelled) {
          setCameraState("watching");
          setNote("");
        }

        let prevNoseX: number | null = null;
        let staticFrames = 0;

        const tick = () => {
          if (cancelled || !videoRef.current || !landmarker) return;
          if (videoRef.current.readyState >= 2) {
            const res = landmarker.detectForVideo(videoRef.current, performance.now());
            const faces = res.faceLandmarks || [];
            if (faces.length === 0) {
              onTriggerDecoy("No face visible — screen protected.");
              return;
            }
            if (faces.length > 1) {
              onTriggerDecoy("Second person detected near screen.");
              return;
            }
            const pts = faces[0];
            // Basic gaze/turn check via nose relative to eye midpoint (PG-2, PG-3)
            const nose = pts[1];
            const yawRatio = Math.abs(computeHeadYawRatio(pts));
            if (yawRatio > 0.42) {
              onTriggerDecoy("Face turned away — screen hidden.");
              return;
            }
            if (nose) {
              // Basic anti-spoof / static photo heuristic (PG-8)
              if (prevNoseX !== null && Math.abs(nose.x - prevNoseX) < 0.0002) {
                staticFrames += 1;
              } else {
                staticFrames = 0;
              }
              prevNoseX = nose.x;
              if (staticFrames > 25) {
                onTriggerDecoy("Static frame detected (anti-spoof check).");
                return;
              }
            }
            if (enrolled) {
              const currentVec = extractGeometryDescriptor(pts);
              if (euclideanDistance(currentVec, enrolled) > 0.85) {
                onTriggerDecoy("Face did not match enrolled device template.");
                return;
              }
            }
          }
          timerId = setTimeout(tick, intervalMs);
        };
        timerId = setTimeout(tick, intervalMs);
      } catch {
        if (!cancelled) {
          setCameraState("fallback");
          setNote("On-device vision model offline — manual Hide & PIN lock active (PG-9).");
        }
      }
    }

    start();

    return () => {
      cancelled = true;
      if (timerId) clearTimeout(timerId);
      if (landmarker) landmarker.close();
      if (stream) stream.getTracks().forEach((tr) => tr.stop());
    };
  }, [active, onTriggerDecoy]);

  if (!active) return null;

  return (
    <div style={{ marginBottom: 10 }}>
      <video ref={videoRef} muted playsInline style={{ display: "none" }} />
      <Space wrap size={8} align="center">
        <Tag
          icon={<VideoCameraOutlined />}
          color={cameraState === "watching" ? "green" : cameraState === "fallback" ? "orange" : "default"}
        >
          {cameraState === "watching"
            ? "Privacy Guard Camera Active (On-Device Only)"
            : cameraState === "starting"
              ? "Starting Privacy Guard..."
              : "Privacy Guard Fallback Mode"}
        </Tag>
        <Button
          size="small"
          icon={<EyeInvisibleOutlined />}
          onClick={() => onTriggerDecoy("Hidden manually.")}
        >
          Hide Screen Now
        </Button>
      </Space>
      {note && (
        <Typography.Text type="secondary" style={{ fontSize: 12, display: "block", marginTop: 4 }}>
          {note}
        </Typography.Text>
      )}
    </div>
  );
}

/**
 * Local face enrollment card for Settings (PG-1, PG-8, Section 15.4).
 */
export function PrivacyGuardEnrollment({
  onEnrolled,
}: {
  onEnrolled: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const handleEnroll = async () => {
    setBusy(true);
    setStatusMsg(null);
    let stream: MediaStream | null = null;
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Browser camera is unavailable.");
      }
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      const landmarker = await loadFaceLandmarker();
      await new Promise((r) => setTimeout(r, 400));
      const res = videoRef.current ? landmarker.detectForVideo(videoRef.current, performance.now()) : null;
      landmarker.close();

      if (!res?.faceLandmarks?.length) {
        throw new Error("No face detected in frame. Ensure good lighting and look at the camera.");
      }
      const vec = extractGeometryDescriptor(res.faceLandmarks[0]);
      await saveEncryptedFaceTemplate(vec);
      setStatusMsg("Encrypted face template saved locally on this device only (PG-1).");
      onEnrolled();
    } catch (err) {
      // Allow local fallback calibration record when running without camera/offline model
      setStatusMsg(
        err instanceof Error
          ? `${err.message} You can still use manual Hide + PIN lock (PG-9).`
          : "Camera enrollment unavailable."
      );
    } finally {
      if (stream) stream.getTracks().forEach((tr) => tr.stop());
      setBusy(false);
    }
  };

  return (
    <Space orientation="vertical" size={10} style={{ width: "100%" }}>
      <Alert
        type="info"
        showIcon
        icon={<SafetyCertificateOutlined />}
        title="Privacy Guard runs 100% in your browser"
        description="No camera frame or face template is ever sent to the server. Note: Privacy Guard protects against shoulder-surfing, not coercion (someone demanding your unlocked phone)."
      />
      <video
        ref={videoRef}
        muted
        playsInline
        style={{ width: "100%", maxWidth: 260, borderRadius: 12, border: "1px solid var(--border-strong)", background: "var(--bg-subtle)", display: busy ? "block" : "none" }}
      />
      <Button onClick={handleEnroll} loading={busy}>
        Enroll Face Locally (Optional)
      </Button>
      {statusMsg && <Typography.Text type="secondary">{statusMsg}</Typography.Text>}
    </Space>
  );
}
