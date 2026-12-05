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
  "Save screenshots showing usernames, links, and dates before blocking or reporting an account.",
  "Do not pay a blackmailer or send additional intimate content. Secure your accounts with 2FA and seek advice.",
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
        if (active) setError("Topic guides are unavailable offline. First safe steps remain shown below.");
      });
    return () => { active = false; };
  }, [lang]);

  return (
    <div className="ehit-stack">
      <div className="ehit-page-head">
        <div style={{ display: "grid", gap: 6 }}>
          <span className="ehit-eyebrow" style={{ color: "var(--sage)" }}>Public safety reference</span>
          <h1 className="ehit-display ehit-display--page">
            <BookOutlined style={{ marginRight: 8, fontSize: 24, color: "var(--sage)" }} />
            Online Safety Guide
          </h1>
          <Typography.Text type="secondary">
            Practical actions before sharing, preserving evidence, and protecting accounts.
          </Typography.Text>
        </div>
        <Space wrap size={8}>
          <Link href="/resources"><Button icon={<PhoneOutlined />}>Support resources</Button></Link>
          {member && <Link href="/evidence"><Button icon={<LockOutlined />}>Evidence timeline</Button></Link>}
        </Space>
      </div>

      <section className="ehit-surface" style={{ display: "grid", gap: 10 }}>
        <h2 className="ehit-display ehit-display--section">First safe steps</h2>
        <div className="ehit-ledger">
          {FIRST_STEPS.map((step, index) => (
            <div key={step} className="ehit-ledger-row">
              <span className="ehit-ledger-num">0{index + 1}</span>
              <Typography.Text style={{ fontSize: 15, lineHeight: 1.6 }}>{step}</Typography.Text>
            </div>
          ))}
        </div>
      </section>

      {error && <Alert type="warning" showIcon title={error} />}

      {guides.map((guide) => (
        <Card
          key={guide.id}
          title={<span style={{ fontFamily: "var(--font-display)", fontSize: 20, fontWeight: 500 }}>{guide.title}</span>}
          extra={<Tag color="purple" style={{ margin: 0 }}>{guide.topic}</Tag>}
        >
          <div style={{ display: "grid", gap: 12 }}>
            <div className="ehit-ledger">
              {guide.points.map((point, index) => (
                <div key={`${guide.id}-${index}`} className="ehit-ledger-row">
                  <span className="ehit-ledger-num">0{index + 1}</span>
                  <Typography.Text style={{ fontSize: 14.5, lineHeight: 1.6 }}>{point}</Typography.Text>
                </div>
              ))}
            </div>
            <Typography.Text type="secondary" style={{ fontSize: 12, borderTop: "1px solid var(--border)", paddingTop: 10 }}>
              v{guide.version} · Reviewed by {guide.reviewed_by} · {guide.last_verified_at}
            </Typography.Text>
          </div>
        </Card>
      ))}

      <Typography.Text type="secondary" style={{ fontSize: 13 }}>
        General information only — a qualified support service can help review your options.
      </Typography.Text>
    </div>
  );
}
