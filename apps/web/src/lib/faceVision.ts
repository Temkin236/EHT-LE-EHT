"use client";

import type { FaceLandmarker, NormalizedLandmark, Classifications } from "@mediapipe/tasks-vision";

const FACE_LANDMARKER_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

export async function loadFaceLandmarker(options?: {
  outputFaceBlendshapes?: boolean;
}): Promise<FaceLandmarker> {
  const { FilesetResolver, FaceLandmarker } = await import("@mediapipe/tasks-vision");
  const vision = await FilesetResolver.forVisionTasks("/mediapipe/wasm");
  return FaceLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath: FACE_LANDMARKER_MODEL_URL,
    },
    runningMode: "VIDEO",
    numFaces: 2,
    outputFaceBlendshapes: options?.outputFaceBlendshapes ?? false,
  });
}

export function computeHeadYawRatio(landmarks: NormalizedLandmark[]): number {
  const leftEye = landmarks[33];
  const rightEye = landmarks[263];
  const nose = landmarks[1];
  if (!leftEye || !rightEye || !nose) return 0;
  const eyeMid = (leftEye.x + rightEye.x) / 2;
  const eyeSpan = Math.abs(rightEye.x - leftEye.x) || 0.1;
  return (nose.x - eyeMid) / eyeSpan;
}

export function extractBlinkScore(
  faceBlendshapes: Classifications[] | undefined,
  landmarks: NormalizedLandmark[]
): number {
  const categories = faceBlendshapes?.[0]?.categories;
  if (categories?.length) {
    const left = categories.find((c) => c.categoryName === "eyeBlinkLeft")?.score ?? 0;
    const right = categories.find((c) => c.categoryName === "eyeBlinkRight")?.score ?? 0;
    return Math.max(left, right);
  }

  // Fallback blink/squint ratio from upper/lower eyelid landmarks (159, 145) relative to eye width
  const upper = landmarks[159];
  const lower = landmarks[145];
  const leftCorner = landmarks[33];
  const rightCorner = landmarks[133];
  if (!upper || !lower || !leftCorner || !rightCorner) return 0;
  const eyeW = Math.hypot(rightCorner.x - leftCorner.x, rightCorner.y - leftCorner.y) || 0.05;
  const aperture = Math.abs(lower.y - upper.y) / eyeW;
  return aperture < 0.14 ? 0.6 : 0;
}

