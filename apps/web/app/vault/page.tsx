"use client";

import React, { useState } from "react";
import { Alert, Button, Card, Input, Space, Tag, Typography } from "antd";
import { LockOutlined } from "@ant-design/icons";

interface VaultEntry {
  id: string;
  timestamp: string;
  sha256: string;
  summary: string;
}

export default function VaultMockupPage() {
  const [note, setNote] = useState("");
  const [entries, setEntries] = useState<VaultEntry[]>([]);

  const saveEntry = async () => {
    if (!note.trim()) return;
    const enc = new TextEncoder().encode(note.trim());
    let hex = "offline-sha256-preview";
    if (typeof window !== "undefined" && window.crypto?.subtle) {
      const digest = await window.crypto.subtle.digest("SHA-256", enc);
      hex = Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    }
    setEntries((prev) => [
      {
        id: String(Date.now()),
        timestamp: new Date().toISOString(),
        sha256: hex,
        summary: note.trim(),
      },
      ...prev,
    ]);
    setNote("");
  };

  return (
    <Space orientation="vertical" size={16} style={{ width: "100%" }}>
      <Space>
        <Typography.Title level={3} style={{ margin: 0 }}>
          <LockOutlined /> Evidence Vault
        </Typography.Title>
        <Tag color="gold">Section 9 Prototype Mockup</Tag>
      </Space>

      <Alert
        type="info"
        showIcon
        title="Device-Only Concept Mockup (FR-6.1–6.3)"
        description="Demonstrates automatic timestamping and client-side SHA-256 hashing in memory so survivors can prepare structured summaries for EWLA or legal aid without uploading evidence to servers."
      />

      <Card title="Record Timestamped Incident Note">
        <Space orientation="vertical" size={10} style={{ width: "100%" }}>
          <Input.TextArea
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Describe threat date, platform handle, or message text..."
          />
          <Button type="primary" onClick={saveEntry}>
            Generate SHA-256 Timestamp Entry
          </Button>
        </Space>
      </Card>

      {entries.map((e) => (
        <Card key={e.id} size="small">
          <Space orientation="vertical" size={4}>
            <Typography.Text strong>{e.timestamp}</Typography.Text>
            <Typography.Text>{e.summary}</Typography.Text>
            <Typography.Text code style={{ fontSize: 11, wordBreak: "break-all" }}>
              SHA-256: {e.sha256}
            </Typography.Text>
          </Space>
        </Card>
      ))}
    </Space>
  );
}

