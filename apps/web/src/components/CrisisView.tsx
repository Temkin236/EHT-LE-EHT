"use client";

import React, { useEffect, useState } from "react";
import { Button, Tag, Typography } from "antd";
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
  "Turn on two-factor authentication (2FA) and remove unfamiliar sessions in Telegram and email.",
  "Keep screenshots showing usernames, links, phone numbers, and dates in a private place.",
  "Do not pay money or send additional intimate photos or videos under extortion.",
  "Contact a legal aid or emotional support service when you want confidential options.",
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
    <div className="ehit-stack">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <Link href="/">
          <Button icon={<ArrowLeftOutlined />}>{copy.backHome}</Button>
        </Link>
        <Tag color="green" style={{ margin: 0 }}>Public information</Tag>
      </div>

      <div className="ehit-page-head">
        <div style={{ display: "grid", gap: 6 }}>
          <span className="ehit-eyebrow" style={{ color: "var(--sage)" }}>Free to browse · No sign-up</span>
          <h1 className="ehit-display ehit-display--page">
            <SafetyOutlined style={{ marginRight: 8, fontSize: 24, color: "var(--sage)" }} />
            {copy.crisisHelp}
          </h1>
        </div>
      </div>

      <section style={{ display: "grid", gap: 12 }}>
        <h2 className="ehit-display ehit-display--section">{copy.hotlinesTitle}</h2>
        <div style={{ display: "grid", gap: 12 }}>
          {services.map((svc) => (
            <div
              key={svc.id}
              className="ehit-surface"
              style={{
                padding: "18px 20px",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 16,
                flexWrap: "wrap",
              }}
            >
              <div style={{ flex: 1, minWidth: 220, display: "grid", gap: 4 }}>
                <Typography.Text strong style={{ fontSize: 16.5 }}>{svc.name}</Typography.Text>
                <Typography.Text type="secondary" style={{ fontSize: 14 }}>
                  {svc.description}
                </Typography.Text>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {svc.availability} · Listed {svc.last_verified_at}; confirm availability before relying on it.
                </Typography.Text>
              </div>
              <Button
                type="primary"
                size="large"
                icon={<PhoneOutlined />}
                href={`tel:${svc.phone}`}
                style={{
                  background: "var(--sage)",
                  borderColor: "var(--sage)",
                  color: "#FFFDF9",
                  minWidth: 138,
                  height: 48,
                  fontSize: 15.5,
                }}
              >
                {copy.callNow} {svc.phone}
              </Button>
            </div>
          ))}
        </div>
      </section>

      <section className="ehit-surface" style={{ display: "grid", gap: 12 }}>
        <h2 className="ehit-display ehit-display--section">{copy.safeStepsTitle}</h2>
        <div className="ehit-ledger">
          {steps.map((step, i) => (
            <div key={i} className="ehit-ledger-row">
              <span className="ehit-ledger-num">0{i + 1}</span>
              <Typography.Text style={{ fontSize: 15, lineHeight: 1.6 }}>{step}</Typography.Text>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
