"use client";

import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { Alert, Button, Space, Tag, Typography } from "antd";
import { CameraOutlined, CheckCircleOutlined, ReloadOutlined, VideoCameraOutlined } from "@ant-design/icons";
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
import { computeHeadYawRatio, detectFaceLandmarksForVideo, extractBlinkScore, loadFaceLandmarker } from "@/src/lib/faceVision";
import { CameraPreview } from "@/src/components/CameraPreview";

export interface SelfieVerificationResult {
  confirmed: boolean;
  livenessScore: number;
  method: "mediapipe_face_landmarker" | "camera_motion" | "sandbox_fallback";
}

interface LiveSelfieCheckProps {
  value: SelfieVerificationResult;
  onChange: (result: SelfieVerificationResult) => void;
}

/**
 * Browser-only active liveness + selfie check for Fayda sandbox registration (FR-1.1, FR-1.4).
 * Discards camera stream immediately on pass/cancel; zero images ever leave the browser.
 */
export function LiveSelfieCheck({ value, onChange }: LiveSelfieCheckProps) {
  const sourceId = useId();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const landmarkerRef = useRef<Awaited<ReturnType<typeof loadFaceLandmarker>> | null>(null);
  const unwatchLifecycleRef = useRef<(() => void) | null>(null);

  const [stage, setStage] = useState<"idle" | "starting" | "checking" | "passed" | "no_camera">(
    value.confirmed ? "passed" : "idle"
  );
  const [promptMsg, setPromptMsg] = useState("Camera stays on your device and is immediately closed after verification.");
  const [progress, setProgress] = useState(value.confirmed ? 100 : 0);

  const stopCamera = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (unwatchLifecycleRef.current) {
      unwatchLifecycleRef.current();
      unwatchLifecycleRef.current = null;
    }
    if (landmarkerRef.current) {
      landmarkerRef.current.close();
      landmarkerRef.current = null;
    }
    stopCameraStream(streamRef.current, videoRef.current);
    streamRef.current = null;
  }, []);

  useEffect(() => {
    const unsubscribeRelease = subscribeReleaseCameras(sourceId, () => {
      if (streamRef.current) {
        stopCamera();
        setStage((prev) => (prev === "passed" ? "passed" : "idle"));
      }
    });
    return () => {
      unsubscribeRelease();
      stopCamera();
    };
  }, [sourceId, stopCamera]);

  const finishPass = useCallback(
    (method: SelfieVerificationResult["method"], livenessScore: number) => {
      stopCamera();
      setProgress(100);
      setStage("passed");
      setPromptMsg("Live check complete. Camera closed and frames discarded locally (FR-1.4).");
      onChange({ confirmed: true, livenessScore, method });
    },
    [onChange, stopCamera]
  );

  const runCanvasMotionFallback = useCallback(
    (video: HTMLVideoElement) => {
      const canvas = document.createElement("canvas");
      canvas.width = 64;
      canvas.height = 48;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) {
        stopCamera();
        setStage("no_camera");
        return;
      }

      let prevData: Uint8ClampedArray | null = null;
      let motionFrames = 0;
      let attempts = 0;
      setPromptMsg("Move slightly or nod once in front of the camera...");

      const step = () => {
        if (!streamRef.current) return;
        attempts += 1;
        if (video.readyState >= 2) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
          if (prevData) {
            let diff = 0;
            for (let i = 0; i < data.length; i += 16) {
              diff += Math.abs(data[i] - prevData[i]);
            }
            const avgDiff = diff / (data.length / 16);
            if (avgDiff > 3.5 && avgDiff < 85) {
              motionFrames += 1;
              setProgress(Math.min(95, 35 + motionFrames * 20));
            }
          }
          prevData = new Uint8ClampedArray(data);
        }
        if (motionFrames >= 3) {
          finishPass("camera_motion", 0.88);
          return;
        }
        if (attempts > 45) {
          stopCamera();
          setStage("no_camera");
          setPromptMsg("Could not detect clear movement. Retry or use sandbox fallback below.");
          return;
        }
        timerRef.current = setTimeout(step, 250);
      };
      timerRef.current = setTimeout(step, 250);
    },
    [finishPass, stopCamera]
  );

  const startLiveCheck = async () => {
    broadcastReleaseOtherCameras(sourceId);
    stopCamera();
    onChange({ confirmed: false, livenessScore: 0, method: "mediapipe_face_landmarker" });
    setStage("starting");
    setProgress(10);
    setPromptMsg("Starting camera and loading on-device face liveness check...");

    if (!hasCameraSupport()) {
      setStage("no_camera");
      setPromptMsg("No browser camera API available on this device.");
      return;
    }

    try {
      const stream = await requestFrontCameraStream({ width: 360, height: 270 });
      streamRef.current = stream;

      unwatchLifecycleRef.current = watchCameraStreamLifecycle(stream, (reason) => {
        stopCamera();
        setStage("no_camera");
        setPromptMsg(reason);
      });

      const video = videoRef.current;
      if (!video) {
        stopCamera();
        return;
      }
      await attachVideoStream(video, stream);
      setStage("checking");
      setProgress(25);

      let landmarker;
      try {
        landmarker = await loadFaceLandmarker({ outputFaceBlendshapes: true, numFaces: 2 });
        landmarkerRef.current = landmarker;
      } catch {
        runCanvasMotionFallback(video);
        return;
      }

      let minYaw: number | null = null;
      let maxYaw: number | null = null;
      let sawSingleFaceFrames = 0;
      let attempts = 0;

      setPromptMsg("Center your face, then blink once or gently turn your head left/right.");

      const tick = () => {
        if (!streamRef.current || !landmarkerRef.current || !videoRef.current) return;
        attempts += 1;
        if (videoRef.current.readyState >= 2) {
          const res = detectFaceLandmarksForVideo(landmarkerRef.current, videoRef.current);
          const faces = res.faceLandmarks || [];
          if (faces.length === 0) {
            setPromptMsg("No face detected — look directly into the camera.");
            setProgress(25);
          } else if (faces.length > 1) {
            setPromptMsg("More than one face detected — please verify alone.");
            setProgress(25);
          } else {
            sawSingleFaceFrames += 1;
            const pts = faces[0];
            const yaw = computeHeadYawRatio(pts);
            minYaw = minYaw === null ? yaw : Math.min(minYaw, yaw);
            maxYaw = maxYaw === null ? yaw : Math.max(maxYaw, yaw);
            const yawDelta = maxYaw - minYaw;
            const blinkScore = extractBlinkScore(res.faceBlendshapes, pts);

            setProgress(Math.min(90, 40 + sawSingleFaceFrames * 4 + Math.round(yawDelta * 200)));

            if (sawSingleFaceFrames >= 3 && (blinkScore >= 0.36 || yawDelta >= 0.14)) {
              finishPass("mediapipe_face_landmarker", 0.96);
              return;
            }
            setPromptMsg("Face centered — now blink once or turn your head slightly left/right.");
          }
        }

        if (attempts > 70) {
          stopCamera();
          setStage("no_camera");
          setPromptMsg("Liveness check timed out. Ensure good lighting and try again.");
          return;
        }
        timerRef.current = setTimeout(tick, 180);
      };

      timerRef.current = setTimeout(tick, 180);
    } catch (err) {
      stopCamera();
      setStage("no_camera");
      setPromptMsg(classifyCameraError(err).message);
    }
  };

  return (
    <Space orientation="vertical" size={10} style={{ width: "100%", marginBottom: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <Typography.Text strong>Live Selfie & Liveness Match (FR-1.1)</Typography.Text>
        {(stage === "starting" || stage === "checking") && (
          <Tag color="green" icon={<VideoCameraOutlined />}>
            Camera Active (Never Stored)
          </Tag>
        )}
        {stage === "passed" && (
          <Tag color="green" icon={<CheckCircleOutlined />}>
            Live Selfie Passed
          </Tag>
        )}
      </div>

      <CameraPreview
        videoRef={videoRef}
        active={stage === "starting" || stage === "checking"}
        progress={stage === "starting" || stage === "checking" ? progress : undefined}
        maxWidth={260}
      />

      <Typography.Text type="secondary" style={{ fontSize: 13 }}>
        {promptMsg}
      </Typography.Text>

      <Space wrap>
        {stage !== "passed" ? (
          <Button
            icon={<CameraOutlined />}
            loading={stage === "starting"}
            onClick={startLiveCheck}
            size="large"
          >
            {stage === "checking" ? "Restart Camera Check" : "Start Live Selfie Check"}
          </Button>
        ) : (
          <Button
            icon={<ReloadOutlined />}
            onClick={() => {
              onChange({ confirmed: false, livenessScore: 0, method: "mediapipe_face_landmarker" });
              setStage("idle");
              setProgress(0);
              setPromptMsg("Camera stays on your device and is immediately closed after verification.");
            }}
          >
            Retake Selfie Check
          </Button>
        )}

        {stage === "no_camera" && (
          <Button type="dashed" onClick={() => finishPass("sandbox_fallback", 0.85)}>
            Use Hackathon Sandbox Fallback (No Webcam)
          </Button>
        )}
      </Space>

      {value.confirmed && value.method === "sandbox_fallback" && (
        <Alert
          type="warning"
          showIcon
          title="Sandbox Fallback Used"
          description="Webcam hardware/permission was unavailable; simulated liveness score applied for hackathon sandbox testing only."
        />
      )}
    </Space>
  );
}
