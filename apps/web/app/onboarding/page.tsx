"use client";

import React, { useEffect, useState } from "react";
import { Alert, Button, Card, Checkbox, Form, Input, Select, Space, Switch, Tabs, Tag, Typography, message } from "antd";
import { EyeInvisibleOutlined, SafetyCertificateOutlined } from "@ant-design/icons";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/src/lib/api";
import { useEhitApp } from "@/src/components/AppShell";
import { LiveSelfieCheck, type SelfieVerificationResult } from "@/src/components/LiveSelfieCheck";
import { PrivacyGuardEnrollment } from "@/src/components/PrivacyGuard";
import {
  type CameraPermissionState,
  queryCameraPermission,
  subscribeCameraPermission,
} from "@/src/lib/camera";
import { LANGUAGES, REGION_BANDS, type LanguageCode } from "@/src/lib/i18n";
import {
  type DecoyScreenMode,
  getEnrolledFaceTemplateMeta,
  getPrivacyGuardSettings,
  savePrivacyGuardSettings,
  saveSession,
  type StoredMember,
} from "@/src/lib/storage";

interface Disclosure {
  data_collected: string[];
  discarded_immediately: string[];
  encryption_scope: string;
  ai_prototype_notice: string;
  authority_disclosure_policy: string;
  sandbox_mode: boolean;
}

function renderPermissionBadge(state: CameraPermissionState) {
  if (state === "granted") return <Tag color="green">Camera Permission: Granted</Tag>;
  if (state === "denied") return <Tag color="red">Camera Permission: Denied</Tag>;
  if (state === "unsupported") return <Tag color="orange">Camera Permission: Unavailable</Tag>;
  return <Tag color="blue">Camera Permission: Prompt on Setup</Tag>;
}

