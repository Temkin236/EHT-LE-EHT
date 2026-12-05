"use client";

import React from "react";
import { Progress, Tag } from "antd";
import { VideoCameraOutlined } from "@ant-design/icons";

interface CameraPreviewProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  active: boolean;
  statusLabel?: string;
  statusColor?: string;
  showFramingGuide?: boolean;
  faceAligned?: boolean;
  progress?: number;
  maxWidth?: number;
}

/**
 * Shared responsive front-facing camera preview reused across selfie liveness
 * and face-based privacy protection enrollment.
 */
export function CameraPreview({
  videoRef,
  active,
  statusLabel,
  statusColor = "green",
  showFramingGuide = false,
  faceAligned = false,
  progress,
  maxWidth = 300,
}: CameraPreviewProps) {
  return (
    <div style={{ width: "100%", maxWidth, display: active ? "block" : "none" }}>
      <div
        style={{
          position: "relative",
          width: "100%",
          aspectRatio: "4 / 3",
          borderRadius: 14,
          overflow: "hidden",
          background: "#1F1D22",
          border: faceAligned ? "2px solid #3D6B5E" : "1px solid #D5CEC0",
        }}
      >
        <video
          ref={videoRef}
          muted
          playsInline
          autoPlay
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            transform: "scaleX(-1)",
            display: "block",
          }}
        />
        {showFramingGuide && (
          <div
            aria-hidden="true"
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              pointerEvents: "none",
            }}
          >
            <div
              style={{
                width: "54%",
                height: "74%",
                borderRadius: "50%",
                border: faceAligned ? "2px dashed #6EE7B7" : "2px dashed rgba(255,255,255,0.65)",
                boxShadow: "0 0 0 9999px rgba(18, 16, 20, 0.18)",
                transition: "border-color 180ms ease",
              }}
            />
          </div>
        )}
        {statusLabel && (
          <div style={{ position: "absolute", top: 8, left: 8, pointerEvents: "none" }}>
            <Tag color={statusColor} icon={<VideoCameraOutlined />} style={{ margin: 0 }}>
              {statusLabel}
            </Tag>
          </div>
        )}
      </div>
      {typeof progress === "number" && (
        <Progress percent={progress} size="small" strokeColor="#3D6B5E" style={{ marginTop: 8 }} />
      )}
    </div>
  );
}
