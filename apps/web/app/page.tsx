"use client";

import { Button, Space, Typography } from "antd";
import {
  ArrowRightOutlined,
  BookOutlined,
  LockOutlined,
  SafetyOutlined,
  TeamOutlined,
} from "@ant-design/icons";
import Link from "next/link";

const TRUST_NOTES = [
  "Random anonymous handle — your real name is never shown.",
  "Five Ethiopian languages supported across guides and tools.",
  "Evidence notes and screenshots stay encrypted on your device.",
];

export default function HomePage() {
  return (
    <div className="ehit-stack">
      <section className="ehit-surface--hero">
        <div className="ehit-hero-grid">
          <div style={{ display: "grid", gap: 16 }}>
            <span className="ehit-eyebrow">Private · Women-only · Multilingual</span>
            <h1 className="ehit-display ehit-display--hero">
              A safer place to face online harassment
            </h1>
            <p className="ehit-lead">
              Ehit Le Ehit helps women learn safer online steps, reach support contacts, and talk in private topic circles under an anonymous handle.
            </p>
            <Space wrap size={10} style={{ marginTop: 4 }}>
              <Link href="/onboarding">
                <Button type="primary" size="large" icon={<TeamOutlined />}>
                  Join the community
                </Button>
              </Link>
              <Link href="/resources">
                <Button size="large" icon={<SafetyOutlined />}>
                  Support resources
                </Button>
              </Link>
            </Space>
          </div>

          <aside className="ehit-hero-aside" aria-label="Privacy commitments">
            <Typography.Text strong style={{ fontSize: 13.5, color: "var(--plum-deep)" }}>
              Built for discretion
            </Typography.Text>
            {TRUST_NOTES.map((note) => (
              <div key={note} className="ehit-trust-item">
                <span className="ehit-trust-dot" aria-hidden="true" />
                <span>{note}</span>
              </div>
            ))}
          </aside>
        </div>
      </section>

      <section style={{ display: "grid", gap: 12 }}>
        <div className="ehit-section-head">
          <h2 className="ehit-display ehit-display--section">Start here, without joining</h2>
          <Typography.Text type="secondary" style={{ fontSize: 13.5 }}>
            No account or verification required
          </Typography.Text>
        </div>

        <div className="ehit-card-grid">
          <Link href="/awareness">
            <div className="ehit-action-card">
              <div style={{ display: "grid", gap: 10 }}>
                <span className="ehit-icon-frame ehit-icon-frame--sage">
                  <BookOutlined />
                </span>
                <Typography.Text strong style={{ fontSize: 16 }}>
                  Online safety guide
                </Typography.Text>
                <Typography.Text type="secondary">
                  Immediate steps for blackmail, stalking, leaked images, and securing your accounts.
                </Typography.Text>
              </div>
              <span style={{ fontSize: 13.5, fontWeight: 600, color: "var(--sage)", display: "inline-flex", alignItems: "center", gap: 6 }}>
                Read safety steps <ArrowRightOutlined style={{ fontSize: 12 }} />
              </span>
            </div>
          </Link>

          <Link href="/resources">
            <div className="ehit-action-card">
              <div style={{ display: "grid", gap: 10 }}>
                <span className="ehit-icon-frame ehit-icon-frame--clay">
                  <SafetyOutlined />
                </span>
                <Typography.Text strong style={{ fontSize: 16 }}>
                  Support contacts
                </Typography.Text>
                <Typography.Text type="secondary">
                  Direct phone numbers for legal aid and confidential emotional support services.
                </Typography.Text>
              </div>
              <span style={{ fontSize: 13.5, fontWeight: 600, color: "var(--clay)", display: "inline-flex", alignItems: "center", gap: 6 }}>
                View support contacts <ArrowRightOutlined style={{ fontSize: 12 }} />
              </span>
            </div>
          </Link>
        </div>
      </section>

      <section className="ehit-surface ehit-surface--subtle" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 18, flexWrap: "wrap" }}>
        <div style={{ display: "grid", gap: 6, maxWidth: 540 }}>
          <Space size={8}>
            <LockOutlined style={{ color: "var(--plum)" }} />
            <Typography.Text strong style={{ fontSize: 16 }}>Inside the community</Typography.Text>
          </Space>
          <Typography.Text type="secondary">
            Members get private topic circles, an on-device AI safety companion, and an encrypted local timeline for incidents and PDF reports.
          </Typography.Text>
        </div>
        <Link href="/onboarding">
          <Button type="primary" size="large">Verify & join</Button>
        </Link>
      </section>

      <footer className="ehit-footer-note">
        <span>Discreet by design · Quick Exit is always available at the top.</span>
        <Link href="/staff" className="ehit-quiet-link">Staff sign in</Link>
      </footer>
    </div>
  );
}
