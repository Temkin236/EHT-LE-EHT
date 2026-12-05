"use client";

import type { Classifications, FaceLandmarker, NormalizedLandmark } from "@mediapipe/tasks-vision";
import type * as FaceApiTypes from "@vladmandic/face-api";

const LOCAL_FACE_LANDMARKER_MODEL_URL = "/mediapipe/models/face_landmarker.task";
const REMOTE_FACE_LANDMARKER_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
const LOCAL_FACEAPI_MODELS_URL = "/models";

export interface HeadPoseEstimate {
  yawDeg: number;
  pitchDeg: number;
  rollDeg: number;
  yawRatio: number;
  pitchRatio: number;
  isFacingScreen: boolean;
  isTurnedAway: boolean;
}

export interface EnrolledFaceTemplate {
  version: 2 | 3;
  algorithm: "face_recognition_net_128d" | "face_recognition_net_128d_aligned" | "mediapipe_3d_geometry";
  centroid: number[];
  samples: number[][];
  geometryCentroid?: number[];
  sampleCount: number;
  enrolledAt: string;
  consentAcceptedAt: string;
}

export interface FaceFrameAnalysis {
  faceCount: number;
  headPose: HeadPoseEstimate | null;
  descriptor128: number[] | null;
  geometryVector: number[] | null;
  faceCoverageRatio: number;
  isCentered: boolean;
  engine: "mediapipe+faceapi" | "faceapi_local";
}

export interface FaceMatchResult {
  matched: boolean;
  distance: number;
  threshold: number;
  method: "128d" | "geometry";
}

let faceApiModulePromise: Promise<typeof FaceApiTypes> | null = null;
let faceRecognitionLoadPromise: Promise<void> | null = null;
let faceApiFallbackLoadPromise: Promise<void> | null = null;

async function getFaceApi(): Promise<typeof FaceApiTypes> {
  if (!faceApiModulePromise) {
    faceApiModulePromise = import("@vladmandic/face-api").then(async (mod) => {
      try {
        const tf = (mod as unknown as { tf?: { setBackend?: (b: string) => Promise<boolean>; ready?: () => Promise<void> } }).tf;
        if (tf?.ready) {
          await tf.ready().catch(async () => {
            if (tf.setBackend) {
              await tf.setBackend("cpu");
              await tf.ready?.();
            }
          });
        }
      } catch {
        // face-api initializes default backend lazily if needed
      }
      return mod;
    });
  }
  return faceApiModulePromise;
}

export async function loadFaceRecognitionModel(): Promise<void> {
  if (!faceRecognitionLoadPromise) {
    faceRecognitionLoadPromise = (async () => {
      const faceapi = await getFaceApi();
      if (!faceapi.nets.faceRecognitionNet.isLoaded) {
        await faceapi.nets.faceRecognitionNet.loadFromUri(LOCAL_FACEAPI_MODELS_URL);
      }
    })().catch((err) => {
      faceRecognitionLoadPromise = null;
      throw err;
    });
  }
  return faceRecognitionLoadPromise;
}

async function loadLocalFaceApiDetectorModels(): Promise<void> {
  if (!faceApiFallbackLoadPromise) {
    faceApiFallbackLoadPromise = (async () => {
      const faceapi = await getFaceApi();
      await Promise.all([
        faceapi.nets.tinyFaceDetector.isLoaded
          ? Promise.resolve()
          : faceapi.nets.tinyFaceDetector.loadFromUri(LOCAL_FACEAPI_MODELS_URL),
        faceapi.nets.faceLandmark68Net.isLoaded
          ? Promise.resolve()
          : faceapi.nets.faceLandmark68Net.loadFromUri(LOCAL_FACEAPI_MODELS_URL),
        faceapi.nets.faceRecognitionNet.isLoaded
          ? Promise.resolve()
          : faceapi.nets.faceRecognitionNet.loadFromUri(LOCAL_FACEAPI_MODELS_URL),
      ]);
    })().catch((err) => {
      faceApiFallbackLoadPromise = null;
      throw err;
    });
  }
  return faceApiFallbackLoadPromise;
}

