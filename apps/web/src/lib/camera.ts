"use client";

export type CameraPermissionState = "granted" | "denied" | "prompt" | "unsupported" | "unknown";

const PERMISSION_EVENT = "ehit:camera-permission-changed";
const RELEASE_CAMERAS_EVENT = "ehit:release-cameras";

let lastObservedPermission: CameraPermissionState | null = null;

export function hasCameraSupport(): boolean {
  return (
    typeof navigator !== "undefined" &&
    typeof navigator.mediaDevices !== "undefined" &&
    typeof navigator.mediaDevices.getUserMedia === "function"
  );
}

function emitPermissionChange(state: CameraPermissionState): void {
  lastObservedPermission = state;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent<CameraPermissionState>(PERMISSION_EVENT, { detail: state }));
  }
}

/**
 * Broadcast a camera release request so sibling camera previews (e.g., selfie liveness
 * vs. privacy enrollment) never contend for the same front-facing mobile camera.
 */
export function broadcastReleaseOtherCameras(sourceId: string): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent<{ sourceId: string }>(RELEASE_CAMERAS_EVENT, { detail: { sourceId } }));
  }
}

export function subscribeReleaseCameras(sourceId: string, onRelease: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (event: Event) => {
    const custom = event as CustomEvent<{ sourceId?: string }>;
    if (custom.detail?.sourceId !== sourceId) {
      onRelease();
    }
  };
  window.addEventListener(RELEASE_CAMERAS_EVENT, handler);
  return () => window.removeEventListener(RELEASE_CAMERAS_EVENT, handler);
}

export async function queryCameraPermission(): Promise<CameraPermissionState> {
  if (!hasCameraSupport()) return "unsupported";
  if (typeof navigator.permissions?.query === "function") {
    try {
      const status = await navigator.permissions.query({ name: "camera" as PermissionName });
      const state = status.state as CameraPermissionState;
      lastObservedPermission = state;
      return state;
    } catch {
      // iOS Safari and some WebViews throw TypeError for "camera" permission queries.
    }
  }
  return lastObservedPermission ?? "prompt";
}

export function subscribeCameraPermission(onChange: (state: CameraPermissionState) => void): () => void {
  if (typeof window === "undefined") return () => {};

  let permissionStatus: PermissionStatus | null = null;
  let active = true;

  const customHandler = (event: Event) => {
    const custom = event as CustomEvent<CameraPermissionState>;
    if (active && custom.detail) {
      onChange(custom.detail);
    }
  };
  window.addEventListener(PERMISSION_EVENT, customHandler);

  if (typeof navigator.permissions?.query === "function") {
    navigator.permissions
      .query({ name: "camera" as PermissionName })
      .then((status) => {
        if (!active) return;
        permissionStatus = status;
        onChange(status.state as CameraPermissionState);
        status.onchange = () => {
          if (active) {
            const next = status.state as CameraPermissionState;
            lastObservedPermission = next;
            onChange(next);
          }
        };
      })
      .catch(() => {
        if (active) onChange(lastObservedPermission ?? (hasCameraSupport() ? "prompt" : "unsupported"));
      });
  }

  return () => {
    active = false;
    window.removeEventListener(PERMISSION_EVENT, customHandler);
    if (permissionStatus) {
      permissionStatus.onchange = null;
    }
  };
}

export async function requestFrontCameraStream(options?: {
  width?: number;
  height?: number;
}): Promise<MediaStream> {
  if (!hasCameraSupport()) {
    emitPermissionChange("unsupported");
    throw new Error("No browser camera API is available on this device.");
  }

  const width = options?.width ?? 480;
  const height = options?.height ?? 360;

  const attempts: MediaStreamConstraints[] = [
    { video: { facingMode: { ideal: "user" }, width: { ideal: width }, height: { ideal: height } }, audio: false },
    { video: { facingMode: "user" }, audio: false },
    { video: true, audio: false },
  ];

  let lastError: unknown = null;
  for (let i = 0; i < attempts.length; i += 1) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia(attempts[i]);
      emitPermissionChange("granted");
      return stream;
    } catch (err) {
      lastError = err;
      const errName = err instanceof Error ? err.name : "";
      if (errName === "NotAllowedError" || errName === "PermissionDeniedError" || errName === "SecurityError") {
        emitPermissionChange("denied");
        throw err;
      }
      if (errName === "OverconstrainedError" || errName === "ConstraintNotSatisfiedError") {
        continue;
      }
      throw err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Unable to access camera.");
}

