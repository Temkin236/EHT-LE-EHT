"use client";

import React, { useEffect, useState } from "react";
import { Alert, Button, Card, Divider, Input, Modal, Select, Space, Switch, Tag, Typography, message } from "antd";
import { CopyOutlined, DeleteOutlined, DownloadOutlined, KeyOutlined, LockOutlined, ReloadOutlined, SettingOutlined } from "@ant-design/icons";
import Link from "next/link";
import { apiFetch, getErrorMessage } from "@/src/lib/api";
import { deleteEvidenceVault } from "@/src/lib/evidence-vault";
import { useEhitApp } from "@/src/components/AppShell";
import { ThemePicker } from "@/src/components/ThemePicker";
import { PrivacyGuardEnrollment } from "@/src/components/PrivacyGuard";
import {
  type CameraPermissionState,
  queryCameraPermission,
  subscribeCameraPermission,
} from "@/src/lib/camera";
import { LANGUAGES, type LanguageCode } from "@/src/lib/i18n";
import {
  clearFaceTemplate,
  type DecoyScreenMode,
  getDiscreetNotifications,
  getDisguisedConfig,
  getEnrolledFaceTemplateMeta,
  getPrivacyGuardSettings,
  savePrivacyGuardSettings,
  setDiscreetNotifications,
  setDisguisedConfig,
  wipeSensitiveDeviceState,
} from "@/src/lib/storage";

function permissionTag(state: CameraPermissionState) {
  switch (state) {
    case "granted":
      return <Tag color="green">Granted</Tag>;
    case "denied":
      return <Tag color="red">Denied</Tag>;
    case "unsupported":
      return <Tag color="orange">Unavailable on this device/browser</Tag>;
    default:
      return <Tag color="blue">Prompt (will ask on activation)</Tag>;
  }
}

