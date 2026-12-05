"use client";

import React, { useState } from "react";
import { Alert, Button, Card, Form, Input, Space, Typography, message } from "antd";
import { UserSwitchOutlined } from "@ant-design/icons";
import { useRouter } from "next/navigation";
import { apiFetch, getErrorMessage } from "@/src/lib/api";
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
      const res = await apiFetch<{ access_token: string; refresh_token?: string; member: StoredMember }>(
        "/auth/staff/login",
        {
          method: "POST",
          body: JSON.stringify({ handle: values.handle.trim(), secret: values.secret.trim() }),
        }
      );
      saveSession(res.access_token, res.member, res.refresh_token);
      refreshMember();
      msgApi.success(`Signed in as ${res.member.handle} (${res.member.role})`);
      if (res.member.role === "moderator") router.push("/moderator");
      else if (res.member.role === "helper") router.push("/helper");
      else if (res.member.role === "partner_analyst") router.push("/partner");
      else if (res.member.role === "admin") router.push("/admin");
      else router.push("/app");
    } catch (err) {
      const text = getErrorMessage(err, "Sign-in failed.");
      setLoginError(text);
      msgApi.error(text);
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
              Authorized Operations Access
            </Typography.Text>
            <Typography.Text type="secondary" style={{ fontSize: 13 }}>
              Sign in with your assigned moderator, helper, partner analyst, or administrator credentials.
            </Typography.Text>
          </div>

          {loginError && (
            <Alert
              type="error"
              showIcon
              closable
              onClose={() => setLoginError(null)}
              title="Could not sign in"
              description={loginError}
            />
          )}

          <Form layout="vertical" onFinish={onFinish}>
            <Form.Item label="Role Handle" name="handle" rules={[{ required: true }]}>
              <Input placeholder="Enter staff handle" size="large" />
            </Form.Item>
            <Form.Item label="Secret / PIN" name="secret" rules={[{ required: true }]}>
              <Input.Password placeholder="Enter secret or PIN" size="large" />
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
