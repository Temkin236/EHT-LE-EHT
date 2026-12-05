"use client";

import React, { useEffect, useState } from "react";
import { Button, Card, Space, Tag, Typography } from "antd";
import { ArrowLeftOutlined, PhoneOutlined, SafetyOutlined } from "@ant-design/icons";
import Link from "next/link";
import { apiFetch } from "@/src/lib/api";
import { type LanguageCode, t } from "@/src/lib/i18n";

export interface ReferralItem {
  id: string;
  name: string;
  category: string;
  phone: string;
  availability: string;
  last_verified_at: string;
  description: string;
}

const OFFLINE_FALLBACK_SERVICES: ReferralItem[] = [
  {
    id: "ref-ewla-7711",
    name: "Ethiopian Women Lawyers Association (EWLA)",
    category: "legal_aid",
    phone: "7711",
    availability: "Hotline referral",
    last_verified_at: "2026-12-01",
    description: "Free legal aid and rights guidance for women facing harassment, blackmail, or violence.",
  },
  {
    id: "ref-elida-9043",
    name: "EliDA Support Line",
    category: "psychosocial",
    phone: "9043",
    availability: "Support line",
    last_verified_at: "2026-12-01",
    description: "Confidential emotional support and service referrals.",
  },
];

const OFFLINE_STEPS = [
  "Do not pay money or send more photos/videos if someone is blackmailing you.",
  "Save screenshots showing usernames, links, phone numbers, and dates.",
  "Turn on two-factor authentication (2FA) and remove unfamiliar devices in Telegram/email.",
  "If you want help understanding your options, contact a legal aid or emotional support service.",
];

/**
 * Public resources for online harassment, account safety, and support contacts.
 */
export function CrisisView({ lang }: { lang: LanguageCode }) {
  const copy = t(lang);
  const [services, setServices] = useState<ReferralItem[]>(OFFLINE_FALLBACK_SERVICES);
  const [steps, setSteps] = useState<string[]>(OFFLINE_STEPS);

  useEffect(() => {
    let active = true;
    apiFetch<{ services: ReferralItem[]; safe_steps: string[] }>(`/referrals?lang=${lang}`)
      .then((res) => {
        if (!active) return;
        if (res.services?.length) {
          const onlineSupport = res.services.filter((svc) => svc.category === "legal_aid" || svc.category === "psychosocial");
          if (onlineSupport.length) setServices(onlineSupport);
        }
        if (res.safe_steps?.length) setSteps(res.safe_steps);
      })
      .catch(() => {
        // Offline resilient fallback remains displayed (2.3, 4.3)
      });
    return () => {
      active = false;
    };
  }, [lang]);

  return (
    <Space orientation="vertical" size={16} style={{ width: "100%" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <Link href="/">
          <Button icon={<ArrowLeftOutlined />}>{copy.backHome}</Button>
        </Link>
        <Tag color="green">Public information</Tag>
      </div>

      <Card style={{ borderColor: "#D8E4DD", background: "#F5F8F6" }}>
        <Space orientation="vertical" size={8} style={{ width: "100%" }}>
          <Typography.Title level={3} style={{ margin: 0, color: "#232126" }}>
            <SafetyOutlined style={{ color: "#3D6B5E", marginRight: 8 }} />
            {copy.crisisHelp}
          </Typography.Title>
          <Typography.Text type="secondary">Practical steps for online harassment, stalking, blackmail, and protecting accounts. You can browse without joining.</Typography.Text>
        </Space>
      </Card>

      <Typography.Title level={4} style={{ margin: "4px 0" }}>
        {copy.hotlinesTitle}
      </Typography.Title>

      <Space orientation="vertical" size={12} style={{ width: "100%" }}>
        {services.map((svc) => (
          <Card key={svc.id} size="small" style={{ borderRadius: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <div style={{ flex: 1, minWidth: 200 }}>
                <Typography.Text strong style={{ fontSize: 16, display: "block" }}>
                  {svc.name}
                </Typography.Text>
                <Typography.Text type="secondary" style={{ fontSize: 13, display: "block", marginTop: 2 }}>
                  {svc.description}
                </Typography.Text>
                <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                  {svc.availability} · Listing dated {svc.last_verified_at}; confirm availability before relying on it.
                </Typography.Text>
              </div>
              <Button
                type="primary"
                size="large"
                icon={<PhoneOutlined />}
                href={`tel:${svc.phone}`}
                style={{
                  background: "#3D6B5E",
                  borderColor: "#3D6B5E",
                  minWidth: 132,
                  height: 50,
                  fontSize: 16,
                }}
              >
                {copy.callNow} {svc.phone}
              </Button>
            </div>
          </Card>
        ))}
      </Space>

      <Card title={copy.safeStepsTitle} style={{ borderRadius: 14 }}>
        <Space orientation="vertical" size={10} style={{ width: "100%" }}>
          {steps.map((step, i) => (
            <div key={i} style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
              <Tag color="default">{i + 1}</Tag>
              <Typography.Text style={{ fontSize: 15 }}>{step}</Typography.Text>
            </div>
          ))}
        </Space>
      </Card>
    </Space>
  );
}

