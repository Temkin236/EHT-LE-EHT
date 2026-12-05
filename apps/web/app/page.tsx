"use client";

import { Button, Card, Space, Typography } from "antd";
import { BookOutlined, LockOutlined, SafetyOutlined, TeamOutlined } from "@ant-design/icons";
import Link from "next/link";

export default function HomePage() {
  return (
    <Space orientation="vertical" size={16} style={{ width: "100%" }}>
      <Card style={{ background: "#F1EBF4", borderColor: "#E1D3E8" }}>
        <Space orientation="vertical" size={14} style={{ width: "100%" }}>
          <Typography.Title level={2} style={{ margin: 0 }}>A safer place to face online harassment</Typography.Title>
          <Typography.Text style={{ fontSize: 16 }}>
            Ehit Le Ehit helps women learn safer online steps, find support resources, and join private topic circles under an anonymous handle.
          </Typography.Text>
          <Space wrap>
            <Link href="/onboarding"><Button type="primary" size="large" icon={<TeamOutlined />}>Join the community</Button></Link>
            <Link href="/awareness"><Button size="large" icon={<BookOutlined />}>Read the safety guide</Button></Link>
          </Space>
        </Space>
      </Card>

      <Typography.Title level={3} style={{ marginBottom: 0 }}>Start here, without joining</Typography.Title>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
        <Link href="/awareness">
          <Card hoverable style={{ height: "100%" }}>
            <Space orientation="vertical" size={7}>
              <BookOutlined style={{ fontSize: 22, color: "#3D6B5E" }} />
              <Typography.Text strong>Learn safer online steps</Typography.Text>
              <Typography.Text type="secondary">Practical guidance on harassment, stalking, blackmail, leaked images, and protecting your identity.</Typography.Text>
            </Space>
          </Card>
        </Link>
        <Link href="/resources">
          <Card hoverable style={{ height: "100%" }}>
            <Space orientation="vertical" size={7}>
              <SafetyOutlined style={{ fontSize: 22, color: "#3D6B5E" }} />
              <Typography.Text strong>Support resources</Typography.Text>
              <Typography.Text type="secondary">Find online safety steps and contacts for legal or emotional support.</Typography.Text>
            </Space>
          </Card>
        </Link>
      </div>

      <Card title="If harassment is happening now">
        <Space orientation="vertical" size={8}>
          <Typography.Text>1. Pause before replying. Keep a private copy of messages or account links.</Typography.Text>
          <Typography.Text>2. Secure your account: change the password, enable two-factor authentication, and review active sessions.</Typography.Text>
          <Typography.Text>3. If someone threatens to share intimate content, avoid paying or sending more content. Seek advice from a trusted person or support service.</Typography.Text>
          <Link href="/resources"><Button>See support contacts and next steps</Button></Link>
        </Space>
      </Card>

      <Card>
        <Space orientation="vertical" size={10}>
          <Typography.Title level={4} style={{ margin: 0 }}><LockOutlined /> Inside the community</Typography.Title>
          <Typography.Text>After joining, you can read and post in circles, ask the AI companion for guidance, and organize evidence in a private device vault. You choose what to share.</Typography.Text>
          <Link href="/onboarding"><Button type="primary">Join to use member tools</Button></Link>
        </Space>
      </Card>
      <Link href="/staff">Staff sign in</Link>
    </Space>
  );
}