async function resolveFaceLandmarkerModelPath(): Promise<string> {
  try {
    const res = await fetch(LOCAL_FACE_LANDMARKER_MODEL_URL, {
      method: "HEAD",
      signal: AbortSignal.timeout(1500),
    });
    if (res.ok) return LOCAL_FACE_LANDMARKER_MODEL_URL;
  } catch {
    // local task file not bundled
  }
  const probe = await fetch(REMOTE_FACE_LANDMARKER_MODEL_URL, {
    method: "HEAD",
    signal: AbortSignal.timeout(2500),
  });
  if (!probe.ok) {
    throw new Error("Remote MediaPipe model unreachable");
  }
  return REMOTE_FACE_LANDMARKER_MODEL_URL;
}

let lastMediaPipeTimestamp = 0;

function withFilteredMediaPipeInfoLogs<T>(fn: () => T): T {
  const origError = console.error;
  console.error = (...args: unknown[]) => {
    const first = typeof args[0] === "string" ? args[0] : "";
    if (first.includes("INFO:") && (first.includes("TensorFlow Lite") || first.includes("XNNPACK"))) {
      console.info(...args);
      return;
    }
    origError.apply(console, args);
  };
  try {
    return fn();
  } finally {
    console.error = origError;
  }
}

async function withFilteredMediaPipeInfoLogsAsync<T>(fn: () => Promise<T>): Promise<T> {
  const origError = console.error;
  console.error = (...args: unknown[]) => {
    const first = typeof args[0] === "string" ? args[0] : "";
    if (first.includes("INFO:") && (first.includes("TensorFlow Lite") || first.includes("XNNPACK"))) {
      console.info(...args);
      return;
    }
    origError.apply(console, args);
  };
  try {
    return await fn();
  } finally {
    console.error = origError;
  }
}

export function detectFaceLandmarksForVideo(landmarker: FaceLandmarker, video: HTMLVideoElement) {
  const now = performance.now();
  const ts = now > lastMediaPipeTimestamp ? now : lastMediaPipeTimestamp + 0.1;
  lastMediaPipeTimestamp = ts;
  return withFilteredMediaPipeInfoLogs(() => landmarker.detectForVideo(video, ts));
}

export async function loadFaceLandmarker(options?: {
  outputFaceBlendshapes?: boolean;
  outputFacialTransformationMatrixes?: boolean;
  numFaces?: number;
}): Promise<FaceLandmarker> {
  const modelAssetPath = await resolveFaceLandmarkerModelPath();
  const { FilesetResolver, FaceLandmarker } = await import("@mediapipe/tasks-vision");
  const vision = await FilesetResolver.forVisionTasks("/mediapipe/wasm");
  return await Promise.race([
    withFilteredMediaPipeInfoLogsAsync(() =>
      FaceLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath,
        },
        runningMode: "VIDEO",
        numFaces: options?.numFaces ?? 4,
        outputFaceBlendshapes: options?.outputFaceBlendshapes ?? false,
        outputFacialTransformationMatrixes: options?.outputFacialTransformationMatrixes ?? false,
      })
    ),
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("MediaPipe FaceLandmarker timed out")), 5000)
    ),
  ]);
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

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function estimateHeadPoseFromMediaPipe(
  landmarks: NormalizedLandmark[],
  matrixData?: Float32Array | number[]
): HeadPoseEstimate {
  const leftEye = landmarks[33];
  const rightEye = landmarks[263];
  const nose = landmarks[1];
  const chin = landmarks[152];
  const forehead = landmarks[10];

  const eyeMidX = leftEye && rightEye ? (leftEye.x + rightEye.x) / 2 : 0.5;
  const eyeMidY = leftEye && rightEye ? (leftEye.y + rightEye.y) / 2 : 0.45;
  const eyeSpan = leftEye && rightEye ? Math.hypot(rightEye.x - leftEye.x, rightEye.y - leftEye.y) || 0.1 : 0.1;

  const yawRatio = nose ? (nose.x - eyeMidX) / eyeSpan : 0;
  const faceHeight = forehead && chin ? Math.hypot(chin.x - forehead.x, chin.y - forehead.y) || 0.2 : 0.2;
  const rawPitchRatio = nose ? (nose.y - eyeMidY) / faceHeight : 0.28;
  const pitchRatio = rawPitchRatio - 0.27;

  let yawDeg = yawRatio * 68;
  let pitchDeg = pitchRatio * 95;
  let rollDeg = leftEye && rightEye ? (Math.atan2(rightEye.y - leftEye.y, rightEye.x - leftEye.x) * 180) / Math.PI : 0;

  if (matrixData && matrixData.length >= 16) {
    const r02 = matrixData[8];
    const r10 = matrixData[1];
    const r11 = matrixData[5];
    const r12 = matrixData[9];
    const r22 = matrixData[10];
    const matrixPitch = (Math.asin(clamp(-r12, -1, 1)) * 180) / Math.PI;
    const matrixYaw = (Math.atan2(r02, r22) * 180) / Math.PI;
    const matrixRoll = (Math.atan2(r10, r11) * 180) / Math.PI;
    if (Number.isFinite(matrixYaw) && Number.isFinite(matrixPitch) && Number.isFinite(matrixRoll)) {
      yawDeg = matrixYaw;
      pitchDeg = matrixPitch;
      rollDeg = matrixRoll;
    }
  }

  const isTurnedAway =
    Math.abs(yawDeg) > 25 ||
    Math.abs(pitchDeg) > 24 ||
    Math.abs(yawRatio) > 0.36 ||
    pitchRatio > 0.24 ||
    pitchRatio < -0.22;

  const isFacingScreen =
    Math.abs(yawDeg) <= 20 &&
    Math.abs(pitchDeg) <= 19 &&
    Math.abs(yawRatio) <= 0.28 &&
    pitchRatio <= 0.17 &&
    pitchRatio >= -0.17;

  return {
    yawDeg,
    pitchDeg,
    rollDeg,
    yawRatio,
    pitchRatio,
    isFacingScreen,
    isTurnedAway,
  };
}

