"use client";

import React, { useEffect, useState } from "react";
import { Alert, Button, Card, Space, Tag, Typography } from "antd";
import { BookOutlined, LockOutlined, PhoneOutlined } from "@ant-design/icons";
import Link from "next/link";
import { apiFetch } from "@/src/lib/api";
import { useEhitApp } from "@/src/components/AppShell";

interface GuidanceItem {
  id: string;
  topic: string;
  title: string;
  points: string[];
  version: string;
  reviewed_by: string;
  last_verified_at: string;
}

const FIRST_STEPS = [
  "If someone is harassing or blackmailing you online, pause before replying and keep a private copy of the message.",
  "Keep the original message or screenshot in a private place before blocking or reporting an account.",
  "Do not pay a blackmailer or send additional intimate content. Secure your accounts and contact a trusted person or service.",
];

export default function AwarenessPage() {
  const { lang, member } = useEhitApp();
  const [guides, setGuides] = useState<GuidanceItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiFetch<GuidanceItem[]>(`/guidance?lang=${lang}`)
      .then((items) => {
        if (active) {
          setGuides(items);
          setError(null);
        }
      })
      .catch(() => {
        if (active) setError("Detailed guidance is unavailable right now. The first steps below are still available.");
      });
    return () => { active = false; };
  }, [lang]);

  return (
    <Space orientation="vertical" size={16} style={{ width: "100%" }}>
      <Card>
        <Space orientation="vertical" size={10} style={{ width: "100%" }}>
          <Typography.Title level={3} style={{ margin: 0 }}><BookOutlined /> Online Safety Guide</Typography.Title>
          <Typography.Text>
            Learn what to do before sharing, how to preserve evidence, and where to find human support. You can read this without joining a circle.
          </Typography.Text>
          <Space wrap>
            <Link href="/resources"><Button icon={<PhoneOutlined />}>Support resources</Button></Link>
            {member && <Link href="/evidence"><Button icon={<LockOutlined />}>Private evidence timeline</Button></Link>}
          </Space>
        </Space>
      </Card>

      <Card title="First safe steps">
        <Space orientation="vertical" size={10} style={{ width: "100%" }}>
          {FIRST_STEPS.map((step, index) => <Typography.Text key={step}>{index + 1}. {step}</Typography.Text>)}
        </Space>
      </Card>

      <Alert
        type="info"
        showIcon
        title="Before posting in the community"
        description="A name, phone number, username, workplace, address, or link may identify you or someone else. Share a redacted account in a circle; keep the original only as private evidence. Another person can still capture a screenshot or photo."
      />
      {error && <Alert type="warning" showIcon title={error} />}
      {guides.map((guide) => (
        <Card key={guide.id} title={guide.title}>
          <Space orientation="vertical" size={9} style={{ width: "100%" }}>
            <Tag>{guide.topic}</Tag>
            {guide.points.map((point, index) => <Typography.Text key={`${guide.id}-${index}`}>{index + 1}. {point}</Typography.Text>)}
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              Guidance version {guide.version}; review record: {guide.reviewed_by}; dated {guide.last_verified_at}. Confirm service details before relying on them.
            </Typography.Text>
          </Space>
        </Card>
      ))}
      <Typography.Text type="secondary">
        This is general information. A qualified support service can help you review your options.
      </Typography.Text>
    </Space>
  );
}
