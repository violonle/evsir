// 本地配置文件读写模块
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { BannerStyle } from "./wechat-html.ts";

export interface AppConfig {
  EVSIR_BASE_URL: string;
  EVSIR_COOKIE: string;
  LLM_API_BASE_URL: string;
  LLM_API_KEY: string;
  LLM_MODEL: string;
  LLM_TEMPERATURE: string;
  LLM_ENABLE_THINKING: string;
  WECHAT_BANNER_STYLE: BannerStyle;
}

const DEFAULT_CONFIG: AppConfig = {
  EVSIR_BASE_URL: "https://evsir.vip",
  EVSIR_COOKIE: "",
  LLM_API_BASE_URL: "https://api-maas.teleai.com.cn/v1/chat/completions",
  LLM_API_KEY: "",
  LLM_MODEL: "Xing4.1-Preview",
  LLM_TEMPERATURE: "0.7",
  LLM_ENABLE_THINKING: "false",
  WECHAT_BANNER_STYLE: "compact",
};

export function readPipelineConfig(rootDir: string): AppConfig {
  const cfg = { ...DEFAULT_CONFIG };
  const envPath = path.join(rootDir, ".env");
  if (!existsSync(envPath)) return cfg;
  const raw = readFileSync(envPath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim() as keyof AppConfig;
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (key in cfg) (cfg as any)[key] = val;
  }
  return cfg;
}

export function savePipelineConfig(rootDir: string, next: Partial<AppConfig>): AppConfig {
  const merged: AppConfig = { ...readPipelineConfig(rootDir), ...next };
  const envPath = path.join(rootDir, ".env");
  const lines = [
    `EVSIR_BASE_URL=${merged.EVSIR_BASE_URL}`,
    `EVSIR_COOKIE=${merged.EVSIR_COOKIE}`,
    ``,
    `LLM_API_BASE_URL=${merged.LLM_API_BASE_URL}`,
    `LLM_API_KEY=${merged.LLM_API_KEY}`,
    `LLM_MODEL=${merged.LLM_MODEL}`,
    `LLM_TEMPERATURE=${merged.LLM_TEMPERATURE}`,
    `LLM_ENABLE_THINKING=${merged.LLM_ENABLE_THINKING}`,
    ``,
    `WECHAT_BANNER_STYLE=${merged.WECHAT_BANNER_STYLE}`,
    ``,
  ];
  writeFileSync(envPath, lines.join("\n"), "utf8");
  return merged;
}