function estimateHeadPoseFrom68Landmarks(
  pts: { x: number; y: number }[]
): HeadPoseEstimate {
  const leftEye = pts[36] || { x: 0.4, y: 0.4 };
  const rightEye = pts[45] || { x: 0.6, y: 0.4 };
  const nose = pts[30] || { x: 0.5, y: 0.5 };
  const chin = pts[8] || { x: 0.5, y: 0.75 };
  const browMidY = ((pts[19]?.y ?? leftEye.y) + (pts[24]?.y ?? rightEye.y)) / 2;

  const eyeMidX = (leftEye.x + rightEye.x) / 2;
  const eyeMidY = (leftEye.y + rightEye.y) / 2;
  const eyeSpan = Math.hypot(rightEye.x - leftEye.x, rightEye.y - leftEye.y) || 0.1;
  const faceHeight = Math.hypot(chin.x - eyeMidX, chin.y - browMidY) || 0.2;

  const yawRatio = (nose.x - eyeMidX) / eyeSpan;
  const pitchRatio = (nose.y - eyeMidY) / faceHeight - 0.28;
  const yawDeg = yawRatio * 68;
  const pitchDeg = pitchRatio * 95;
  const rollDeg = (Math.atan2(rightEye.y - leftEye.y, rightEye.x - leftEye.x) * 180) / Math.PI;

  const isTurnedAway =
    Math.abs(yawDeg) > 25 || Math.abs(yawRatio) > 0.36 || pitchRatio > 0.24 || pitchRatio < -0.22;
  const isFacingScreen =
    Math.abs(yawDeg) <= 20 && Math.abs(yawRatio) <= 0.28 && pitchRatio <= 0.17 && pitchRatio >= -0.17;

  return {
    yawDeg,
    pitchDeg,
    rollDeg,
    yawRatio,
    pitchRatio,
    isFacingScreen,
    isTurnedAway,
  };
}

/**
 * Compact normalized 3D/2D landmark geometry vector (device-local secondary signal).
 */
export function extractGeometryDescriptor(landmarks: { x: number; y: number; z?: number }[]): number[] {
  const indices = [1, 4, 10, 33, 61, 133, 152, 199, 263, 291, 362, 454, 234];
  const nose = landmarks[1] || { x: 0.5, y: 0.5, z: 0 };
  const leftEye = landmarks[33] || { x: 0.4, y: 0.4, z: 0 };
  const rightEye = landmarks[263] || { x: 0.6, y: 0.4, z: 0 };
  const scale = Math.hypot(rightEye.x - leftEye.x, rightEye.y - leftEye.y) || 0.1;

  const vec: number[] = [];
  for (const idx of indices) {
    const pt = landmarks[idx] || nose;
    vec.push(
      (pt.x - nose.x) / scale,
      (pt.y - nose.y) / scale,
      ((pt.z ?? 0) - (nose.z ?? 0)) / scale
    );
  }
  return vec;
}

