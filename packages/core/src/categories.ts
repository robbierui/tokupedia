export const CATEGORIES = [
  { id: "points", label_ja: "ポイ活・ポイント" },
  { id: "money", label_ja: "お金" },
  { id: "telecom-infra", label_ja: "通信・インフラ" },
  { id: "shopping-food", label_ja: "買い物・外食" },
  { id: "travel-leisure", label_ja: "旅行・レジャー" },
  { id: "government", label_ja: "行政・自治体" },
  { id: "car", label_ja: "車" },
  { id: "housing", label_ja: "住まい" },
  { id: "subscription", label_ja: "サブスク・エンタメ" },
  { id: "parenting-education", label_ja: "子育て・教育" },
  { id: "pet", label_ja: "ペット" },
] as const;

export type CategoryId = (typeof CATEGORIES)[number]["id"];
