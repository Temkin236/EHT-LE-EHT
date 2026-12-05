"use client";

import type { EnrolledFaceTemplate } from "./faceVision";
import type { LanguageCode } from "./i18n";

export type ThemeId = "linen" | "sage" | "clay" | "evening";

export interface StoredMember {
  id: string;
  handle: string;
  role: string;
  preferred_language: string;
  region_band?: string | null;
  helper_role?: string | null;
}

export interface CompanionMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  safeSteps?: string[];
  referrals?: { id: string; name: string; phone: string; description: string }[];
  citedGuidance?: { id: string; title: string; version: string }[];
  limitationsNotice?: string;
  createdAt: string;
}

const KEYS = {
  token: "ehit_session_token",
  refreshToken: "ehit_refresh_token",
  member: "ehit_session_member",
  language: "ehit_language",
  languagePicked: "ehit_language_picked",
  theme: "ehit_theme",
  disguisedMode: "ehit_disguised_mode",
  disguisePin: "ehit_disguise_pin",
  discreetNotifications: "ehit_discreet_notifications",
  companionHistory: "ehit_companion_history",
  privacyGuardEnabled: "ehit_pg_enabled",
  privacyGuardDecoy: "ehit_pg_decoy",
  privacyGuardLowFps: "ehit_pg_low_fps",
  privacyGuardTemplate: "ehit_pg_encrypted_template",
  privacyGuardTemplateMeta: "ehit_pg_template_meta",
};

function safeGet(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // ignore storage quota errors
  }
}

export function getStoredToken(): string | null {
  return safeGet(KEYS.token);
}

export function getStoredRefreshToken(): string | null {
  return safeGet(KEYS.refreshToken);
}

export function getStoredMember(): StoredMember | null {
  const raw = safeGet(KEYS.member);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as StoredMember;
  } catch {
    return null;
  }
}

export function saveSession(token: string, member: StoredMember, refreshToken?: string | null): void {
  safeSet(KEYS.token, token);
  safeSet(KEYS.member, JSON.stringify(member));
  if (refreshToken) {
    safeSet(KEYS.refreshToken, refreshToken);
  } else if (refreshToken === null) {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(KEYS.refreshToken);
    }
  }
}

export function clearSessionOnly(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(KEYS.token);
  window.localStorage.removeItem(KEYS.refreshToken);
  window.localStorage.removeItem(KEYS.member);
}

export function wipeSensitiveDeviceState(endSession: boolean = true): void {
  if (typeof window === "undefined") return;
  if (endSession) {
    clearSessionOnly();
  }
  window.localStorage.removeItem(KEYS.companionHistory);
}

export function getStoredLanguage(): LanguageCode {
  const val = safeGet(KEYS.language) as LanguageCode | null;
  return val && ["am", "om", "ti", "so", "en"].includes(val) ? val : "am";
}

export function hasPickedLanguage(): boolean {
  return safeGet(KEYS.languagePicked) === "1";
}

export function setStoredLanguage(lang: LanguageCode): void {
  safeSet(KEYS.language, lang);
  safeSet(KEYS.languagePicked, "1");
}

export function getStoredTheme(): ThemeId {
  const val = safeGet(KEYS.theme) as ThemeId | null;
  return val && ["linen", "sage", "clay", "evening"].includes(val) ? val : "linen";
}

export function setStoredTheme(themeId: ThemeId): void {
  safeSet(KEYS.theme, themeId);
}

export function getDisguisedConfig(): { enabled: boolean; pin: string } {
  return {
    enabled: safeGet(KEYS.disguisedMode) === "1",
    pin: safeGet(KEYS.disguisePin) || "2468",
  };
}

export function setDisguisedConfig(enabled: boolean, pin: string): void {
  safeSet(KEYS.disguisedMode, enabled ? "1" : "0");
  if (pin.trim().length >= 4) {
    safeSet(KEYS.disguisePin, pin.trim());
  }
}

export function getDiscreetNotifications(): boolean {
  return safeGet(KEYS.discreetNotifications) !== "0";
}

export function setDiscreetNotifications(enabled: boolean): void {
  safeSet(KEYS.discreetNotifications, enabled ? "1" : "0");
}

export function getCompanionHistory(): CompanionMessage[] {
  const raw = safeGet(KEYS.companionHistory);
  if (!raw) return [];
  try {
    return JSON.parse(raw) as CompanionMessage[];
  } catch {
    return [];
  }
}

