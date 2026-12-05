"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Alert, Button, Card, Input, Space, Tag, Typography, message } from "antd";
import { SafetyCertificateOutlined } from "@ant-design/icons";
import Link from "next/link";
import { apiFetch, getErrorMessage } from "@/src/lib/api";
import { useEhitApp } from "@/src/components/AppShell";

interface ConsultationItem {
  id: string;
  member_handle: string;
  category: string;
  preferred_language: string;
  shared_note?: string | null;
  opt_in_confirmed: boolean;
  status: string;
  helper_response?: string | null;
  created_at: string;
}

export default function HelperPage() {
  const { member } = useEhitApp();
  const [items, setItems] = useState<ConsultationItem[]>([]);
  const [replies, setReplies] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [msgApi, contextHolder] = message.useMessage();

  const loadQueue = useCallback(async () => {
    if (!member) return;
    setLoading(true);
    setLoadError(null);
    try {
      const data = await apiFetch<ConsultationItem[]>("/helpers/consultations", { auth: true });
      setItems(data);
    } catch (err) {
      const text = getErrorMessage(err, "Could not load consultations.");
      setLoadError(text);
      msgApi.error(text);
    } finally {
      setLoading(false);
    }
  }, [member, msgApi]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadQueue();
    });
    return () => {
      active = false;
    };
  }, [loadQueue]);

  const sendResponse = async (id: string) => {
    const text = (replies[id] || "").trim();
    if (!text) return;
    try {
      await apiFetch(`/helpers/consultations/${id}/respond`, {
        method: "POST",
        auth: true,
        body: JSON.stringify({ response_text: text, status: "assigned" }),
      });
      msgApi.success("Response sent and access audited.");
      setReplies((prev) => ({ ...prev, [id]: "" }));
      loadQueue();
    } catch (err) {
      msgApi.error(getErrorMessage(err, "Failed to send response."));
    }
  };

  if (!member || !["helper", "admin"].includes(member.role)) {
    return (
      <div className="ehit-surface" style={{ display: "grid", gap: 14, maxWidth: 540 }}>
        <h1 className="ehit-display ehit-display--page">Helper Console</h1>
        <Typography.Text type="secondary">Sign in with a verified Helper account (e.g. Helper-EWLA).</Typography.Text>
        <div>
          <Link href="/staff"><Button type="primary" size="large">Staff Sign-In</Button></Link>
        </div>
      </div>
    );
  }

  return (
    <div className="ehit-stack">
      {contextHolder}
      <div className="ehit-page-head">
        <div style={{ display: "grid", gap: 6 }}>
          <span className="ehit-eyebrow">Verified helper access</span>
          <h1 className="ehit-display ehit-display--page">
            <SafetyCertificateOutlined style={{ marginRight: 8, fontSize: 24, color: "var(--sage)" }} />
            Consented Helper Consultations
          </h1>
        </div>
        <Button onClick={() => void loadQueue()} loading={loading}>Refresh</Button>
      </div>

      <div className="ehit-callout ehit-callout--sage">
        <Typography.Text style={{ fontSize: 13.5 }}>
          You see only what the member explicitly opted in to share (FR-4.6, FR-11.3). All queue views and replies are audit logged (FR-11.10).
        </Typography.Text>
      </div>

      {loadError && (
        <Alert
          type="error"
          showIcon
          title="Could not load consultations"
          description={loadError}
          action={
            <Button size="small" type="primary" loading={loading} onClick={() => void loadQueue()}>
              Try again
            </Button>
          }
        />
      )}

      {loading && items.length === 0 && !loadError ? (
        <Card><Typography.Text type="secondary">Loading consultations...</Typography.Text></Card>
      ) : !loadError && items.length === 0 ? (
        <Card><Typography.Text type="secondary">No open consultation requests.</Typography.Text></Card>
      ) : (
        items.map((c) => (
          <Card key={c.id}>
            <Space orientation="vertical" size={10} style={{ width: "100%" }}>
              <Space wrap size={6}>
                <Tag color="purple" style={{ margin: 0 }}>{c.member_handle}</Tag>
                <Tag color="green" style={{ margin: 0 }}>{c.category}</Tag>
                <Tag style={{ margin: 0 }}>{c.preferred_language}</Tag>
                <Tag style={{ margin: 0 }}>{c.status}</Tag>
              </Space>
              <Typography.Paragraph style={{ margin: 0, padding: "12px 14px", background: "var(--bg-canvas)", border: "1px solid var(--border)", borderRadius: 10 }}>
                {c.shared_note || "(No optional note shared)"}
              </Typography.Paragraph>
              {c.helper_response && (
                <Alert type="success" title="Helper Response" description={c.helper_response} />
              )}
              {member.role === "helper" && (
                <Space.Compact style={{ width: "100%" }}>
                  <Input
                    value={replies[c.id] || ""}
                    onChange={(e) => setReplies((prev) => ({ ...prev, [c.id]: e.target.value }))}
                    placeholder="Respond within your verified role..."
                  />
                  <Button type="primary" onClick={() => sendResponse(c.id)}>Send</Button>
                </Space.Compact>
              )}
            </Space>
          </Card>
        ))
      )}
    </div>
  );
}