function l2Normalize(vec: number[] | Float32Array): number[] {
  let normSq = 0;
  for (let i = 0; i < vec.length; i += 1) {
    normSq += vec[i] * vec[i];
  }
  const norm = Math.sqrt(normSq) || 1;
  const out = new Array<number>(vec.length);
  for (let i = 0; i < vec.length; i += 1) {
    out[i] = vec[i] / norm;
  }
  return out;
}

export function euclideanDistance(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (!len) return 999;
  let sum = 0;
  for (let i = 0; i < len; i += 1) {
    const d = a[i] - b[i];
    sum += d * d;
  }
  return Math.sqrt(sum);
}

function geometryDistance(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (!len) return 999;
  let sum = 0;
  for (let i = 0; i < len; i += 1) {
    const d = a[i] - b[i];
    sum += d * d;
  }
  return Math.sqrt(sum / len);
}

function renderAlignedFaceCrop(
  video: HTMLVideoElement,
  landmarks: NormalizedLandmark[],
  canvas: HTMLCanvasElement
): { coverageRatio: number; isCentered: boolean } {
  const vw = video.videoWidth || 320;
  const vh = video.videoHeight || 240;

  let minX = 1;
  let maxX = 0;
  let minY = 1;
  let maxY = 0;
  for (let i = 0; i < landmarks.length; i += 1) {
    const pt = landmarks[i];
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
  }

  const faceW = Math.max(0.05, maxX - minX) * vw;
  const faceH = Math.max(0.05, maxY - minY) * vh;
  const centerX = ((minX + maxX) / 2) * vw;
  const centerY = ((minY + maxY) / 2) * vh;

  const leftEye = landmarks[33];
  const rightEye = landmarks[263];
  const angle =
    leftEye && rightEye
      ? Math.atan2((rightEye.y - leftEye.y) * vh, (rightEye.x - leftEye.x) * vw)
      : 0;

  const cropSize = Math.max(faceW, faceH) * 1.35;
  canvas.width = 150;
  canvas.height = 150;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.save();
    ctx.clearRect(0, 0, 150, 150);
    ctx.translate(75, 75);
    ctx.rotate(-angle);
    const scale = 150 / cropSize;
    ctx.scale(scale, scale);
    ctx.drawImage(video, -centerX, -centerY, vw, vh);
    ctx.restore();
  }

  const coverageRatio = Math.max(maxX - minX, maxY - minY);
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const isCentered = cx > 0.22 && cx < 0.78 && cy > 0.18 && cy < 0.82 && coverageRatio >= 0.18;

  return { coverageRatio, isCentered };
}

export interface FacePrivacyAnalyzer {
  engine: "mediapipe+faceapi" | "faceapi_local";
  analyzeFrame: (
    video: HTMLVideoElement,
    options?: { computeDescriptor?: boolean }
  ) => Promise<FaceFrameAnalysis>;
  close: () => void;
}

function renderGenerousFaceRoi(
  video: HTMLVideoElement,
  landmarks: NormalizedLandmark[],
  canvas: HTMLCanvasElement
): void {
  const vw = video.videoWidth || 640;
  const vh = video.videoHeight || 480;
  let minX = 1;
  let maxX = 0;
  let minY = 1;
  let maxY = 0;
  for (let i = 0; i < landmarks.length; i += 1) {
    const pt = landmarks[i];
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
  }
  const faceW = Math.max(0.05, maxX - minX) * vw;
  const faceH = Math.max(0.05, maxY - minY) * vh;
  const cx = ((minX + maxX) / 2) * vw;
  const cy = ((minY + maxY) / 2) * vh;
  const roiSize = Math.max(faceW, faceH) * 2.1;

  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, 256, 256);
  ctx.drawImage(
    video,
    cx - roiSize / 2,
    cy - roiSize / 2,
    roiSize,
    roiSize,
    0,
    0,
    256,
    256
  );
}

/**
 * Unified local face analysis engine combining MediaPipe FaceLandmarker (detection,
 * multi-face count, 478 landmarks, 3D head pose) and local faceRecognitionNet (128-D
 * face embedding with full 68-landmark alignment), with a 100% offline local face-api
 * fallback when MediaPipe model assets cannot be downloaded.
 */
