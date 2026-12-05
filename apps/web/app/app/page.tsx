"use client";

import { Button, Card, Space, Tag, Typography } from "antd";
import {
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

export default function MemberHomePage() {
  const { member } = useEhitApp();

  if (!member) {
    return (
      <Card>
        <Space orientation="vertical" size={12}>
          <Typography.Title level={3} style={{ margin: 0 }}>Join to open member tools</Typography.Title>
          <Typography.Text>Circle conversations, AI guidance, and your private evidence timeline are available after joining.</Typography.Text>
          <Link href="/onboarding"><Button type="primary" size="large">Join the community</Button></Link>
          <Link href="/"><Button>Back to public home</Button></Link>
        </Space>
      </Card>
    );
  }

  return (
    <Space orientation="vertical" size={16} style={{ width: "100%" }}>
      <Card>
        <Space orientation="vertical" size={8}>
          <Space wrap>
            <Typography.Title level={3} style={{ margin: 0 }}>Welcome, {member.handle}</Typography.Title>
            <Tag color="purple">{member.role}</Tag>
          </Space>
          <Typography.Text type="secondary">Your profile shows an anonymous handle. Choose what to share with others.</Typography.Text>
        </Space>
      </Card>

      {member.role === "member" && (
        <>
          <Link href="/community"><Button type="primary" size="large" block icon={<TeamOutlined />}>Open community conversations</Button></Link>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
            <Link href="/community"><Card hoverable style={{ height: "100%" }}><Space orientation="vertical">
              <TeamOutlined style={{ fontSize: 22, color: "#5B3E6B" }} />
              <Typography.Text strong>Topic circles</Typography.Text>
              <Typography.Text type="secondary">Join a circle to read posts and share under your handle.</Typography.Text>
            </Space></Card></Link>
            <Link href="/companion"><Card hoverable style={{ height: "100%" }}><Space orientation="vertical">
              <MessageOutlined style={{ fontSize: 22, color: "#3D6B5E" }} />
              <Typography.Text strong>AI companion</Typography.Text>
              <Typography.Text type="secondary">Ask for private online safety guidance.</Typography.Text>
            </Space></Card></Link>
            <Link href="/evidence"><Card hoverable style={{ height: "100%" }}><Space orientation="vertical">
              <LockOutlined style={{ fontSize: 22, color: "#5B3E6B" }} />
              <Typography.Text strong>Evidence timeline</Typography.Text>
              <Typography.Text type="secondary">Organize incidents in your encrypted device vault and prepare a report.</Typography.Text>
            </Space></Card></Link>
            <Link href="/matching"><Card hoverable style={{ height: "100%" }}><Space orientation="vertical">
              <CompassOutlined style={{ fontSize: 22, color: "#3D6B5E" }} />
              <Space><Typography.Text strong>Peer matching</Typography.Text><Tag>Mockup</Tag></Space>
              <Typography.Text type="secondary">See the concept for opt-in circle suggestions.</Typography.Text>
            </Space></Card></Link>
          </div>
        </>
      )}

      {(member.role === "moderator" || member.role === "admin" || member.role === "partner_analyst") && (
        <Card title="Review and partner consoles"><Space wrap>
          <Link href="/moderator"><Button icon={<AuditOutlined />}>Moderator review queue</Button></Link>
          {(member.role === "partner_analyst" || member.role === "admin") && (
            <Link href="/partner"><Button icon={<BarChartOutlined />}>Partner dashboard</Button></Link>
          )}
        </Space></Card>
      )}
      {(member.role === "helper" || member.role === "admin") && (
        <Card title="Helper console"><Link href="/helper"><Button icon={<SafetyCertificateOutlined />}>View consented consultations</Button></Link></Card>
      )}
    </Space>
  );
}