export async function attachVideoStream(video: HTMLVideoElement, stream: MediaStream): Promise<void> {
  video.muted = true;
  video.playsInline = true;
  video.autoplay = true;
  video.setAttribute("playsinline", "true");
  video.setAttribute("webkit-playsinline", "true");
  video.srcObject = stream;

  if (video.readyState < 1) {
    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        video.removeEventListener("loadedmetadata", done);
        resolve();
      };
      video.addEventListener("loadedmetadata", done);
      setTimeout(done, 2500);
    });
  }

  await video.play().catch(() => {
    // Some browsers auto-play once muted + playsInline; ignore abort during quick unmount.
  });
}

export function stopCameraStream(stream: MediaStream | null, video?: HTMLVideoElement | null): void {
  if (stream) {
    stream.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {
        // ignore stop errors on already ended tracks
      }
    });
  }
  if (video && video.srcObject) {
    video.srcObject = null;
  }
}

export function watchCameraStreamLifecycle(
  stream: MediaStream,
  onUnavailable: (reason: string) => void
): () => void {
  let active = true;
  let muteTimer: ReturnType<typeof setTimeout> | null = null;
  const tracks = stream.getVideoTracks();

  const notify = (reason: string) => {
    if (!active) return;
    active = false;
    onUnavailable(reason);
  };

  const handleEnded = () => {
    notify("Camera stream ended or was disconnected.");
  };

  const handleMute = (event: Event) => {
    const track = event.target as MediaStreamTrack | null;
    if (muteTimer) clearTimeout(muteTimer);
    muteTimer = setTimeout(() => {
      if (!active) return;
      if (!track || track.readyState === "ended" || track.muted) {
        notify("Camera feed was interrupted by the browser or device.");
      }
    }, 800);
  };

  const handleUnmute = () => {
    if (muteTimer) {
      clearTimeout(muteTimer);
      muteTimer = null;
    }
  };

  const handleDeviceChange = () => {
    const hasLiveTrack = stream.getVideoTracks().some((t) => t.readyState === "live");
    if (!hasLiveTrack) {
      notify("Camera device is no longer connected.");
    }
  };

  tracks.forEach((track) => {
    track.addEventListener("ended", handleEnded);
    track.addEventListener("mute", handleMute);
    track.addEventListener("unmute", handleUnmute);
  });

  if (typeof navigator !== "undefined" && navigator.mediaDevices?.addEventListener) {
    navigator.mediaDevices.addEventListener("devicechange", handleDeviceChange);
  }

  return () => {
    active = false;
    if (muteTimer) clearTimeout(muteTimer);
    tracks.forEach((track) => {
      track.removeEventListener("ended", handleEnded);
      track.removeEventListener("mute", handleMute);
      track.removeEventListener("unmute", handleUnmute);
    });
    if (typeof navigator !== "undefined" && navigator.mediaDevices?.removeEventListener) {
      navigator.mediaDevices.removeEventListener("devicechange", handleDeviceChange);
    }
  };
}

export function classifyCameraError(err: unknown): {
  denied: boolean;
  unavailable: boolean;
  message: string;
} {
  const name = err instanceof Error ? err.name : "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError" || name === "SecurityError") {
    return {
      denied: true,
      unavailable: true,
      message: "Camera permission was denied. Allow camera access in your browser or site settings to use this feature.",
    };
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return {
      denied: false,
      unavailable: true,
      message: "No front-facing camera was found on this device.",
    };
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return {
      denied: false,
      unavailable: true,
      message: "Camera is currently in use by another app or browser tab.",
    };
  }
  return {
    denied: false,
    unavailable: true,
    message: err instanceof Error ? err.message : "Camera access is currently unavailable.",
  };
}