export async function createFacePrivacyAnalyzer(): Promise<FacePrivacyAnalyzer> {
  const scratchCanvas = document.createElement("canvas");
  scratchCanvas.width = 256;
  scratchCanvas.height = 256;
  const roiCanvas = document.createElement("canvas");
  roiCanvas.width = 256;
  roiCanvas.height = 256;

  let landmarker: FaceLandmarker | null = null;
  let faceApiReady = false;

  try {
    const [lm] = await Promise.all([
      loadFaceLandmarker({
        numFaces: 4,
        outputFacialTransformationMatrixes: true,
        outputFaceBlendshapes: false,
      }),
      loadLocalFaceApiDetectorModels()
        .then(() => {
          faceApiReady = true;
        })
        .catch(() => {
          faceApiReady = false;
        }),
    ]);
    landmarker = lm;
  } catch {
    landmarker = null;
  }

  if (landmarker) {
    const activeLandmarker = landmarker;
    const faceapi = faceApiReady ? await getFaceApi() : null;
    const roiDetectorOptions = faceapi
      ? new faceapi.TinyFaceDetectorOptions({ inputSize: 256, scoreThreshold: 0.4 })
      : null;

    return {
      engine: "mediapipe+faceapi",
      async analyzeFrame(video, options) {
        if (video.readyState < 2 || !video.videoWidth) {
          return {
            faceCount: 0,
            headPose: null,
            descriptor128: null,
            geometryVector: null,
            faceCoverageRatio: 0,
            isCentered: false,
            engine: "mediapipe+faceapi",
          };
        }
        const res = detectFaceLandmarksForVideo(activeLandmarker, video);
        const faces = res.faceLandmarks || [];
        if (faces.length === 0) {
          return {
            faceCount: 0,
            headPose: null,
            descriptor128: null,
            geometryVector: null,
            faceCoverageRatio: 0,
            isCentered: false,
            engine: "mediapipe+faceapi",
          };
        }

        const primary = faces[0];
        const matrixData = res.facialTransformationMatrixes?.[0]?.data;
        const headPose = estimateHeadPoseFromMediaPipe(primary, matrixData);
        const { coverageRatio, isCentered } = renderAlignedFaceCrop(video, primary, scratchCanvas);
        const geometryVector = extractGeometryDescriptor(primary);

        let effectiveFaceCount = faces.length;
        let descriptor128: number[] | null = null;
        if (options?.computeDescriptor && faces.length === 1 && faceapi && roiDetectorOptions) {
          try {
            // Crop a generous 2.1x ROI around MediaPipe's face box so full 68-landmark alignment
            // sees crisp facial features regardless of camera distance.
            renderGenerousFaceRoi(video, primary, roiCanvas);
            const detections = await faceapi
              .detectAllFaces(roiCanvas, roiDetectorOptions)
              .withFaceLandmarks(false)
              .withFaceDescriptors();
            if (detections.length > 1) {
              effectiveFaceCount = detections.length;
            } else if (detections.length === 1 && detections[0].descriptor?.length === 128) {
              descriptor128 = Array.from(detections[0].descriptor);
            }
          } catch {
            descriptor128 = null;
          }
        }

        return {
          faceCount: effectiveFaceCount,
          headPose,
          descriptor128,
          geometryVector,
          faceCoverageRatio: coverageRatio,
          isCentered,
          engine: "mediapipe+faceapi",
        };
      },
      close() {
        activeLandmarker.close();
        landmarker = null;
      },
    };
  }

  // Offline / CDN-blocked fallback: 100% local TinyFaceDetector + Full 68-Landmarks + FaceRecognitionNet
  await loadLocalFaceApiDetectorModels();
  const faceapi = await getFaceApi();
  const detectorOptions = new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.45 });

  return {
    engine: "faceapi_local",
    async analyzeFrame(video, options) {
      if (video.readyState < 2 || !video.videoWidth) {
        return {
          faceCount: 0,
          headPose: null,
          descriptor128: null,
          geometryVector: null,
          faceCoverageRatio: 0,
          isCentered: false,
          engine: "faceapi_local",
        };
      }

      const task = faceapi.detectAllFaces(video, detectorOptions).withFaceLandmarks(false);
      const detections = options?.computeDescriptor ? await task.withFaceDescriptors() : await task;

      if (!detections.length) {
        return {
          faceCount: 0,
          headPose: null,
          descriptor128: null,
          geometryVector: null,
          faceCoverageRatio: 0,
          isCentered: false,
          engine: "faceapi_local",
        };
      }

      const first = detections[0];
      const vw = video.videoWidth || 320;
      const vh = video.videoHeight || 240;
      const box = first.detection.box;
      const normPts = first.landmarks.positions.map((p) => ({ x: p.x / vw, y: p.y / vh }));
      const headPose = estimateHeadPoseFrom68Landmarks(normPts);

      const cx = (box.x + box.width / 2) / vw;
      const cy = (box.y + box.height / 2) / vh;
      const coverageRatio = Math.max(box.width / vw, box.height / vh);
      const isCentered = cx > 0.22 && cx < 0.78 && cy > 0.18 && cy < 0.82 && coverageRatio >= 0.18;

      const rawDesc =
        options?.computeDescriptor && detections.length === 1 && "descriptor" in first
          ? (first as { descriptor: Float32Array }).descriptor
          : null;

      return {
        faceCount: detections.length,
        headPose,
        descriptor128: rawDesc ? Array.from(rawDesc) : null,
        geometryVector: null,
        faceCoverageRatio: coverageRatio,
        isCentered,
        engine: "faceapi_local",
      };
    },
    close() {
      // Shared face-api nets remain cached across sessions
    },
  };
}

