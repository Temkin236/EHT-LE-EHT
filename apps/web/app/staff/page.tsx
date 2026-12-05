"use client";

import React, { useState } from "react";
import { Alert, Button, Card, Form, Input, Space, message } from "antd";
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
          body: JSON.stringify(values),
        }
      );
      saveSession(res.access_token, res.member, res.refresh_token);
      refreshMember();
      msgApi.success(`Signed in as ${res.member.handle} (${res.member.role})`);
      if (res.member.role === "moderator") router.push("/moderator");
      else if (res.member.role === "helper") router.push("/helper");
      else if (res.member.role === "partner_analyst") router.push("/partner");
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
    <Space orientation="vertical" size={16} style={{ width: "100%" }}>
      {contextHolder}
      <Card title={<><UserSwitchOutlined /> Staff & Partner Sign-In</>}>
        <Alert
          type="info"
          style={{ marginBottom: 16 }}
          title="Demo Prototype Credentials (Non-Production)"
          description="Moderator: Mod-Selam / demo-mod-pin · Helper: Helper-EWLA / demo-helper-pin · Partner Analyst: Partner-UNW / demo-partner-pin"
        />
        {loginError && (
          <Alert
            type="error"
            showIcon
            closable
            onClose={() => setLoginError(null)}
            style={{ marginBottom: 16 }}
            title="Could not sign in"
            description={loginError}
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
      </Card>
    </Space>
  );
}