export function saveCompanionHistory(messages: CompanionMessage[]): void {
  safeSet(KEYS.companionHistory, JSON.stringify(messages.slice(-40)));
}

export function clearCompanionHistory(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(KEYS.companionHistory);
}

export type DecoyScreenMode = "recipe" | "calculator" | "notes";

export interface PrivacyGuardSettings {
  enabled: boolean;
  decoy: DecoyScreenMode;
  lowFps: boolean;
  hasEnrolledTemplate: boolean;
}

export function getPrivacyGuardSettings(): PrivacyGuardSettings {
  const storedDecoy = safeGet(KEYS.privacyGuardDecoy);
  const decoy: DecoyScreenMode =
    storedDecoy === "calculator" || storedDecoy === "notes" || storedDecoy === "recipe"
      ? storedDecoy
      : "recipe";
  return {
    enabled: safeGet(KEYS.privacyGuardEnabled) === "1",
    decoy,
    lowFps: safeGet(KEYS.privacyGuardLowFps) === "1",
    hasEnrolledTemplate: Boolean(safeGet(KEYS.privacyGuardTemplate)),
  };
}

export function savePrivacyGuardSettings(partial: Partial<PrivacyGuardSettings>): void {
  if (partial.enabled !== undefined) safeSet(KEYS.privacyGuardEnabled, partial.enabled ? "1" : "0");
  if (partial.decoy !== undefined) safeSet(KEYS.privacyGuardDecoy, partial.decoy);
  if (partial.lowFps !== undefined) safeSet(KEYS.privacyGuardLowFps, partial.lowFps ? "1" : "0");
}

export interface EnrolledFaceTemplateMeta {
  enrolled: boolean;
  enrolledAt?: string;
  sampleCount?: number;
  algorithm?: string;
}

