import { PASEO_TOOL_CATALOG } from "@getpaseo/protocol/paseo-tool-presentation/catalog";
import { createInstance } from "i18next";
import { describe, expect, it } from "vitest";
import { en } from "@/i18n/resources/en";
import { zhCN } from "@/i18n/resources/zh-CN";
import { formatOverviewSummaryLabel, ZH_PASEO_ACTION_LABELS } from "./label";
import type { OverviewSummary } from "./model";

const EMPTY_SUMMARY: OverviewSummary = {
  thoughtCount: 0,
  editedFileCount: 0,
  commandCount: 0,
  readFileCount: 0,
  searchCount: 0,
  otherToolCount: 0,
  paseoActions: {},
};

async function createTranslator(language: "en" | "zh-CN") {
  const instance = createInstance();
  await instance.init({
    compatibilityJSON: "v4",
    lng: language,
    fallbackLng: "en",
    resources: {
      en: { translation: en },
      "zh-CN": { translation: zhCN },
    },
    interpolation: { escapeValue: false },
  });
  return instance.getFixedT(language);
}

describe("formatOverviewSummaryLabel", () => {
  it("covers every Paseo tool completedLabel in the Chinese lookup table", () => {
    const missing = Object.entries(PASEO_TOOL_CATALOG)
      .filter(([, entry]) => !Object.hasOwn(ZH_PASEO_ACTION_LABELS, entry.completedLabel))
      .map(([name, entry]) => `${name}: ${entry.completedLabel}`);
    expect(missing).toEqual([]);
  });

  it("localizes Paseo action labels and uses Chinese punctuation for zh-CN", async () => {
    const t = await createTranslator("zh-CN");
    const label = formatOverviewSummaryLabel(
      {
        ...EMPTY_SUMMARY,
        readFileCount: 1,
        paseoActions: {
          "Checked agent": 1,
          "Read agent activity": 2,
          "Subscribed to agent": 1,
        },
      },
      t,
      "zh-CN",
    );

    expect(label).toBe("读取了 1 个文件，查看了智能体状态，查看了智能体活动 ×2，订阅了智能体");
  });

  it("falls back to lowercase English for unknown Paseo actions in zh-CN", async () => {
    const t = await createTranslator("zh-CN");
    const label = formatOverviewSummaryLabel(
      {
        ...EMPTY_SUMMARY,
        readFileCount: 1,
        paseoActions: {
          "List worktrees": 1,
          toString: 1,
        },
      },
      t,
      "zh-CN",
    );

    expect(label).toBe("读取了 1 个文件，list worktrees，tostring");
  });

  it("keeps English formatting and action labels unchanged for en", async () => {
    const t = await createTranslator("en");
    const label = formatOverviewSummaryLabel(
      {
        ...EMPTY_SUMMARY,
        readFileCount: 1,
        paseoActions: {
          "Checked agent": 1,
          "Read agent activity": 2,
        },
      },
      t,
      "en",
    );

    expect(label).toBe("Read 1 file, checked agent, and read agent activity ×2");
  });

  it("falls back to thought label when only reasoning is present", async () => {
    const t = await createTranslator("zh-CN");
    expect(formatOverviewSummaryLabel({ ...EMPTY_SUMMARY, thoughtCount: 2 }, t, "zh-CN")).toBe(
      "已思考",
    );
  });
});
