"use client";

import React, { useState } from "react";
import { Alert, Button, Card, Form, Input, Space, Typography, message } from "antd";
import { UserSwitchOutlined } from "@ant-design/icons";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/src/lib/api";
import { useEhitApp } from "@/src/components/AppShell";
import { saveSession, type StoredMember } from "@/src/lib/storage";

export default function StaffLoginPage() {
  const router = useRouter();
  const { refreshMember } = useEhitApp();
  const [loading, setLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [msgApi, contextHolder] = message.useMessage();

  const onFinish = async (values: { handle: string; secret: string }) => {
    setLoading(true);
    setLoginError(null);
    try {
      const res = await apiFetch<{ access_token: string; member: StoredMember }>("/auth/staff/login", {
        method: "POST",
        body: JSON.stringify({
          handle: values.handle.trim(),
          secret: values.secret.trim(),
        }),
      });
      saveSession(res.access_token, res.member);
      refreshMember();
      msgApi.success(`Signed in as ${res.member.handle} (${res.member.role})`);
      if (res.member.role === "moderator") router.push("/moderator");
      else if (res.member.role === "helper") router.push("/helper");
      else if (res.member.role === "partner_analyst") router.push("/partner");
      else if (res.member.role === "admin") router.push("/admin");
      else router.push("/app");
    } catch (err) {
      const detail = err instanceof Error ? err.message : "Sign-in failed.";
      setLoginError(detail);
      msgApi.error(detail);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="ehit-stack" style={{ maxWidth: 520, margin: "0 auto" }}>
      {contextHolder}
      <div className="ehit-page-head">
        <div style={{ display: "grid", gap: 6 }}>
          <span className="ehit-eyebrow">Operations access</span>
          <h1 className="ehit-display ehit-display--page">
            <UserSwitchOutlined style={{ marginRight: 8, fontSize: 24, color: "var(--plum)" }} />
            Staff & Partner Sign-In
          </h1>
        </div>
      </div>

      <Card>
        <Space orientation="vertical" size={16} style={{ width: "100%" }}>
          <div className="ehit-callout ehit-callout--plum">
            <Typography.Text strong style={{ fontSize: 13.5 }}>
              Demo Prototype Credentials (Non-Production)
            </Typography.Text>
            <Typography.Text type="secondary" style={{ fontSize: 13 }}>
              Moderator: Mod-Selam / demo-mod-pin · Helper: Helper-EWLA / demo-helper-pin · Partner Analyst: Partner-UNW / demo-partner-pin · Admin: Admin-Core (uses ADMIN_BOOTSTRAP_TOKEN from .env)
            </Typography.Text>
          </div>

          {loginError && (
            <Alert
              type="error"
              showIcon
              title={loginError}
              description="Check that the handle (e.g. Admin-Core) and secret match without missing characters or extra text."
            />
          )}

          <Form layout="vertical" onFinish={onFinish}>
            <Form.Item label="Role Handle" name="handle" rules={[{ required: true }]}>
              <Input placeholder="Mod-Selam" size="large" />
            </Form.Item>
            <Form.Item label="Secret / PIN" name="secret" rules={[{ required: true }]}>
              <Input.Password placeholder="demo-mod-pin" size="large" />
            </Form.Item>
            <Button type="primary" htmlType="submit" size="large" block loading={loading}>
              Sign In
            </Button>
          </Form>
        </Space>
      </Card>
    </div>
  );
}
