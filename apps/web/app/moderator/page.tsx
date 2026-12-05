"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Alert, Button, Card, Space, Tag, Typography, message } from "antd";
import { AuditOutlined, CheckOutlined, CloseOutlined, ExclamationCircleOutlined, ReloadOutlined } from "@ant-design/icons";
import Link from "next/link";
import { apiFetch, getErrorMessage } from "@/src/lib/api";
import { useEhitApp } from "@/src/components/AppShell";

interface QueueItem {
  record_id: string;
  post_id: string;
  content: string;
  language: string;
  severity: string;
  confidence: number;
  categories: string[];
  ai_reason: string;
  queue_status: string;
  appeal_status: string;
  appeal_note?: string | null;
  report_count: number;
  report_reasons: string[];
  created_at: string;
}

interface AuditEntry {
  id: string;
  actor_id: string;
  actor_role: string;
  action: string;
  target_type: string;
  target_id: string;
  notes?: string | null;
  created_at: string;
}

export default function ModeratorPage() {
  const { member } = useEhitApp();
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [logs, setLogs] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [msgApi, contextHolder] = message.useMessage();

  const loadData = useCallback(async () => {
    if (!member) return;
    setLoading(true);
    setLoadError(null);
    try {
      const q = await apiFetch<QueueItem[]>("/moderation/queue", { auth: true });
      setQueue(q);
      if (member.role === "moderator" || member.role === "admin") {
        const l = await apiFetch<AuditEntry[]>("/moderation/audit-logs", { auth: true });
        setLogs(l);
      }
    } catch (err) {
      const text = getErrorMessage(err, "Unable to load review queue.");
      setLoadError(text);
      msgApi.error(text);
    } finally {
      setLoading(false);
    }
  }, [member, msgApi]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadData();
    });
    return () => {
      active = false;
    };
  }, [loadData]);

  const takeAction = async (recordId: string, action: "approve" | "remove" | "warn" | "suspend" | "escalate") => {
    try {
      await apiFetch(`/moderation/queue/${recordId}/action`, {
        method: "POST",
        auth: true,
        body: JSON.stringify({ action }),
      });
      msgApi.success(`Recorded moderator action: ${action}`);
      loadData();
    } catch (err) {
      msgApi.error(getErrorMessage(err, "Action failed."));
    }
  };

  if (!member || !["moderator", "admin", "partner_analyst"].includes(member.role)) {
    return (
      <div className="ehit-surface" style={{ display: "grid", gap: 14, maxWidth: 540 }}>
        <h1 className="ehit-display ehit-display--page">Moderator Review Queue</h1>
        <Typography.Text type="secondary">Sign in as a Moderator or Partner Reviewer to inspect flagged items.</Typography.Text>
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
          <span className="ehit-eyebrow">Community moderation</span>
          <h1 className="ehit-display ehit-display--page">
            <AuditOutlined style={{ marginRight: 8, fontSize: 24, color: "var(--plum)" }} />
            Review Queue
          </h1>
        </div>
        <Button icon={<ReloadOutlined />} onClick={loadData} loading={loading}>Refresh</Button>
      </div>

      <div className="ehit-callout ehit-callout--plum">
        <Typography.Text style={{ fontSize: 13.5 }}>
          Privacy isolation (FR-9.1 / FR-11.7): Reviewers see content, AI reason, severity, and report counts only — never member identities or verification records.
        </Typography.Text>
      </div>

      {loadError && (
        <Alert
          type="error"
          showIcon
          title="Could not load review queue"
          description={loadError}
          action={
            <Button size="small" type="primary" loading={loading} onClick={() => void loadData()}>
              Try again
            </Button>
          }
        />
      )}

      {loading && queue.length === 0 && !loadError ? (
        <Card><Typography.Text type="secondary">Loading review queue...</Typography.Text></Card>
      ) : !loadError && queue.length === 0 ? (
        <Card><Typography.Text type="secondary">Review queue is currently clear.</Typography.Text></Card>
      ) : (
        queue.map((item) => (
          <Card key={item.record_id}>
            <Space orientation="vertical" size={12} style={{ width: "100%" }}>
              <Space wrap size={6}>
                <Tag color={item.severity === "high" ? "red" : "orange"} style={{ margin: 0 }}>Severity: {item.severity}</Tag>
                <Tag style={{ margin: 0 }}>Confidence: {Math.round(item.confidence * 100)}%</Tag>
                <Tag style={{ margin: 0 }}>Lang: {item.language}</Tag>
                <Tag color="purple" style={{ margin: 0 }}>{item.queue_status}</Tag>
                {item.appeal_status === "pending" && <Tag color="gold" style={{ margin: 0 }}>Member Appeal</Tag>}
              </Space>
              <Typography.Paragraph style={{ margin: 0, padding: "12px 14px", background: "var(--bg-canvas)", border: "1px solid var(--border)", borderRadius: 10 }}>
                {item.content}
              </Typography.Paragraph>
              <Typography.Text><strong>AI Reason:</strong> {item.ai_reason}</Typography.Text>
              {item.appeal_note && (
                <Typography.Text><strong>Appeal Note:</strong> {item.appeal_note}</Typography.Text>
              )}
              {item.report_count > 0 && (
                <Typography.Text type="secondary">
                  Member reports ({item.report_count}): {item.report_reasons.join(", ")}
                </Typography.Text>
              )}
              <Space wrap>
                <Button type="primary" icon={<CheckOutlined />} onClick={() => takeAction(item.record_id, "approve")}>
                  Approve
                </Button>
                <Button danger icon={<CloseOutlined />} onClick={() => takeAction(item.record_id, "remove")}>
                  Remove
                </Button>
                <Button onClick={() => takeAction(item.record_id, "warn")}>Warn</Button>
                <Button danger onClick={() => takeAction(item.record_id, "suspend")}>Suspend Account</Button>
                <Button icon={<ExclamationCircleOutlined />} onClick={() => takeAction(item.record_id, "escalate")}>
                  Escalate
                </Button>
              </Space>
            </Space>
          </Card>
        ))
      )}

      {logs.length > 0 && (
        <Card title="Recent Moderator Audit Log (FR-9.2, AC-4)">
          <div style={{ display: "grid", gap: 8 }}>
            {logs.slice(0, 15).map((l) => (
              <Typography.Text key={l.id} style={{ fontSize: 13 }}>
                [{l.created_at}] <strong>{l.actor_role}</strong> → <code className="evidence-hash">{l.action}</code> on {l.target_type}:{l.target_id.slice(0, 8)}
              </Typography.Text>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