export function buildEnrolledFaceTemplate(params: {
  samples128: number[][];
  geometrySamples: number[][];
  consentAcceptedAt: string;
}): EnrolledFaceTemplate {
  const use128 = params.samples128.length > 0;
  const source = use128 ? params.samples128 : params.geometrySamples;
  const dim = source[0]?.length ?? 0;
  const centroid = new Array<number>(dim).fill(0);

  for (const sample of source) {
    for (let i = 0; i < dim; i += 1) {
      centroid[i] += sample[i] ?? 0;
    }
  }
  for (let i = 0; i < dim; i += 1) {
    centroid[i] /= source.length || 1;
  }

  let geometryCentroid: number[] | undefined;
  if (params.geometrySamples.length > 0) {
    const gDim = params.geometrySamples[0].length;
    geometryCentroid = new Array<number>(gDim).fill(0);
    for (const g of params.geometrySamples) {
      for (let i = 0; i < gDim; i += 1) {
        geometryCentroid[i] += g[i] ?? 0;
      }
    }
    for (let i = 0; i < gDim; i += 1) {
      geometryCentroid[i] /= params.geometrySamples.length;
    }
  }

  return {
    version: 3,
    algorithm: use128 ? "face_recognition_net_128d_aligned" : "mediapipe_3d_geometry",
    centroid,
    samples: source,
    geometryCentroid,
    sampleCount: source.length,
    enrolledAt: new Date().toISOString(),
    consentAcceptedAt: params.consentAcceptedAt,
  };
}

export function verifyFaceTemplate(
  template: EnrolledFaceTemplate,
  analysis: FaceFrameAnalysis,
  mode: "monitor" | "restore"
): FaceMatchResult | null {
  const is128Template =
    template.algorithm === "face_recognition_net_128d_aligned" ||
    template.algorithm === "face_recognition_net_128d";

  if (is128Template) {
    if (!analysis.descriptor128) return null;

    // Support both v3 raw embeddings and legacy v2 L2-normalized embeddings
    const useNormalized = template.version === 2 || template.algorithm === "face_recognition_net_128d";
    const probe = useNormalized ? l2Normalize(analysis.descriptor128) : analysis.descriptor128;

    const centroidDist = euclideanDistance(probe, template.centroid);
    const minSampleDist =
      template.samples.length > 0
        ? Math.min(...template.samples.map((s) => euclideanDistance(probe, s)))
        : centroidDist;
    const effectiveDist = Math.min(centroidDist, minSampleDist * 1.03);

    const threshold = useNormalized
      ? mode === "restore"
        ? 0.32
        : 0.35
      : mode === "restore"
        ? 0.43
        : 0.46;

    // Require centroid closeness (not just one lucky sample) for strong rejection of lookalikes
    const strictDist = Math.max(centroidDist, effectiveDist);
    return {
      matched: strictDist <= threshold,
      distance: strictDist,
      threshold,
      method: "128d",
    };
  }

  if (analysis.geometryVector && (template.geometryCentroid || template.algorithm === "mediapipe_3d_geometry")) {
    const target = template.geometryCentroid ?? template.centroid;
    const dist = geometryDistance(analysis.geometryVector, target);
    const threshold = mode === "restore" ? 0.4 : 0.48;
    return {
      matched: dist <= threshold,
      distance: dist,
      threshold,
      method: "geometry",
    };
  }

  return null;
}