export default function OnboardingPage() {
  const router = useRouter();
  const { lang, setLang, refreshMember } = useEhitApp();
  const [disclosure, setDisclosure] = useState<Disclosure | null>(null);
  const [consent, setConsent] = useState(false);
  const [regionBand, setRegionBand] = useState("unspecified");
  const [submitting, setSubmitting] = useState(false);
  const [selfieResult, setSelfieResult] = useState<SelfieVerificationResult>({
    confirmed: false,
    livenessScore: 0,
    method: "mediapipe_face_landmarker",
  });
  const [privacySetupEnabled, setPrivacySetupEnabled] = useState(false);
  const [decoyChoice, setDecoyChoice] = useState<DecoyScreenMode>("recipe");
  const [faceEnrolled, setFaceEnrolled] = useState(false);
  const [cameraPermission, setCameraPermission] = useState<CameraPermissionState>("prompt");
  const [msgApi, contextHolder] = message.useMessage();

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      setFaceEnrolled(getEnrolledFaceTemplateMeta().enrolled);
      setDecoyChoice(getPrivacyGuardSettings().decoy);
    });
    queryCameraPermission().then((perm) => {
      if (active) setCameraPermission(perm);
    });
    const unsubPerm = subscribeCameraPermission((perm) => {
      if (active) setCameraPermission(perm);
    });

    apiFetch<Disclosure>("/auth/disclosure")
      .then((d) => {
        if (active) setDisclosure(d);
      })
      .catch(() => {
        if (!active) return;
        setDisclosure({
          data_collected: [
            "Irreversible cryptographic hash of verification credential",
            "Random anonymous handle and optional region band",
          ],
          discarded_immediately: ["Fayda ID number, ID images, real name, and selfie"],
          encryption_scope: "Circle posts are server-moderated; companion chat stays on device.",
          ai_prototype_notice: "Hackathon prototype calls backend Gemini after stripping identifiers.",
          authority_disclosure_policy:
            "ምርኩዝ never automatically forwards data to police; you control external reporting.",
          sandbox_mode: true,
        });
      });

    return () => {
      active = false;
      unsubPerm();
    };
  }, []);

  const validatePrivacySetupBeforeSubmit = (): boolean => {
    if (privacySetupEnabled && !faceEnrolled) {
      msgApi.warning(
        "Complete face enrollment in Privacy Protection Setup or choose 'Skip Setup for Now' before joining."
      );
      return false;
    }
    return true;
  };

  const applyPrivacyProtectionPreference = () => {
    savePrivacyGuardSettings({ enabled: privacySetupEnabled && faceEnrolled, decoy: decoyChoice });
  };

  const submitFayda = async (values: { fayda_id: string }) => {
    if (!consent) {
      msgApi.warning("Please acknowledge the privacy disclosure before continuing.");
      return;
    }
    if (!selfieResult.confirmed) {
      msgApi.warning("Please complete the live selfie liveness check first (FR-1.1).");
      return;
    }
    if (!validatePrivacySetupBeforeSubmit()) return;

    setSubmitting(true);
    try {
      const res = await apiFetch<{ access_token: string; member: StoredMember }>("/auth/verify/fayda-sandbox", {
        method: "POST",
        body: JSON.stringify({
          fayda_id: values.fayda_id,
          selfie_confirmed: selfieResult.confirmed,
          selfie_liveness_score: selfieResult.livenessScore,
          liveness_method: selfieResult.method,
          eligible_woman_or_girl: true,
          preferred_language: lang,
          region_band: regionBand,
          consent_accepted: true,
        }),
      });
      applyPrivacyProtectionPreference();
      saveSession(res.access_token, res.member);
      refreshMember();
      msgApi.success(`Verified! Your anonymous handle is ${res.member.handle}`);
      router.push("/app");
    } catch (err) {
      msgApi.error(err instanceof Error ? err.message : "Verification failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const submitVouch = async (values: { vouch_code: string }) => {
    if (!consent) {
      msgApi.warning("Please acknowledge the privacy disclosure before continuing.");
      return;
    }
    if (!validatePrivacySetupBeforeSubmit()) return;

    setSubmitting(true);
    try {
      const res = await apiFetch<{ access_token: string; member: StoredMember }>("/auth/verify/vouch", {
        method: "POST",
        body: JSON.stringify({
          vouch_code: values.vouch_code,
          preferred_language: lang,
          region_band: regionBand,
          consent_accepted: true,
        }),
      });
      applyPrivacyProtectionPreference();
      saveSession(res.access_token, res.member);
      refreshMember();
      msgApi.success(`Partner vouch accepted! Your anonymous handle is ${res.member.handle}`);
      router.push("/app");
    } catch (err) {
      msgApi.error(err instanceof Error ? err.message : "Vouch verification failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="ehit-stack">
      {contextHolder}
      <div className="ehit-page-head">
        <div style={{ display: "grid", gap: 6 }}>
          <Space wrap size={8}>
            <span className="ehit-eyebrow">Anonymous community entry</span>
            <Tag color="purple" style={{ margin: 0 }}>Sandbox Mode (Test IDs Only)</Tag>
          </Space>
          <h1 className="ehit-display ehit-display--page">
            <SafetyCertificateOutlined style={{ marginRight: 8, fontSize: 24, color: "var(--plum)" }} />
            Private Member Verification
          </h1>
          <Typography.Text type="secondary">
            Confirms women-only access without showing your name or ID to anyone.
          </Typography.Text>
        </div>
      </div>

      {disclosure && (
        <Card title="Privacy & Prototype Disclosure">
          <div style={{ display: "grid", gap: 14 }}>
            <div className="ehit-callout ehit-callout--sage">
              <Typography.Text strong style={{ color: "var(--sage)", fontSize: 13.5 }}>
                Discarded Immediately
              </Typography.Text>
              <Typography.Text style={{ fontSize: 14 }}>
                {disclosure.discarded_immediately.join("; ")}
              </Typography.Text>
            </div>

            <div className="ehit-two-col">
              <div style={{ padding: "12px 14px", background: "var(--bg-canvas)", border: "1px solid var(--border)", borderRadius: 10 }}>
                <Typography.Text strong style={{ display: "block", marginBottom: 4, fontSize: 13 }}>What is kept</Typography.Text>
                <Typography.Text type="secondary" style={{ fontSize: 13.5 }}>{disclosure.data_collected.join(" · ")}</Typography.Text>
              </div>
              <div style={{ padding: "12px 14px", background: "var(--bg-canvas)", border: "1px solid var(--border)", borderRadius: 10 }}>
                <Typography.Text strong style={{ display: "block", marginBottom: 4, fontSize: 13 }}>Encryption & Moderation</Typography.Text>
                <Typography.Text type="secondary" style={{ fontSize: 13.5 }}>{disclosure.encryption_scope}</Typography.Text>
              </div>
              <div style={{ padding: "12px 14px", background: "var(--bg-canvas)", border: "1px solid var(--border)", borderRadius: 10 }}>
                <Typography.Text strong style={{ display: "block", marginBottom: 4, fontSize: 13 }}>AI Prototype Notice</Typography.Text>
                <Typography.Text type="secondary" style={{ fontSize: 13.5 }}>{disclosure.ai_prototype_notice}</Typography.Text>
              </div>
              <div style={{ padding: "12px 14px", background: "var(--bg-canvas)", border: "1px solid var(--border)", borderRadius: 10 }}>
                <Typography.Text strong style={{ display: "block", marginBottom: 4, fontSize: 13 }}>Authority Reporting Policy</Typography.Text>
                <Typography.Text type="secondary" style={{ fontSize: 13.5 }}>{disclosure.authority_disclosure_policy}</Typography.Text>
              </div>
            </div>

            <div style={{ padding: "12px 14px", background: "var(--plum-soft)", borderRadius: 10, border: "1px solid var(--plum-border)" }}>
              <Checkbox checked={consent} onChange={(e) => setConsent(e.target.checked)}>
                I understand what is collected, what is discarded, and that my identity is never shown to other members.
              </Checkbox>
            </div>
          </div>
        </Card>
      )}

      <Card
        title={
          <Space wrap>
            <EyeInvisibleOutlined style={{ color: "#5B3E6B" }} />
            <span>Privacy Protection Setup</span>
            <Tag color={privacySetupEnabled && faceEnrolled ? "green" : "default"}>
              {privacySetupEnabled && faceEnrolled ? "Ready" : "Optional"}
            </Tag>
          </Space>
        }
      >
        <Space orientation="vertical" size={12} style={{ width: "100%" }}>
          <Typography.Text>
            This optional feature uses your device&apos;s front-facing camera to verify that only you are looking at the
            screen and automatically covers sensitive content with a harmless decoy screen (such as an everyday recipes
            page) if you turn away, step back, or another person appears nearby.
          </Typography.Text>

          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 8,
            }}
          >
            <Space wrap>
              <Typography.Text strong>Enable Privacy Protection</Typography.Text>
              <Switch
                aria-label="Enable Privacy Protection"
                checked={privacySetupEnabled}
                onChange={(checked) => {
                  setPrivacySetupEnabled(checked);
                  if (!checked) {
                    savePrivacyGuardSettings({ enabled: false });
                  }
                }}
              />
            </Space>
            {renderPermissionBadge(cameraPermission)}
          </div>

          {privacySetupEnabled ? (
            <Space orientation="vertical" size={12} style={{ width: "100%" }}>
              <div>
                <Typography.Text strong style={{ display: "block", marginBottom: 4 }}>
                  What should be displayed when Privacy Protection triggers?
                </Typography.Text>
                <Select
                  aria-label="Decoy Screen Choice"
                  value={decoyChoice}
                  onChange={(val) => {
                    setDecoyChoice(val);
                    savePrivacyGuardSettings({ decoy: val });
                  }}
                  style={{ width: "100%", maxWidth: 280 }}
                  options={[
                    { value: "recipe", label: "Everyday Recipes (Default)" },
                    { value: "calculator", label: "Standard Calculator" },
                    { value: "notes", label: "Quick Notes" },
                  ]}
                />
              </div>
              <PrivacyGuardEnrollment
                mode="registration"
                onEnrolled={(meta) => {
                  setFaceEnrolled(meta.enrolled);
                  msgApi.success("Face enrolled locally on this device.");
                }}
                onDeleted={() => {
                  setFaceEnrolled(false);
                }}
              />
              <div>
                <Button
                  type="link"
                  style={{ paddingInline: 0 }}
                  onClick={() => {
                    setPrivacySetupEnabled(false);
                    savePrivacyGuardSettings({ enabled: false });
                    msgApi.info("Skipped Privacy Protection Setup. You can enable it anytime in Safety & Settings.");
                  }}
                >
                  Skip Setup for Now (enable later in Safety & Settings)
                </Button>
              </div>
            </Space>
          ) : (
            <Alert
              type="info"
              showIcon
              title="Optional — You can skip setup and enable it later"
              description="If you skip now, your account works normally and you can enroll your face anytime under Safety & Settings."
            />
          )}
        </Space>
      </Card>

      <Card>
        <Space orientation="vertical" size={16} style={{ width: "100%" }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
            <div>
              <Typography.Text strong style={{ display: "block", marginBottom: 6 }}>
                Preferred Language
              </Typography.Text>
              <Select
                value={lang}
                onChange={(v) => setLang(v as LanguageCode)}
                style={{ width: "100%" }}
                options={LANGUAGES.map((l) => ({ value: l.code, label: `${l.nativeLabel} (${l.label})` }))}
              />
            </div>
            <div>
              <Typography.Text strong style={{ display: "block", marginBottom: 6 }}>
                Region Band (Optional, Never GPS)
              </Typography.Text>
              <Select
                value={regionBand}
                onChange={setRegionBand}
                style={{ width: "100%" }}
                options={REGION_BANDS}
              />
            </div>
          </div>

          <Tabs
            items={[
              {
                key: "fayda",
                label: "Fayda Sandbox + Selfie",
                children: (
                  <Form layout="vertical" onFinish={submitFayda}>
                    <Form.Item
                      label="Test Fayda ID (Demo Only)"
                      name="fayda_id"
                      rules={[{ required: true, min: 4, message: "Enter any test ID e.g. FAYDA-DEMO-101" }]}
                    >
                      <Input placeholder="e.g. FAYDA-DEMO-101" size="large" />
                    </Form.Item>
                    <LiveSelfieCheck value={selfieResult} onChange={setSelfieResult} />
                    <Button
                      type="primary"
                      htmlType="submit"
                      size="large"
                      block
                      loading={submitting}
                      disabled={!selfieResult.confirmed}
                    >
                      Verify & Generate Anonymous Handle
                    </Button>
                  </Form>
                ),
              },
              {
                key: "vouch",
                label: "No Fayda ID? Partner Vouch",
                children: (
                  <Form layout="vertical" onFinish={submitVouch}>
                    <Alert
                      type="success"
                      style={{ marginBottom: 14 }}
                      title="Inclusive Access Route (FR-1.8)"
                      description="Women without a Fayda ID can register using a single-use vouch code issued by a vetted partner women's organization. Demo test code: EHIT-VOUCH-2026"
                    />
                    <Form.Item
                      label="Partner Vouch Code"
                      name="vouch_code"
                      rules={[{ required: true, min: 4, message: "Enter partner vouch code" }]}
                    >
                      <Input placeholder="EHIT-VOUCH-2026" size="large" />
                    </Form.Item>
                    <Button type="primary" htmlType="submit" size="large" block loading={submitting}>
                      Redeem Partner Vouch & Join
                    </Button>
                  </Form>
                ),
              },
            ]}
          />
        </Space>
      </Card>
    </div>
  );
}
