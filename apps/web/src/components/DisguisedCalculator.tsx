"use client";

import React, { useState } from "react";
import { Button, Card, Space, Typography } from "antd";
import { LockOutlined } from "@ant-design/icons";

interface DisguisedCalculatorProps {
  secretPin: string;
  onUnlock: () => void;
  title?: string;
  mode?: "calculator" | "notes";
  onCrisisTap?: () => void;
}

const KEYS = [
  "7", "8", "9", "/",
  "4", "5", "6", "*",
  "1", "2", "3", "-",
  "C", "0", "=", "+",
];

function safeEval(expr: string): string {
  const cleaned = expr.replace(/[^0-9+\-*/.]/g, "");
  if (!cleaned) return "0";
  try {
    // Simple arithmetic parser using Function on strictly sanitized arithmetic tokens
    const result = Function(`"use strict"; return (${cleaned})`)();
    if (typeof result === "number" && Number.isFinite(result)) {
      return String(Math.round(result * 100000) / 100000);
    }
    return "0";
  } catch {
    return "Error";
  }
}

/**
 * Disguised mode & Privacy Guard decoy screen (UX-4, FR-10.2, PG-4, PG-5).
 * Entering the secret code + '=' unlocks the app; any wrong code behaves as a normal calculator.
 */
export function DisguisedCalculator({
  secretPin,
  onUnlock,
  mode = "calculator",
  onCrisisTap,
}: DisguisedCalculatorProps) {
  const [display, setDisplay] = useState("0");
  const [noteText, setNoteText] = useState("Grocery list:\n- Teff\n- Coffee\n- Berbere\n- Onions");
  const [pinEntry, setPinEntry] = useState("");

  if (mode === "notes") {
    return (
      <div
        style={{
          minHeight: "100vh",
          background: "#F7F5F0",
          padding: 20,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Card style={{ maxWidth: 420, width: "100%", borderRadius: 16 }}>
          <Space orientation="vertical" style={{ width: "100%" }} size={12}>
            <Typography.Title level={4} style={{ margin: 0 }}>
              Quick Notes
            </Typography.Title>
            <textarea
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              rows={7}
              style={{
                width: "100%",
                padding: 12,
                borderRadius: 10,
                border: "1px solid #E5DFD3",
                background: "#FCFBF8",
                fontSize: 15,
              }}
            />
            <Space style={{ width: "100%", justifyContent: "space-between" }}>
              <input
                type="password"
                placeholder="PIN"
                value={pinEntry}
                onChange={(e) => {
                  const next = e.target.value;
                  setPinEntry(next);
                  if (next === secretPin) {
                    setPinEntry("");
                    onUnlock();
                  }
                }}
                style={{
                  width: 110,
                  padding: "8px 10px",
                  borderRadius: 8,
                  border: "1px solid #E5DFD3",
                  background: "#FCFBF8",
                }}
              />
              {onCrisisTap && (
                <Button size="small" type="text" onClick={onCrisisTap}>
                  Help
                </Button>
              )}
            </Space>
          </Space>
        </Card>
      </div>
    );
  }

  const pressKey = (k: string) => {
    if (k === "C") {
      setDisplay("0");
      return;
    }
    if (k === "=") {
      if (display === secretPin) {
        setDisplay("0");
        onUnlock();
        return;
      }
      setDisplay(safeEval(display));
      return;
    }
    setDisplay((prev) => (prev === "0" || prev === "Error" ? k : prev + k));
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#F7F5F0",
        padding: 20,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Card
        style={{
          maxWidth: 360,
          width: "100%",
          borderRadius: 20,
          background: "#FCFBF8",
          borderColor: "#E5DFD3",
        }}
      >
        <Space orientation="vertical" size={14} style={{ width: "100%" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <Typography.Text type="secondary" style={{ fontSize: 13 }}>
              Standard Calculator
            </Typography.Text>
            {onCrisisTap && (
              <Button
                type="text"
                size="small"
                onClick={onCrisisTap}
                aria-label="Emergency help"
                style={{ color: "#5A5660", fontSize: 12 }}
              >
                SOS
              </Button>
            )}
          </div>

          <div
            data-testid="calculator-display"
            style={{
              background: "#EFEAE0",
              borderRadius: 12,
              padding: "16px 14px",
              textAlign: "right",
              fontSize: 28,
              fontWeight: 600,
              color: "#232126",
              overflowX: "auto",
            }}
          >
            {display}
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(4, 1fr)",
              gap: 10,
            }}
          >
            {KEYS.map((key) => (
              <Button
                key={key}
                size="large"
                type={key === "=" ? "primary" : "default"}
                onClick={() => pressKey(key)}
                style={{ height: 54, fontSize: 18 }}
              >
                {key}
              </Button>
            ))}
          </div>

          <Typography.Text type="secondary" style={{ fontSize: 11, display: "block", textAlign: "center" }}>
            <LockOutlined /> Enter secret PIN + = to open private space
          </Typography.Text>
        </Space>
      </Card>
    </div>
  );
}

