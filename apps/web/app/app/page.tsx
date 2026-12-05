"use client";

import { Button, Card, Space, Tag, Typography } from "antd";
import {
  ArrowRightOutlined,
  AuditOutlined,
  BarChartOutlined,
  CompassOutlined,
  LockOutlined,
  MessageOutlined,
  SafetyCertificateOutlined,
  TeamOutlined,
} from "@ant-design/icons";
import Link from "next/link";
import { useEhitApp } from "@/src/components/AppShell";

const MEMBER_TOOLS = [
  {
    href: "/community",
    title: "Topic circles",
    description: "Join a circle to read posts and share under your handle.",
    icon: <TeamOutlined />,
    toneClass: "ehit-icon-frame--plum",
    accent: "#5B2E5E",
  },
  {
    href: "/companion",
    title: "AI companion",
    description: "Ask for private online safety guidance.",
    icon: <MessageOutlined />,
    toneClass: "ehit-icon-frame--sage",
    accent: "#2D6050",
  },
  {
    href: "/evidence",
    title: "Evidence timeline",
    description: "Organize incidents in your encrypted device vault and prepare a report.",
    icon: <LockOutlined />,
    toneClass: "ehit-icon-frame--clay",
    accent: "#B85335",
  },
  {
    href: "/matching",
    title: "Peer matching",
    description: "Describe your situation privately (PII-scrubbed) to get circle suggestions.",
    icon: <CompassOutlined />,
    toneClass: "ehit-icon-frame--neutral",
    accent: "#635B64",
  },
];

export default function MemberHomePage() {
  const { member } = useEhitApp();

  if (!member) {
    return (
      <div className="ehit-surface" style={{ display: "grid", gap: 14, maxWidth: 560 }}>
        <h1 className="ehit-display ehit-display--page">Join to open member tools</h1>
        <Typography.Text type="secondary" style={{ fontSize: 15 }}>
          Circle conversations, AI guidance, and your private evidence timeline are available after joining.
        </Typography.Text>
        <Space wrap size={10}>
          <Link href="/onboarding"><Button type="primary" size="large">Join the community</Button></Link>
          <Link href="/"><Button size="large">Back to public home</Button></Link>
        </Space>
      </div>
    );
  }

  return (
    <div className="ehit-stack">
      <section className="ehit-surface--hero">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 18, flexWrap: "wrap" }}>
          <div style={{ display: "grid", gap: 8 }}>
            <Space size={8} wrap>
              <span className="ehit-eyebrow">Your private workspace</span>
              <Tag color="purple" style={{ margin: 0 }}>{member.role}</Tag>
            </Space>
            <h1 className="ehit-display ehit-display--page">Welcome, {member.handle}</h1>
            <Typography.Text type="secondary" style={{ fontSize: 15 }}>
              Your profile shows an anonymous handle. Choose what to share with others.
            </Typography.Text>
          </div>
          {member.role === "member" && (
            <Link href="/community">
              <Button type="primary" size="large" icon={<TeamOutlined />}>
                Open community conversations
              </Button>
            </Link>
          )}
        </div>
      </section>

      {member.role === "member" && (
        <section className="ehit-two-col">
          {MEMBER_TOOLS.map((tool) => (
            <Link key={tool.href} href={tool.href}>
              <div className="ehit-action-card">
                <div style={{ display: "grid", gap: 10 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span className={`ehit-icon-frame ${tool.toneClass}`}>{tool.icon}</span>
                  </div>
                  <Typography.Text strong style={{ fontSize: 16 }}>{tool.title}</Typography.Text>
                  <Typography.Text type="secondary">{tool.description}</Typography.Text>
                </div>
                <span style={{ fontSize: 13.5, fontWeight: 600, color: tool.accent, display: "inline-flex", alignItems: "center", gap: 6 }}>
                  Open <ArrowRightOutlined style={{ fontSize: 12 }} />
                </span>
              </div>
            </Link>
          ))}
        </section>
      )}

      {(member.role === "moderator" || member.role === "admin" || member.role === "partner_analyst") && (
        <Card title="Review and partner consoles">
          <Space wrap>
            {member.role === "admin" && (
              <Link href="/admin"><Button type="primary" icon={<AuditOutlined />}>Administrator Console</Button></Link>
            )}
            <Link href="/moderator"><Button type={member.role === "admin" ? "default" : "primary"} icon={<AuditOutlined />}>Moderator review queue</Button></Link>
            {(member.role === "partner_analyst" || member.role === "admin") && (
              <Link href="/partner"><Button icon={<BarChartOutlined />}>Partner dashboard</Button></Link>
            )}
          </Space>
        </Card>
      )}

      {(member.role === "helper" || member.role === "admin") && (
        <Card title="Helper console">
          <Link href="/helper">
            <Button type="primary" icon={<SafetyCertificateOutlined />}>View consented consultations</Button>
          </Link>
        </Card>
      )}
    </div>
  );
}
