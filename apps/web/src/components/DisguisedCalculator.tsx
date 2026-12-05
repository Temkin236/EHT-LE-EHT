"use client";

import React, { useState } from "react";
import { Card, Space, Typography } from "antd";
import { LockOutlined } from "@ant-design/icons";

interface DisguisedCalculatorProps {
  secretPin: string;
  onUnlock: () => void;
  title?: string;
  mode?: "calculator" | "notes";
}

const KEYS = [
  "7", "8", "9", "/",
  "4", "5", "6", "*",
  "1", "2", "3", "-",
  "C", "0", "=", "+",
];

const OPERATORS = new Set(["/", "*", "-", "+"]);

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
}: DisguisedCalculatorProps) {
  const [display, setDisplay] = useState("0");
  const [noteText, setNoteText] = useState("Grocery list:\n- Teff\n- Coffee\n- Berbere\n- Onions");
  const [pinEntry, setPinEntry] = useState("");

  if (mode === "notes") {
    return (
      <div className="decoy-screen">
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
                border: "1px solid #DDD6CB",
                background: "#FAF9F6",
                fontSize: 15,
                lineHeight: 1.5,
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
                  border: "1px solid #DDD6CB",
                  background: "#FAF9F6",
                }}
              />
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
    <div className="decoy-screen">
      <div className="decoy-calc-shell">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <Typography.Text type="secondary" style={{ fontSize: 12.5, fontWeight: 600 }}>
            Standard Calculator
          </Typography.Text>
        </div>

        <div data-testid="calculator-display" className="decoy-calc-display">
          {display}
        </div>

        <div className="decoy-calc-grid">
          {KEYS.map((key) => {
            const cls =
              key === "="
                ? "decoy-calc-key decoy-calc-key--eq"
                : key === "C"
                  ? "decoy-calc-key decoy-calc-key--clear"
                  : OPERATORS.has(key)
                    ? "decoy-calc-key decoy-calc-key--op"
                    : "decoy-calc-key";
            return (
              <button key={key} type="button" onClick={() => pressKey(key)} className={cls}>
                {key}
              </button>
            );
          })}
        </div>

        <Typography.Text type="secondary" style={{ fontSize: 11.5, display: "block", textAlign: "center" }}>
          <LockOutlined /> Enter secret PIN + = to open private space
        </Typography.Text>
      </div>
    </div>
  );
}
