"use client";

export interface EvidenceAssessment {
  verdict?: "benign_no_need" | "needs_context" | "document_recommended";
  document_worthy?: boolean;
  report_recommended?: boolean;
  categories: string[];
  crisis_signals: string[];
  severity: string;
  confidence: number;
  reason: string;
  advice?: string;
  action_steps?: string[];
  model_used: string;
}

export interface EvidenceGuidance {
  title: string;
  steps: string[];
  reviewed_by: string;
  last_verified_at: string;
}

export interface EvidenceAnalysis {
  file_sha256: string;
  hash_source: "original_file" | "submitted_text";
  ocr_status: string;
  transcript_source: "manual" | "ocr";
  extracted_text: string;
  redacted_text: string;
  pii_types: string[];
  privacy_warnings: string[];
  assessment: EvidenceAssessment;
  guidance: EvidenceGuidance | null;
  privacy_note: string;
}

export interface EvidenceEntry extends EvidenceAnalysis {
  id: string;
  platform: string;
  occurred_at: string;
  captured_at: string;
  note: string;
  file_name?: string;
  file_type?: string;
  original_data_url?: string;
}

interface VaultEnvelope {
  salt: string;
  iv: string;
  ciphertext: string;
}

export interface VaultSession {
  vaultId: string;
  key: CryptoKey;
  salt: Uint8Array;
  entries: EvidenceEntry[];
}

const DB_NAME = "ehit-private-evidence";
const STORE_NAME = "vault";

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) request.result.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Could not open device storage."));
  });
}

async function readEnvelope(vaultId: string): Promise<VaultEnvelope | null> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(vaultId);
    request.onsuccess = () => {
      db.close();
      resolve((request.result as VaultEnvelope | undefined) || null);
    };
    request.onerror = () => {
      db.close();
      reject(request.error || new Error("Could not read device storage."));
    };
  });
}

async function writeEnvelope(vaultId: string, envelope: VaultEnvelope): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).put(envelope, vaultId);
    transaction.oncomplete = () => {
      db.close();
      resolve();
    };
    transaction.onerror = () => {
      db.close();
      reject(transaction.error || new Error("Could not save device storage."));
    };
  });
}

export async function deleteEvidenceVault(vaultId: string): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).delete(vaultId);
    transaction.oncomplete = () => { db.close(); resolve(); };
    transaction.onerror = () => { db.close(); reject(transaction.error || new Error("Could not delete the device vault.")); };
  });
}

async function deriveKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: new Uint8Array(salt), iterations: 210_000, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function unlockEvidenceVault(vaultId: string, passphrase: string): Promise<VaultSession> {
  if (passphrase.length < 8) throw new Error("Use a passphrase of at least 8 characters.");
  if (!globalThis.crypto?.subtle || !globalThis.indexedDB) {
    throw new Error("This browser does not support the private evidence vault.");
  }
  const envelope = await readEnvelope(vaultId);
  const salt = envelope ? base64ToBytes(envelope.salt) : crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveKey(passphrase, salt);
  if (!envelope) {
    const session = { vaultId, key, salt, entries: [] };
    await saveEvidenceVault(session);
    return session;
  }
  try {
    const plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: new Uint8Array(base64ToBytes(envelope.iv)) },
      key,
      new Uint8Array(base64ToBytes(envelope.ciphertext)),
    );
    const entries = JSON.parse(new TextDecoder().decode(plaintext)) as unknown;
    if (!Array.isArray(entries)) throw new Error("Invalid evidence vault data.");
    return { vaultId, key, salt, entries: entries as EvidenceEntry[] };
  } catch {
    throw new Error("The passphrase is incorrect or this device's vault is damaged.");
  }
}

export async function saveEvidenceVault(session: VaultSession): Promise<void> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(JSON.stringify(session.entries));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, session.key, plaintext);
  await writeEnvelope(session.vaultId, {
    salt: bytesToBase64(session.salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(ciphertext)),
  });
}
