"use client";

import React from "react";
import { Typography } from "antd";
import { CheckOutlined } from "@ant-design/icons";
import { EHIT_THEMES } from "@/src/lib/theme";
import type { ThemeId } from "@/src/lib/storage";

interface ThemePickerProps {
  value: ThemeId;
  onChange: (next: ThemeId) => void;
}

/**
 * Reusable theme swatch grid shared by the header switcher and Safety & Settings.
 */
export function ThemePicker({ value, onChange }: ThemePickerProps) {
  return (
    <div className="ehit-theme-grid" role="radiogroup" aria-label="Color theme">
      {EHIT_THEMES.map((item) => {
        const selected = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="radio"
            aria-checked={selected}
            className={`ehit-theme-card${selected ? " ehit-theme-card--active" : ""}`}
            onClick={() => onChange(item.id)}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%" }}>
              <span className="ehit-theme-dots" aria-hidden="true">
                {item.swatches.map((color) => (
                  <span key={color} className="ehit-theme-dot" style={{ background: color }} />
                ))}
              </span>
              {selected && <CheckOutlined style={{ fontSize: 13, color: "var(--plum)" }} />}
            </div>
            <Typography.Text strong style={{ fontSize: 13.5 }}>{item.name}</Typography.Text>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>{item.note}</Typography.Text>
          </button>
        );
      })}
    </div>
  );
}
