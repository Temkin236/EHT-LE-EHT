"use client";

import React from "react";
import { Button, Card, Space, Tag, Typography } from "antd";
import {
  AuditOutlined,
  BarChartOutlined,
  CompassOutlined,
  LockOutlined,
  MessageOutlined,
  SafetyCertificateOutlined,
  SafetyOutlined,
  TeamOutlined,
  UserSwitchOutlined,
} from "@ant-design/icons";
import Link from "next/link";
import { useEhitApp } from "@/src/components/AppShell";
import { t } from "@/src/lib/i18n";

export default function HomePage() {
  const { lang, member } = useEhitApp();
  const copy = t(lang);

  return (
    <Space orientation="vertical" size={16} style={{ width: "100%" }}>
      {/* Immediate 1-tap public crisis banner (UX-1, UX-2: <= 2 taps / < 10s, zero login) */}
      <Card style={{ borderColor: "#D8E4DD", background: "#F4F8F5" }}>
        <Space orientation="vertical" size={10} style={{ width: "100%" }}>
          <Typography.Title level={4} style={{ margin: 0, color: "#232126" }}>
            <SafetyOutlined style={{ color: "#3D6B5E", marginRight: 8 }} />
            {copy.crisisHelp}
          </Typography.Title>
          <Typography.Text type="secondary">{copy.crisisBanner}</Typography.Text>
          <Link href="/crisis">
            <Button
              type="primary"
              size="large"
              block
              icon={<SafetyOutlined />}
              style={{ background: "#3D6B5E", borderColor: "#3D6B5E", height: 52 }}
            >
              {copy.crisisHelp} ({copy.noLoginNeeded})
            </Button>
          </Link>
        </Space>
      </Card>

      {!member ? (
        <Card>
          <Space orientation="vertical" size={14} style={{ width: "100%" }}>
            <Typography.Title level={3} style={{ margin: 0 }}>
              {copy.appName}
            </Typography.Title>
            <Typography.Text type="secondary">{copy.tagline}</Typography.Text>

            <Link href="/onboarding">
              <Button type="primary" size="large" block icon={<SafetyCertificateOutlined />} style={{ height: 52 }}>
                {copy.getVerified}
              </Button>
            </Link>

            <Link href="/staff">
              <Button size="large" block icon={<UserSwitchOutlined />}>
                {copy.staffSignIn}
              </Button>
            </Link>
          </Space>
        </Card>
      ) : (
        <Space orientation="vertical" size={14} style={{ width: "100%" }}>
          <Card>
            <Space orientation="vertical" size={8} style={{ width: "100%" }}>
              <Space wrap>
                <Typography.Title level={4} style={{ margin: 0 }}>
                  Welcome, {member.handle}
                </Typography.Title>
                <Tag color="purple">{member.role}</Tag>
              </Space>
              <Typography.Text type="secondary">
                No real name or phone number is ever shown or stored on your profile.
              </Typography.Text>
            </Space>
          </Card>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
            <Link href="/circles">
              <Card hoverable>
                <Space orientation="vertical" size={6}>
                  <TeamOutlined style={{ fontSize: 22, color: "#5B3E6B" }} />
                  <Typography.Text strong style={{ fontSize: 16 }}>
                    {copy.joinCircles}
                  </Typography.Text>
                  <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                    Anonymous discussions protected by multilingual AI moderation.
                  </Typography.Text>
                </Space>
              </Card>
            </Link>

            <Link href="/companion">
              <Card hoverable>
                <Space orientation="vertical" size={6}>
                  <MessageOutlined style={{ fontSize: 22, color: "#3D6B5E" }} />
                  <Typography.Text strong style={{ fontSize: 16 }}>
                    {copy.aiCompanion}
                  </Typography.Text>
                  <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                    Private grounded guidance in your language, saved only on your device.
                  </Typography.Text>
                </Space>
              </Card>
            </Link>

            <Link href="/vault">
              <Card hoverable>
                <Space orientation="vertical" size={6}>
                  <LockOutlined style={{ fontSize: 22, color: "#5B3E6B" }} />
                  <Space>
                    <Typography.Text strong style={{ fontSize: 16 }}>Evidence Vault</Typography.Text>
                    <Tag>Mockup</Tag>
                  </Space>
                  <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                    Timestamped local SHA-256 hash preview for legal aid preparation.
                  </Typography.Text>
                </Space>
              </Card>
            </Link>

            <Link href="/matching">
              <Card hoverable>
                <Space orientation="vertical" size={6}>
                  <CompassOutlined style={{ fontSize: 22, color: "#3D6B5E" }} />
                  <Space>
                    <Typography.Text strong style={{ fontSize: 16 }}>Peer Matching</Typography.Text>
                    <Tag>Mockup</Tag>
                  </Space>
                  <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                    Opt-in circle suggestions for similar situations.
                  </Typography.Text>
                </Space>
              </Card>
            </Link>
          </div>

          {/* Role-specific consoles */}
          {(member.role === "moderator" || member.role === "admin" || member.role === "partner_analyst") && (
            <Card title="Review & Partner Consoles">
              <Space wrap>
                {(member.role === "moderator" || member.role === "admin" || member.role === "partner_analyst") && (
                  <Link href="/moderator">
                    <Button icon={<AuditOutlined />}>Moderator Review Queue</Button>
                  </Link>
                )}
                {(member.role === "partner_analyst" || member.role === "admin") && (
                  <Link href="/partner">
                    <Button icon={<BarChartOutlined />}>Partner Anonymized Dashboard</Button>
                  </Link>
                )}
              </Space>
            </Card>
          )}

          {(member.role === "helper" || member.role === "admin") && (
            <Card title="Helper Console">
              <Link href="/helper">
                <Button icon={<SafetyCertificateOutlined />}>View Consented Consultations</Button>
              </Link>
            </Card>
          )}
        </Space>
      )}
    </Space>
  );
}
