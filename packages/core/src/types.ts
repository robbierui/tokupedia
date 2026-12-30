import type { CategoryId } from "./categories";

export type ContentType = "deal" | "guide" | "calendar" | "reference";
export type Grade = "S" | "A" | "B" | "C";
export type DealStatus = "active" | "expired" | "archived";

export interface BaseContent {
  id: string;
  type: ContentType;
  title_ja: string;
  summary_ja: string;
  category: CategoryId;
  tags: string[];
  source_urls: string[];
  verified_at: string; // ISO date (JST)
  verified_by: string;
  risk_notes?: string[];
  related_ids?: string[];
}

export interface Deal extends BaseContent {
  type: "deal";
  merchant: string;
  grade: Grade;
  value_jpy_estimate?: number;
  start_at?: string; // ISO datetime with +09:00
  end_at?: string;
  region: string; // 全国 / 都道府県 / 市区町村
  eligibility: string[]; // 新規限定・在住・カード必須・自動更新 など
  steps: string[];
  status: DealStatus;
}

export interface Guide extends BaseContent {
  type: "guide";
  updated_at: string;
}
