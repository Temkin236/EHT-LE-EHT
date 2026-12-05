"use client";

import React, { useEffect, useState } from "react";
import { Alert, Button, Card, Checkbox, Form, Input, Select, Space, Switch, Tabs, Tag, Typography, message } from "antd";
import { CopyOutlined, EyeInvisibleOutlined, KeyOutlined, SafetyCertificateOutlined } from "@ant-design/icons";
import { useRouter } from "next/navigation";
import { ApiError, apiFetch, getErrorMessage } from "@/src/lib/api";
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

interface AuthResponse {
  access_token: string;
  refresh_token?: string | null;
  recovery_code?: string | null;
  member: StoredMember;
}

const FAYDA_NUMBER_RULES = [
  { required: true, message: "Enter your 16-digit Fayda number" },
  {
    validator: (_: unknown, value?: string) => {
      const cleaned = (value || "").replace(/[\s-]+/g, "");
      if (!cleaned || /^\d{16}$/.test(cleaned)) {
        return Promise.resolve();
      }
      return Promise.reject(new Error("Fayda number must be exactly 16 digits (e.g. 1234567890123456)"));
    },
  },
];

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
  const [activeTab, setActiveTab] = useState("fayda");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [duplicateConflict, setDuplicateConflict] = useState(false);
  const [registeredCreds, setRegisteredCreds] = useState<{ handle: string; recoveryCode: string } | null>(null);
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

  const completeNewRegistration = (res: AuthResponse, successText: string) => {
    saveSession(res.access_token, res.member, res.refresh_token);
    refreshMember();
    msgApi.success(successText);
    if (res.recovery_code) {
      setRegisteredCreds({ handle: res.member.handle, recoveryCode: res.recovery_code });
      return;
    }
    router.push("/app");
  };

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
      const text = "Please acknowledge the privacy disclosure before continuing.";
      setSubmitError(text);
      msgApi.warning(text);
      return;
    }
    if (!selfieResult.confirmed) {
      const text = "Please complete the live selfie liveness check first (FR-1.1).";
      setSubmitError(text);
      msgApi.warning(text);
      return;
    }
    if (!validatePrivacySetupBeforeSubmit()) return;

    setSubmitting(true);
    setSubmitError(null);
    setDuplicateConflict(false);
    try {
      const res = await apiFetch<AuthResponse>("/auth/verify/fayda-sandbox", {
        method: "POST",
        body: JSON.stringify({
          fayda_id: values.fayda_id.replace(/[\s-]+/g, ""),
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
      completeNewRegistration(res, `Verified! Your anonymous handle is ${res.member.handle}`);
    } catch (err) {
      const text = getErrorMessage(err, "Verification failed.");
      setSubmitError(text);
      setDuplicateConflict(err instanceof ApiError && err.status === 409);
      msgApi.error(text);
    } finally {
      setSubmitting(false);
    }
  };

  const submitVouch = async (values: { vouch_code: string }) => {
    if (!consent) {
      const text = "Please acknowledge the privacy disclosure before continuing.";
      setSubmitError(text);
      msgApi.warning(text);
      return;
    }
    if (!validatePrivacySetupBeforeSubmit()) return;

    setSubmitting(true);
    setSubmitError(null);
    setDuplicateConflict(false);
    try {
      const res = await apiFetch<AuthResponse>("/auth/verify/vouch", {
        method: "POST",
        body: JSON.stringify({
          vouch_code: values.vouch_code,
          preferred_language: lang,
          region_band: regionBand,
          consent_accepted: true,
        }),
      });
      applyPrivacyProtectionPreference();
      completeNewRegistration(res, `Partner vouch accepted! Your anonymous handle is ${res.member.handle}`);
    } catch (err) {
      const text = getErrorMessage(err, "Vouch verification failed.");
      setSubmitError(text);
      msgApi.error(text);
    } finally {
      setSubmitting(false);
    }
  };

  const submitMemberLogin = async (values: { handle: string; recovery_code: string }) => {
    setSubmitting(true);
    setSubmitError(null);
    setDuplicateConflict(false);
    try {
      const res = await apiFetch<AuthResponse>("/auth/member/login", {
        method: "POST",
        body: JSON.stringify(values),
      });
      saveSession(res.access_token, res.member, res.refresh_token);
      refreshMember();
      msgApi.success(`Welcome back, ${res.member.handle}`);
      router.push("/app");
    } catch (err) {
      const text = getErrorMessage(err, "Sign-in failed.");
      setSubmitError(text);
      msgApi.error(text);
    } finally {
      setSubmitting(false);
    }
  };

  const submitFaydaLogin = async (values: { fayda_id: string }) => {
    if (!selfieResult.confirmed) {
      const text = "Please complete the live selfie liveness check first (FR-1.1).";
      setSubmitError(text);
      msgApi.warning(text);
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    setDuplicateConflict(false);
    try {
      const res = await apiFetch<AuthResponse>("/auth/login/fayda-sandbox", {
        method: "POST",
        body: JSON.stringify({
          fayda_id: values.fayda_id.replace(/[\s-]+/g, ""),
          selfie_confirmed: selfieResult.confirmed,
          selfie_liveness_score: selfieResult.livenessScore,
          eligible_woman_or_girl: true,
        }),
      });
      saveSession(res.access_token, res.member, res.refresh_token);
      refreshMember();
      msgApi.success(`Welcome back, ${res.member.handle}`);
      router.push("/app");
    } catch (err) {
      const text = getErrorMessage(err, "Sign-in failed.");
      setSubmitError(text);
      msgApi.error(text);
    } finally {
      setSubmitting(false);
    }
  };

  const copyRecoveryDetails = async () => {
    if (!registeredCreds || typeof navigator === "undefined" || !navigator.clipboard) return;
    await navigator.clipboard.writeText(
      `Handle: ${registeredCreds.handle}\nRecovery Code: ${registeredCreds.recoveryCode}`
    );
    msgApi.success("Handle and recovery code copied.");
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
        {!registeredCreds && activeTab !== "signin" && (
          <Button
            icon={<KeyOutlined />}
            onClick={() => {
              setSubmitError(null);
              setDuplicateConflict(false);
              setActiveTab("signin");
            }}
          >
            Already verified? Sign back in
          </Button>
        )}
      </div>

      {registeredCreds && (
        <Card title="Save Your Returning Sign-In Details">
          <Space orientation="vertical" size={12} style={{ width: "100%" }}>
            <Alert
              type="success"
              showIcon
              title="Account Created — Save This Recovery Code Now"
              description="Your session stays signed in automatically with refresh tokens. Keep this handle and one-time recovery code if you ever clear your browser or use Quick Exit."
            />
            <div style={{ background: "var(--bg-canvas)", border: "1px solid var(--border)", padding: 12, borderRadius: 10 }}>
              <Typography.Paragraph style={{ marginBottom: 6 }}>
                <strong>Anonymous Handle:</strong> <Typography.Text code>{registeredCreds.handle}</Typography.Text>
              </Typography.Paragraph>
              <Typography.Paragraph style={{ marginBottom: 0 }}>
                <strong>Recovery Code:</strong> <Typography.Text code>{registeredCreds.recoveryCode}</Typography.Text>
              </Typography.Paragraph>
            </div>
            <Space wrap>
              <Button icon={<CopyOutlined />} onClick={copyRecoveryDetails}>
                Copy Details
              </Button>
              <Button type="primary" onClick={() => router.push("/app")}>
                Continue to Ehit Le Ehit
              </Button>
            </Space>
          </Space>
        </Card>
      )}

      {!registeredCreds && disclosure && activeTab !== "signin" && (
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

      {!registeredCreds && activeTab !== "signin" && (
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
                <div style={{ width: "100%" }}>
                  <Button
                    size="large"
                    block
                    style={{ minHeight: 52, fontWeight: 600 }}
                    onClick={() => {
                      setPrivacySetupEnabled(false);
                      savePrivacyGuardSettings({ enabled: false });
                      msgApi.info("Skipped Privacy Protection Setup. You can enable it anytime in Safety & Settings.");
                    }}
                  >
                    Skip Setup for Now
                  </Button>
                  <Typography.Text type="secondary" style={{ display: "block", marginTop: 8 }}>
                    You can enable it later in Safety &amp; Settings.
                  </Typography.Text>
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
      )}

      {!registeredCreds && (
      <Card>
        <Space orientation="vertical" size={16} style={{ width: "100%" }}>
          {activeTab !== "signin" && (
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
          )}

          {submitError && (
            <Alert
              type="error"
              showIcon
              closable
              onClose={() => {
                setSubmitError(null);
                setDuplicateConflict(false);
              }}
              title={activeTab === "signin" ? "Could not sign in" : "Verification could not be completed"}
              description={submitError}
              action={
                duplicateConflict ? (
                  <Button
                    size="small"
                    type="primary"
                    onClick={() => {
                      setSubmitError(null);
                      setDuplicateConflict(false);
                      setActiveTab("signin");
                    }}
                  >
                    Go to Sign-In
                  </Button>
                ) : undefined
              }
            />
          )}

          <Tabs
            activeKey={activeTab}
            onChange={(key) => {
              setActiveTab(key);
              setSubmitError(null);
              setDuplicateConflict(false);
            }}
            items={[
              {
                key: "fayda",
                label: "Fayda Sandbox + Selfie",
                children: (
                  <Form layout="vertical" onFinish={submitFayda}>
                    <Form.Item
                      label="Test Fayda Number (16 digits, Demo Only)"
                      name="fayda_id"
                      rules={FAYDA_NUMBER_RULES}
                    >
                      <Input placeholder="e.g. 1234567890123456" inputMode="numeric" maxLength={16} size="large" />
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
              {
                key: "signin",
                label: "Returning Member Sign-In",
                children: (
                  <Space orientation="vertical" size={14} style={{ width: "100%" }}>
                    <Alert
                      type="info"
                      showIcon
                      title="Sign Back Into Your Existing Anonymous Account"
                      description="Don't have a recovery code (or created your account earlier)? Use Existing Fayda ID + Selfie, then generate a Recovery Code anytime in Safety & Settings."
                    />
                    <Tabs
                      type="card"
                      defaultActiveKey="fayda-login"
                      items={[
                        {
                          key: "fayda-login",
                          label: "Existing Fayda ID + Selfie",
                          children: (
                            <Form layout="vertical" onFinish={submitFaydaLogin}>
                              <Form.Item
                                label="Existing Test Fayda Number (16 digits)"
                                name="fayda_id"
                                rules={FAYDA_NUMBER_RULES}
                              >
                                <Input placeholder="e.g. 1234567890123456" inputMode="numeric" maxLength={16} size="large" />
                              </Form.Item>
                              <LiveSelfieCheck value={selfieResult} onChange={setSelfieResult} />
                              <Button
                                type="primary"
                                size="large"
                                block
                                htmlType="submit"
                                loading={submitting}
                                disabled={!selfieResult.confirmed}
                              >
                                Sign In with Existing Fayda ID + Selfie
                              </Button>
                            </Form>
                          ),
                        },
                        {
                          key: "code-login",
                          label: "Handle + Recovery Code",
                          children: (
                            <Form layout="vertical" onFinish={submitMemberLogin}>
                              <Form.Item
                                label="Anonymous Handle"
                                name="handle"
                                rules={[{ required: true, min: 2, message: "Enter your handle (e.g. Zambaba-4447)" }]}
                              >
                                <Input placeholder="e.g. Zambaba-4447" size="large" />
                              </Form.Item>
                              <Form.Item
                                label="Recovery Code"
                                name="recovery_code"
                                rules={[{ required: true, min: 6, message: "Enter your EHIT-... recovery code" }]}
                              >
                                <Input.Password placeholder="EHIT-XXXX-XXXX-XXXX" size="large" />
                              </Form.Item>
                              <Button type="primary" htmlType="submit" size="large" block loading={submitting}>
                                Sign In with Handle & Recovery Code
                              </Button>
                            </Form>
                          ),
                        },
                      ]}
                    />
                  </Space>
                ),
              },
            ]}
          />
        </Space>
      </Card>
      )}
    </div>
  );
}
