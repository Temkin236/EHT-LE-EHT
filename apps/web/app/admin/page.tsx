"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Form,
  Input,
  Select,
  Space,
  Statistic,
  Tag,
  Typography,
  message,
} from "antd";
import {
  AuditOutlined,
  BarChartOutlined,
  CopyOutlined,
  KeyOutlined,
  ReloadOutlined,
  SafetyCertificateOutlined,
  SettingOutlined,
  StopOutlined,
  UserAddOutlined,
} from "@ant-design/icons";
import Link from "next/link";
import { apiFetch } from "@/src/lib/api";
import { useEhitApp } from "@/src/components/AppShell";

interface AdminHelper {
  id: string;
  handle: string;
  helper_role?: string | null;
  organization: string;
  is_suspended: boolean;
  is_active: boolean;
  created_at: string;
}

interface AdminVouchToken {
  id: string;
  organization: string;
  is_redeemed: boolean;
  created_at: string;
}

interface QueueItem {
  record_id: string;
  post_id: string;
  content: string;
  language: string;
  severity: string;
  categories: string[];
  ai_reason: string;
  queue_status: string;
}

interface AuditEntry {
  id: string;
  actor_role: string;
  action: string;
  target_type: string;
  target_id: string;
  notes?: string | null;
  created_at: string;
}