export default function SettingsPage() {
  const { lang, setLang, themeId, setThemeId, member, refreshMember, lockToDecoy } = useEhitApp();
  const [disguised, setDisguised] = useState(false);
  const [pin, setPin] = useState("2468");
  const [discreetNotif, setDiscreetNotif] = useState(true);
  const [pgEnabled, setPgEnabled] = useState(false);
  const [pgDecoy, setPgDecoy] = useState<DecoyScreenMode>("recipe");
  const [pgLowFps, setPgLowFps] = useState(false);
  const [hasTemplate, setHasTemplate] = useState(false);
  const [cameraPerm, setCameraPerm] = useState<CameraPermissionState>("prompt");
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [rotatingCode, setRotatingCode] = useState(false);
  const [newRecoveryCode, setNewRecoveryCode] = useState<string | null>(null);
  const [msgApi, contextHolder] = message.useMessage();

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      const d = getDisguisedConfig();
      setDisguised(d.enabled);
      setPin(d.pin);
      setDiscreetNotif(getDiscreetNotifications());
      const pg = getPrivacyGuardSettings();
      setPgEnabled(pg.enabled);
      setPgDecoy(pg.decoy);
      setPgLowFps(pg.lowFps);
      setHasTemplate(getEnrolledFaceTemplateMeta().enrolled);
    });

    queryCameraPermission().then((state) => {
      if (active) setCameraPerm(state);
    });
    const unsubPerm = subscribeCameraPermission((state) => {
      if (active) setCameraPerm(state);
    });

    return () => {
      active = false;
      unsubPerm();
    };
  }, []);

  const saveDisguise = (nextEnabled: boolean, nextPin: string) => {
    if (nextPin.trim().length < 4) {
      msgApi.warning("Secret PIN must be at least 4 characters.");
      return;
    }
    setDisguised(nextEnabled);
    setPin(nextPin.trim());
    setDisguisedConfig(nextEnabled, nextPin.trim());
    refreshMember();
    msgApi.success("Disguised mode preferences updated.");
  };

  const exportData = async () => {
    try {
      const data = await apiFetch("/auth/me/export", { auth: true });
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "ehit-le-ehit-export.json";
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      msgApi.error(getErrorMessage(err, "Export failed."));
    }
  };

  const generateRecoveryCode = async () => {
    setRotatingCode(true);
    try {
      const res = await apiFetch<{ handle: string; recovery_code: string }>("/auth/me/recovery-code", {
        method: "POST",
        auth: true,
      });
      setNewRecoveryCode(res.recovery_code);
      msgApi.success("Generated a new recovery code. Save it somewhere safe.");
    } catch (err) {
      msgApi.error(getErrorMessage(err, "Could not generate a recovery code."));
    } finally {
      setRotatingCode(false);
    }
  };

  const copyRecoveryDetails = async () => {
    if (!member || !newRecoveryCode || typeof navigator === "undefined" || !navigator.clipboard) return;
    await navigator.clipboard.writeText(`Handle: ${member.handle}\nRecovery Code: ${newRecoveryCode}`);
    msgApi.success("Handle and recovery code copied.");
  };

  const deleteAccount = async () => {
    try {
      await apiFetch("/auth/me", { method: "DELETE", auth: true });
      let vaultDeleted = true;
      try {
        if (member) await deleteEvidenceVault(member.id);
      } catch {
        vaultDeleted = false;
      }
      wipeSensitiveDeviceState(true);
      clearFaceTemplate();
      refreshMember();
      setConfirmDeleteOpen(false);
      if (vaultDeleted) msgApi.success("Account, posts, and this device's evidence vault deleted.");
      else msgApi.warning("Server account deleted. This browser could not remove its encrypted vault; clear this site's browser data.");
    } catch (err) {
      msgApi.error(getErrorMessage(err, "Delete failed."));
    }
  };

  if (!member) {
    return (
      <div className="ehit-surface" style={{ display: "grid", gap: 14, maxWidth: 560 }}>
        <h1 className="ehit-display ehit-display--page">Member safety settings</h1>
        <Typography.Text type="secondary">Join to set up device privacy controls and manage your account.</Typography.Text>
        <Space wrap>
          <Link href="/onboarding"><Button type="primary" size="large">Join the community</Button></Link>
          <Link href="/resources"><Button size="large">Public support resources</Button></Link>
        </Space>
      </div>
    );
  }

  return (
    <div className="ehit-stack">
      {contextHolder}
      <div className="ehit-page-head">
        <div style={{ display: "grid", gap: 6 }}>
          <span className="ehit-eyebrow">Device discretion & account</span>
          <h1 className="ehit-display ehit-display--page">
            <SettingOutlined style={{ marginRight: 8, fontSize: 24, color: "var(--plum)" }} />
            Safety, Privacy & Device Controls
          </h1>
        </div>
      </div>

      <Card title="Appearance & Color Theme">
        <ThemePicker value={themeId} onChange={setThemeId} />
      </Card>

      <Card title="Interface Language">
        <Select
          value={lang}
          onChange={(v) => setLang(v as LanguageCode)}
          style={{ width: "100%", maxWidth: 340 }}
          options={LANGUAGES.map((l) => ({ value: l.code, label: `${l.nativeLabel} (${l.label})` }))}
        />
      </Card>

      <Card title={<><LockOutlined /> Disguised Mode & PIN Lock (FR-10.2, UX-4)</>}>
        <Space orientation="vertical" size={12} style={{ width: "100%" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <Typography.Text>Open as Neutral Calculator</Typography.Text>
            <Switch checked={disguised} onChange={(checked) => saveDisguise(checked, pin)} />
          </div>
          <Space wrap>
            <Input.Password
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="Secret unlock PIN (e.g. 2468)"
              style={{ width: 220 }}
            />
            <Button onClick={() => saveDisguise(disguised, pin)}>Save PIN</Button>
            <Button type="primary" ghost onClick={lockToDecoy}>Test Lock Screen Now</Button>
          </Space>
          <Divider style={{ margin: "8px 0" }} />
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <Typography.Text>Discreet notifications (show no content or app name — FR-10.3)</Typography.Text>
            <Switch
              checked={discreetNotif}
              onChange={(checked) => {
                setDiscreetNotif(checked);
                setDiscreetNotifications(checked);
              }}
            />
          </div>
        </Space>
      </Card>

      <Card title="Privacy Protection — On-Device Face Guard">
        <Space orientation="vertical" size={14} style={{ width: "100%" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <Typography.Text>Enable Privacy Protection</Typography.Text>
            <Switch
              aria-label="Enable Privacy Protection"
              checked={pgEnabled}
              onChange={(checked) => {
                if (checked && !hasTemplate) {
                  msgApi.info("Enroll your face below for identity verification, or use camera presence detection.");
                }
                setPgEnabled(checked);
                savePrivacyGuardSettings({ enabled: checked });
                refreshMember();
              }}
            />
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <Typography.Text>Battery-saver monitoring mode (lower frame rate)</Typography.Text>
            <Switch
              checked={pgLowFps}
              onChange={(checked) => {
                setPgLowFps(checked);
                savePrivacyGuardSettings({ lowFps: checked });
                refreshMember();
              }}
            />
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
            <Typography.Text>Camera permission status</Typography.Text>
            <Space size={6}>
              {permissionTag(cameraPerm)}
              <Button
                size="small"
                icon={<ReloadOutlined />}
                onClick={() => queryCameraPermission().then(setCameraPerm)}
              >
                Refresh
              </Button>
            </Space>
          </div>

          {cameraPerm === "denied" && (
            <Alert
              type="warning"
              showIcon
              title="Camera permission is blocked"
              description="When Privacy Protection is active and camera access is denied, sensitive screens stay covered by your decoy screen until you allow camera access in browser/device settings or unlock with your PIN."
            />
          )}

          <div>
            <Typography.Text style={{ display: "block", marginBottom: 4 }}>Decoy Screen</Typography.Text>
            <Select
              value={pgDecoy}
              onChange={(val) => {
                setPgDecoy(val);
                savePrivacyGuardSettings({ decoy: val });
                refreshMember();
                msgApi.success("Decoy screen updated.");
              }}
              style={{ width: "100%", maxWidth: 260 }}
              options={[
                { value: "recipe", label: "Everyday Recipes (Default)" },
                { value: "calculator", label: "Standard Calculator" },
                { value: "notes", label: "Quick Notes" },
              ]}
            />
          </div>

          <Divider style={{ margin: "4px 0" }} />

          <PrivacyGuardEnrollment
            mode="settings"
            onEnrolled={(meta) => {
              setHasTemplate(meta.enrolled);
              refreshMember();
              msgApi.success("Facial template saved locally.");
            }}
            onDeleted={() => {
              setHasTemplate(false);
              setPgEnabled(false);
              refreshMember();
              msgApi.info("Facial template deleted and Privacy Protection turned off.");
            }}
          />

          <Card size="small" style={{ background: "#FCFBF8" }} title="How your biometric information is processed">
            <Space orientation="vertical" size={6}>
              <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                • <strong>100% On-Device Processing:</strong> Face detection, 3D head-pose estimation (detecting when you
                turn away), and 128-dimension facial recognition run locally in your browser via MediaPipe and a local
                facial recognition model.
              </Typography.Text>
              <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                • <strong>No Photos or Server Uploads:</strong> Raw camera frames and photographs are never saved and
                never transmitted to any server. Only an AES-GCM encrypted mathematical descriptor is stored on this
                device.
              </Typography.Text>
              <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                • <strong>Mobile &amp; PWA Behavior:</strong> Mobile browsers pause webcam access when you switch apps or
                lock your phone. Whenever the app loses camera access or goes to the background, it keeps sensitive
                content hidden behind the decoy screen until your identity and forward gaze are verified again (or you
                enter your PIN).
              </Typography.Text>
              <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                • <strong>Known Limits:</strong> Privacy Protection defends against shoulder-surfing and casual snooping,
                not physical coercion where someone forces you to look at your phone or give up your PIN.
              </Typography.Text>
            </Space>
          </Card>
        </Space>
      </Card>

      {member && member.role === "member" && (
        <Card title={<><KeyOutlined /> Returning Sign-In & Recovery Code</>}>
          <Space orientation="vertical" size={12} style={{ width: "100%" }}>
            <Typography.Text type="secondary">
              Your anonymous handle is <Typography.Text code>{member.handle}</Typography.Text>. Generate a
              recovery code here if you created your account earlier or want to replace your old code.
            </Typography.Text>
            {newRecoveryCode && (
              <Alert
                type="success"
                showIcon
                title="Save This Recovery Code Now"
                description={
                  <Space orientation="vertical" size={4}>
                    <Typography.Text>
                      Handle: <Typography.Text code>{member.handle}</Typography.Text>
                    </Typography.Text>
                    <Typography.Text>
                      Recovery Code: <Typography.Text code>{newRecoveryCode}</Typography.Text>
                    </Typography.Text>
                  </Space>
                }
              />
            )}
            <Space wrap>
              <Button icon={<KeyOutlined />} loading={rotatingCode} onClick={generateRecoveryCode}>
                {newRecoveryCode ? "Rotate Recovery Code" : "Generate Recovery Code"}
              </Button>
              {newRecoveryCode && (
                <Button icon={<CopyOutlined />} onClick={copyRecoveryDetails}>
                  Copy Handle & Code
                </Button>
              )}
            </Space>
          </Space>
        </Card>
      )}

      {member && (
        <Card title="Your Data & Account Deletion (FR-1.5, PR-3)">
          <Space orientation="vertical" size={14} style={{ width: "100%" }}>
            <Alert
              type="warning"
              title="Permanent Deletion"
              description="Deleting your account removes your server account and content, device companion history, and this browser's encrypted evidence vault. Download any report or original screenshot you need before deleting."
            />
            <Space wrap>
              <Button icon={<DownloadOutlined />} onClick={exportData}>
                Export My Data (JSON)
              </Button>
              <Button danger icon={<DeleteOutlined />} onClick={() => setConfirmDeleteOpen(true)}>
                Delete My Account & Content
              </Button>
            </Space>
          </Space>
        </Card>
      )}

      <Modal
        open={confirmDeleteOpen}
        title="Delete Account Permanently?"
        okText="Delete Everything"
        okButtonProps={{ danger: true }}
        onOk={deleteAccount}
        onCancel={() => setConfirmDeleteOpen(false)}
      >
        <Typography.Text>
          This action cannot be undone. All your posts and consultations will be permanently deleted.
        </Typography.Text>
      </Modal>
    </div>
  );
}