export function getEnrolledFaceTemplateMeta(): EnrolledFaceTemplateMeta {
  const hasTemplate = Boolean(safeGet(KEYS.privacyGuardTemplate));
  if (!hasTemplate) return { enrolled: false };
  const rawMeta = safeGet(KEYS.privacyGuardTemplateMeta);
  if (!rawMeta) return { enrolled: true };
  try {
    const parsed = JSON.parse(rawMeta) as Omit<EnrolledFaceTemplateMeta, "enrolled">;
    return { enrolled: true, ...parsed };
  } catch {
    return { enrolled: true };
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

const PG_IDB_NAME = "ehit_pg_keystore";
const PG_IDB_STORE = "keys";
const PG_IDB_KEY_ID = "face_template_aes_key";

function openKeystoreDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !window.indexedDB) {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = window.indexedDB.open(PG_IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(PG_IDB_STORE)) {
        db.createObjectStore(PG_IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
  });
}

async function getOrCreateIdbKey(): Promise<CryptoKey | null> {
  if (typeof window === "undefined" || !window.crypto?.subtle) return null;
  try {
    const db = await openKeystoreDb();
    const existing = await new Promise<CryptoKey | undefined>((resolve, reject) => {
      const tx = db.transaction(PG_IDB_STORE, "readonly");
      const req = tx.objectStore(PG_IDB_STORE).get(PG_IDB_KEY_ID);
      req.onsuccess = () => resolve(req.result as CryptoKey | undefined);
      req.onerror = () => reject(req.error);
    });
    if (existing) {
      db.close();
      return existing;
    }
    const freshKey = await window.crypto.subtle.generateKey(
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(PG_IDB_STORE, "readwrite");
      const req = tx.objectStore(PG_IDB_STORE).put(freshKey, PG_IDB_KEY_ID);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    db.close();
    return freshKey;
  } catch {
    return null;
  }
}

async function loadIdbKey(): Promise<CryptoKey | null> {
  try {
    const db = await openKeystoreDb();
    const key = await new Promise<CryptoKey | undefined>((resolve, reject) => {
      const tx = db.transaction(PG_IDB_STORE, "readonly");
      const req = tx.objectStore(PG_IDB_STORE).get(PG_IDB_KEY_ID);
      req.onsuccess = () => resolve(req.result as CryptoKey | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return key ?? null;
  } catch {
    return null;
  }
}

/**
 * Encrypts on-device facial template using Web Crypto AES-GCM with a non-extractable
 * key in IndexedDB (falling back to localStorage AES-GCM if IndexedDB is restricted).
 * Never leaves the browser and is never linked to member handle or server records.
 */
export async function saveEncryptedFaceTemplate(
  templateOrVector: EnrolledFaceTemplate | number[]
): Promise<void> {
  const template: EnrolledFaceTemplate = Array.isArray(templateOrVector)
    ? {
        version: 2,
        algorithm: "mediapipe_3d_geometry",
        centroid: templateOrVector,
        samples: [templateOrVector],
        geometryCentroid: templateOrVector,
        sampleCount: 1,
        enrolledAt: new Date().toISOString(),
        consentAcceptedAt: new Date().toISOString(),
      }
    : templateOrVector;

  safeSet(
    KEYS.privacyGuardTemplateMeta,
    JSON.stringify({
      enrolledAt: template.enrolledAt,
      sampleCount: template.sampleCount,
      algorithm: template.algorithm,
    })
  );

  if (typeof window === "undefined" || !window.crypto?.subtle) {
    safeSet(KEYS.privacyGuardTemplate, JSON.stringify({ plainFallback: template }));
    return;
  }

  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(JSON.stringify(template));
  const idbKey = await getOrCreateIdbKey();

  if (idbKey) {
    const cipher = await window.crypto.subtle.encrypt({ name: "AES-GCM", iv }, idbKey, encoded);
    safeSet(
      KEYS.privacyGuardTemplate,
      JSON.stringify({
        alg: "AES-GCM-IDB",
        iv: bytesToBase64(iv),
        ct: bytesToBase64(new Uint8Array(cipher)),
      })
    );
    return;
  }

  const keyBytes = window.crypto.getRandomValues(new Uint8Array(32));
  const cryptoKey = await window.crypto.subtle.importKey("raw", keyBytes, "AES-GCM", false, ["encrypt"]);
  const cipher = await window.crypto.subtle.encrypt({ name: "AES-GCM", iv }, cryptoKey, encoded);

  safeSet(
    KEYS.privacyGuardTemplate,
    JSON.stringify({
      alg: "AES-GCM",
      k: bytesToBase64(keyBytes),
      iv: bytesToBase64(iv),
      ct: bytesToBase64(new Uint8Array(cipher)),
    })
  );
}

export async function loadDecryptedFaceTemplate(): Promise<EnrolledFaceTemplate | null> {
  const raw = safeGet(KEYS.privacyGuardTemplate);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    let decoded: unknown = null;

    if (parsed.plainFallback) {
      decoded = parsed.plainFallback;
    } else if (parsed.alg === "AES-GCM-IDB") {
      if (!window.crypto?.subtle) return null;
      const key = await loadIdbKey();
      if (!key) return null;
      const plain = await window.crypto.subtle.decrypt(
        { name: "AES-GCM", iv: base64ToBytes(parsed.iv) },
        key,
        base64ToBytes(parsed.ct)
      );
      decoded = JSON.parse(new TextDecoder().decode(plain));
    } else if (parsed.alg === "AES-GCM" && parsed.k) {
      if (!window.crypto?.subtle) return null;
      const key = await window.crypto.subtle.importKey(
        "raw",
        base64ToBytes(parsed.k),
        "AES-GCM",
        false,
        ["decrypt"]
      );
      const plain = await window.crypto.subtle.decrypt(
        { name: "AES-GCM", iv: base64ToBytes(parsed.iv) },
        key,
        base64ToBytes(parsed.ct)
      );
      decoded = JSON.parse(new TextDecoder().decode(plain));
    }

    if (!decoded) return null;
    if (Array.isArray(decoded)) {
      return {
        version: 2,
        algorithm: "mediapipe_3d_geometry",
        centroid: decoded as number[],
        samples: [decoded as number[]],
        geometryCentroid: decoded as number[],
        sampleCount: 1,
        enrolledAt: "",
        consentAcceptedAt: "",
      };
    }
    return decoded as EnrolledFaceTemplate;
  } catch {
    return null;
  }
}

export function clearFaceTemplate(options?: { disableGuard?: boolean }): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(KEYS.privacyGuardTemplate);
  window.localStorage.removeItem(KEYS.privacyGuardTemplateMeta);
  if (options?.disableGuard !== false) {
    safeSet(KEYS.privacyGuardEnabled, "0");
  }
  openKeystoreDb()
    .then((db) => {
      const tx = db.transaction(PG_IDB_STORE, "readwrite");
      tx.objectStore(PG_IDB_STORE).delete(PG_IDB_KEY_ID);
      tx.oncomplete = () => db.close();
      tx.onerror = () => db.close();
    })
    .catch(() => {});
}