export default function AdminConsolePage() {
  const { member } = useEhitApp();
  const [helpers, setHelpers] = useState<AdminHelper[]>([]);
  const [tokens, setTokens] = useState<AdminVouchToken[]>([]);
  const [flagged, setFlagged] = useState<QueueItem[]>([]);
  const [logs, setLogs] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [issuedCode, setIssuedCode] = useState<{ code: string; organization: string } | null>(null);
  const [manualPostId, setManualPostId] = useState("");
  const [vouchForm] = Form.useForm();
  const [helperForm] = Form.useForm();
  const [msgApi, contextHolder] = message.useMessage();

  const loadAll = useCallback(async () => {
    if (!member || member.role !== "admin") return;
    setLoading(true);
    try {
      const [h, v, q, l] = await Promise.all([
        apiFetch<AdminHelper[]>("/admin/helpers", { auth: true }),
        apiFetch<AdminVouchToken[]>("/admin/vouch-tokens", { auth: true }),
        apiFetch<QueueItem[]>("/moderation/queue", { auth: true }),
        apiFetch<AuditEntry[]>("/moderation/audit-logs", { auth: true }),
      ]);
      setHelpers(h);
      setTokens(v);
      setFlagged(q);
      setLogs(l);
    } catch (err) {
      msgApi.error(err instanceof Error ? err.message : "Could not load admin console data.");
    } finally {
      setLoading(false);
    }
  }, [member, msgApi]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadAll();
    });
    return () => {
      active = false;
    };
  }, [loadAll]);

  const issueVouch = async (vals: { organization_name: string; code?: string }) => {
    try {
      const payload = {
        organization_name: vals.organization_name.trim(),
        ...(vals.code?.trim() ? { code: vals.code.trim() } : {}),
      };
      const res = await apiFetch<{ vouch_id: string; code: string; organization: string }>("/admin/vouch-tokens", {
        method: "POST",
        auth: true,
        body: JSON.stringify(payload),
      });
      setIssuedCode({ code: res.code, organization: res.organization });
      vouchForm.setFieldValue("code", "");
      msgApi.success(`Issued vouch code: ${res.code}`);
      void loadAll();
    } catch (err) {
      msgApi.error(err instanceof Error ? err.message : "Failed to issue vouch code.");
    }
  };

  const onboardHelper = async (vals: {
    handle: string;
    organization_name: string;
    helper_role: string;
    secret: string;
  }) => {
    try {
      const res = await apiFetch<{ id: string; handle: string }>("/admin/helpers", {
        method: "POST",
        auth: true,
        body: JSON.stringify({
          handle: vals.handle.trim(),
          organization_name: vals.organization_name.trim(),
          helper_role: vals.helper_role,
          secret: vals.secret,
        }),
      });
      helperForm.resetFields(["handle", "secret"]);
      msgApi.success(`Onboarded verified helper ${res.handle}`);
      void loadAll();
    } catch (err) {
      msgApi.error(err instanceof Error ? err.message : "Failed to onboard helper.");
    }
  };

  const suspendHelper = async (helperId: string, handle: string) => {
    try {
      await apiFetch(`/admin/helpers/${helperId}/suspend`, { method: "POST", auth: true });
      msgApi.warning(`Suspended helper ${handle}`);
      void loadAll();
    } catch (err) {
      msgApi.error(err instanceof Error ? err.message : "Failed to suspend helper.");
    }
  };

  const revokeByPost = async (postId: string) => {
    const cleaned = postId.trim();
    if (!cleaned) return;
    try {
      const res = await apiFetch<{ revoked: boolean; hash_blocked: boolean }>(`/admin/accounts/revoke-by-post/${cleaned}`, {
        method: "POST",
        auth: true,
      });
      setManualPostId("");
      msgApi.success(
        res.hash_blocked
          ? "Account suspended, post removed, and credential hash blocked from re-registering."
          : "Account suspended and post removed."
      );
      void loadAll();
    } catch (err) {
      msgApi.error(err instanceof Error ? err.message : "Failed to revoke account.");
    }
  };

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      msgApi.success("Vouch code copied.");
    } catch {
      msgApi.info(code);
    }
  };

  if (!member || member.role !== "admin") {
    return (
      <div className="ehit-surface" style={{ display: "grid", gap: 14, maxWidth: 540 }}>
        <h1 className="ehit-display ehit-display--page">Admin Console</h1>
        <Typography.Text type="secondary">
          Sign in with an Administrator account (e.g. Admin-Core) on Staff Sign-In to manage partner helpers, vouch codes, and infiltrator revocations.
        </Typography.Text>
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
          <span className="ehit-eyebrow">Platform governance</span>
          <h1 className="ehit-display ehit-display--page">
            <SettingOutlined style={{ marginRight: 8, fontSize: 24, color: "var(--plum)" }} />
            Administrator Console
          </h1>
        </div>
        <Button icon={<ReloadOutlined />} onClick={() => void loadAll()} loading={loading}>
          Refresh
        </Button>
      </div>

      <div className="ehit-callout ehit-callout--plum">
        <Typography.Text strong style={{ fontSize: 13.5 }}>
          Identity-Isolated Operations (FR-1.8, FR-1.9, FR-11.1, FR-11.10)
        </Typography.Text>
        <Typography.Text type="secondary" style={{ fontSize: 13.5 }}>
          Admins manage partner vouch codes, onboard or suspend verified helpers, and revoke infiltrator hashes cleanly without ever seeing raw Fayda IDs, member real names, or private evidence vaults.
        </Typography.Text>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12 }}>
        <Card><Statistic title="Verified Helpers" value={helpers.filter((h) => !h.is_suspended).length} /></Card>
        <Card><Statistic title="Unused Vouch Codes" value={tokens.filter((t) => !t.is_redeemed).length} /></Card>
        <Card><Statistic title="Flagged Queue Items" value={flagged.length} /></Card>
      </div>

      <Card size="small" title="Linked Operations Consoles">
        <Space wrap>
          <Link href="/moderator"><Button icon={<AuditOutlined />}>Moderator Queue</Button></Link>
          <Link href="/partner"><Button icon={<BarChartOutlined />}>Partner Analytics</Button></Link>
          <Link href="/helper"><Button icon={<SafetyCertificateOutlined />}>Helper Consultations</Button></Link>
        </Space>
      </Card>

      {/* Partner Vouch Token Issuance (FR-1.8) */}
      <Card title={<Space><KeyOutlined /><span>Issue Partner Vouch Code (FR-1.8)</span></Space>}>
        <Space orientation="vertical" size={14} style={{ width: "100%" }}>
          <Form
            form={vouchForm}
            layout="vertical"
            onFinish={issueVouch}
            initialValues={{ organization_name: "EWLA Partner Network" }}
          >
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
              <Form.Item label="Partner Organization" name="organization_name" rules={[{ required: true, min: 2 }]}>
                <Input placeholder="EWLA Partner Network" />
              </Form.Item>
              <Form.Item label="Custom Code (Optional)" name="code">
                <Input placeholder="Leave blank to auto-generate EHIT-..." />
              </Form.Item>
            </div>
            <Button type="primary" htmlType="submit" icon={<KeyOutlined />}>
              Generate Single-Use Vouch Code
            </Button>
          </Form>

          {issuedCode && (
            <Alert
              type="success"
              showIcon
              title={`New vouch code for ${issuedCode.organization}: ${issuedCode.code}`}
              description="Share this single-use code with a verified member who does not have a Fayda ID so she can join on /onboarding."
              action={
                <Button size="small" icon={<CopyOutlined />} onClick={() => void copyCode(issuedCode.code)}>
                  Copy
                </Button>
              }
            />
          )}

          {tokens.length > 0 && (
            <div style={{ display: "grid", gap: 8 }}>
              <Typography.Text strong style={{ fontSize: 13 }}>
                Recent Vouch Tokens (hashes hidden — {tokens.length} shown)
              </Typography.Text>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {tokens.slice(0, 12).map((vt) => (
                  <Tag key={vt.id} color={vt.is_redeemed ? "default" : "green"} style={{ margin: 0 }}>
                    {vt.organization} · {vt.is_redeemed ? "Redeemed" : "Available"}
                  </Tag>
                ))}
              </div>
            </div>
          )}
        </Space>
      </Card>

      {/* Helper Onboarding & Suspension (FR-11.1, FR-11.10) */}
      <Card title={<Space><UserAddOutlined /><span>Onboard & Manage Verified Helpers (FR-11.1, FR-11.10)</span></Space>}>
        <Space orientation="vertical" size={16} style={{ width: "100%" }}>
          <Form
            form={helperForm}
            layout="vertical"
            onFinish={onboardHelper}
            initialValues={{ organization_name: "EWLA Partner Network", helper_role: "legal_aid" }}
          >
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 12 }}>
              <Form.Item label="Helper Handle" name="handle" rules={[{ required: true, min: 3 }]}>
                <Input placeholder="Helper-Oromia-1" />
              </Form.Item>
              <Form.Item label="Partner Organization" name="organization_name" rules={[{ required: true, min: 2 }]}>
                <Input placeholder="EWLA Partner Network" />
              </Form.Item>
              <Form.Item label="Helper Role" name="helper_role" rules={[{ required: true }]}>
                <Select
                  options={[
                    { value: "legal_aid", label: "Legal Aid" },
                    { value: "counselor", label: "Counselor" },
                    { value: "ngo_rep", label: "NGO Representative" },
                  ]}
                />
              </Form.Item>
              <Form.Item label="Initial Staff PIN / Secret" name="secret" rules={[{ required: true, min: 6 }]}>
                <Input.Password placeholder="At least 6 characters" />
              </Form.Item>
            </div>
            <Button type="primary" htmlType="submit" icon={<UserAddOutlined />}>
              Onboard Verified Helper
            </Button>
          </Form>

          <div style={{ display: "grid", gap: 10 }}>
            {helpers.map((h) => (
              <div
                key={h.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 12,
                  flexWrap: "wrap",
                  padding: "12px 14px",
                  border: "1px solid var(--border)",
                  borderRadius: 10,
                  background: "var(--bg-canvas)",
                }}
              >
                <Space wrap size={8}>
                  <Typography.Text strong>{h.handle}</Typography.Text>
                  <Tag color="green" style={{ margin: 0 }}>{h.helper_role || "helper"}</Tag>
                  <Tag style={{ margin: 0 }}>{h.organization}</Tag>
                  {h.is_suspended ? (
                    <Tag color="red" style={{ margin: 0 }}>Suspended</Tag>
                  ) : (
                    <Tag color="purple" style={{ margin: 0 }}>Active</Tag>
                  )}
                </Space>
                {!h.is_suspended && (
                  <Button danger size="small" icon={<StopOutlined />} onClick={() => void suspendHelper(h.id, h.handle)}>
                    Suspend
                  </Button>
                )}
              </div>
            ))}
          </div>
        </Space>
      </Card>

      {/* Infiltrator Credential Revocation (FR-1.9) */}
      <Card title={<Space><StopOutlined /><span>Revoke Infiltrator & Block Credential Hash (FR-1.9)</span></Space>}>
        <Space orientation="vertical" size={14} style={{ width: "100%" }}>
          <Space.Compact style={{ width: "100%" }}>
            <Input
              value={manualPostId}
              onChange={(e) => setManualPostId(e.target.value)}
              placeholder="Paste flagged Post ID to suspend author and block their verification hash..."
            />
            <Button danger type="primary" onClick={() => void revokeByPost(manualPostId)} disabled={!manualPostId.trim()}>
              Revoke by Post ID
            </Button>
          </Space.Compact>

          {flagged.length > 0 && (
            <div style={{ display: "grid", gap: 10 }}>
              <Typography.Text strong style={{ fontSize: 13 }}>
                Active Moderation Queue Candidates
              </Typography.Text>
              {flagged.map((item) => (
                <div
                  key={item.record_id}
                  style={{
                    display: "grid",
                    gap: 8,
                    padding: "12px 14px",
                    border: "1px solid var(--border)",
                    borderRadius: 10,
                    background: "var(--bg-canvas)",
                  }}
                >
                  <Space wrap size={6}>
                    <Tag color={item.severity === "high" ? "red" : "orange"} style={{ margin: 0 }}>
                      {item.severity}
                    </Tag>
                    <Tag style={{ margin: 0 }}>{item.language}</Tag>
                    {item.categories.map((cat) => (
                      <Tag key={cat} style={{ margin: 0 }}>{cat}</Tag>
                    ))}
                  </Space>
                  <Typography.Text>{item.content}</Typography.Text>
                  <Typography.Text type="secondary" style={{ fontSize: 12.5 }}>{item.ai_reason}</Typography.Text>
                  <div>
                    <Button danger size="small" icon={<StopOutlined />} onClick={() => void revokeByPost(item.post_id)}>
                      Revoke Account & Block Credential Hash
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Space>
      </Card>

      {logs.length > 0 && (
        <Card title="Recent Admin & Moderator Audit Log">
          <div style={{ display: "grid", gap: 8 }}>
            {logs.slice(0, 12).map((l) => (
              <Typography.Text key={l.id} style={{ fontSize: 13 }}>
                [{l.created_at}] <strong>{l.actor_role}</strong> → <code className="evidence-hash">{l.action}</code> on {l.target_type}:{l.target_id.slice(0, 8)}
                {l.notes ? ` (${l.notes})` : ""}
              </Typography.Text>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

