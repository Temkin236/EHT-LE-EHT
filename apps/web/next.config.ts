import fs from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";

function readRootPublicEnv(): Record<string, string> {
  const result: Record<string, string> = {};
  const rootEnvPath = path.resolve(__dirname, "../../.env");
  if (!fs.existsSync(rootEnvPath)) return result;

  for (const rawLine of fs.readFileSync(rootEnvPath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    if (key !== "NEXT_PUBLIC_API_URL" && key !== "NEXT_PUBLIC_API_PORT") continue;
    let val = line.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (val) result[key] = val;
  }
  return result;
}

const rootPublicEnv = readRootPublicEnv();
const apiPort = process.env.NEXT_PUBLIC_API_PORT || rootPublicEnv.NEXT_PUBLIC_API_PORT || "8000";
const apiUrl =
  process.env.NEXT_PUBLIC_API_URL ||
  rootPublicEnv.NEXT_PUBLIC_API_URL ||
  `http://localhost:${apiPort}`;

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  env: {
    NEXT_PUBLIC_API_URL: apiUrl,
    NEXT_PUBLIC_API_PORT: apiPort,
  },
};

export default nextConfig;
