"use client";

import React, { useState } from "react";
import { Alert, Button, Card, Space, Switch, Tag, Typography } from "antd";
import { CompassOutlined } from "@ant-design/icons";
import Link from "next/link";
import { useEhitApp } from "@/src/components/AppShell";

export default function MatchingMockupPage() {
  const { member } = useEhitApp();
  const [optedIn, setOptedIn] = useState(true);

  if (!member || member.role !== "member") {
    return (
      <Card>
        <Space orientation="vertical" size={12}>
          <Typography.Title level={3} style={{ margin: 0 }}>Member circle suggestions</Typography.Title>
          <Typography.Text>Join the community to view this concept.</Typography.Text>
          <Link href="/onboarding"><Button type="primary">Join the community</Button></Link>
        </Space>
      </Card>
    );
  }

  return (
    <Space orientation="vertical" size={16} style={{ width: "100%" }}>
      <Space>
        <Typography.Title level={3} style={{ margin: 0 }}>
          <CompassOutlined /> Peer & Circle Matching
        </Typography.Title>
        <Tag color="gold">Section 9 Prototype Mockup</Tag>
      </Space>

      <Alert
        type="info"
        showIcon
        title="Opt-In Matching Concept (FR-7.1, FR-7.2)"
        description="Suggests relevant topic circles without ever revealing member identities. Members can opt out at any time."
      />

      <Card>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <Typography.Text strong>Enable Anonymous Circle Suggestions</Typography.Text>
          <Switch checked={optedIn} onChange={setOptedIn} />
        </div>
      </Card>

      {optedIn ? (
        <Card title="Suggested Topic Circles">
          <Space orientation="vertical" size={10} style={{ width: "100%" }}>
            <Typography.Text>• Digital Blackmail & Extortion — peers sharing account-securing steps</Typography.Text>
            <Typography.Text>• Ask a Legal Helper — verified legal aid info on harassment</Typography.Text>
            <Link href="/circles"><Button type="primary">Browse Circles</Button></Link>
          </Space>
        </Card>
      ) : (
        <Card><Typography.Text type="secondary">You have opted out of matching suggestions.</Typography.Text></Card>
      )}
    </Space>
  );
}

