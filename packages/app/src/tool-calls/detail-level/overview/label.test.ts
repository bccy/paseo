import { PASEO_TOOL_CATALOG } from "@getpaseo/protocol/paseo-tool-presentation/catalog";
import { createInstance } from "i18next";
import { describe, expect, it } from "vitest";
import { en } from "@/i18n/resources/en";
import { zhCN } from "@/i18n/resources/zh-CN";
import { formatOverviewSummaryLabel, ZH_PASEO_ACTION_INFO } from "./label";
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
      .filter(([, entry]) => !Object.hasOwn(ZH_PASEO_ACTION_INFO, entry.completedLabel))
      .map(([name, entry]) => `${name}: ${entry.completedLabel}`);
    expect(missing).toEqual([]);
  });

  it("shows the specific localized action when only one Paseo action type is called", async () => {
    const t = await createTranslator("zh-CN");
    expect(
      formatOverviewSummaryLabel(
        {
          ...EMPTY_SUMMARY,
          readFileCount: 1,
          paseoActions: { "Checked agent": 1 },
        },
        t,
        "zh-CN",
      ),
    ).toBe("读取了 1 个文件，查看了智能体状态");

    expect(
      formatOverviewSummaryLabel(
        {
          ...EMPTY_SUMMARY,
          readFileCount: 1,
          paseoActions: { "Read agent activity": 3 },
        },
        t,
        "zh-CN",
      ),
    ).toBe("读取了 1 个文件，查看了智能体活动 ×3");
  });

  it("collapses multiple distinct Paseo actions in the same domain into a compact Chinese count", async () => {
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

    expect(label).toBe("读取了 1 个文件，智能体操作 4 次");
  });

  it("keeps up to two distinct Paseo domains compact while preserving single-action specificity", async () => {
    const t = await createTranslator("zh-CN");
    expect(
      formatOverviewSummaryLabel(
        {
          ...EMPTY_SUMMARY,
          editedFileCount: 2,
          paseoActions: {
            "Checked agent": 1,
            "Read agent activity": 2,
            "Opened browser tab": 1,
            "Clicked element": 3,
          },
        },
        t,
        "zh-CN",
      ),
    ).toBe("编辑了 2 个文件，智能体操作 3 次，浏览器操作 4 次");

    expect(
      formatOverviewSummaryLabel(
        {
          ...EMPTY_SUMMARY,
          paseoActions: {
            "Read terminal": 1,
            "Checked agent": 2,
            "Subscribed to agent": 1,
          },
        },
        t,
        "zh-CN",
      ),
    ).toBe("读取了终端，智能体操作 3 次");
  });

  it("rolls up three or more Paseo domains into a single Paseo call count in zh-CN", async () => {
    const t = await createTranslator("zh-CN");
    const label = formatOverviewSummaryLabel(
      {
        ...EMPTY_SUMMARY,
        readFileCount: 1,
        paseoActions: {
          "Checked agent": 2,
          "Read terminal": 1,
          "Clicked element": 3,
        },
      },
      t,
      "zh-CN",
    );

    expect(label).toBe("读取了 1 个文件，调用了 Paseo 6 次");
  });

  it("handles unknown Paseo actions safely without prototype hits in zh-CN", async () => {
    const t = await createTranslator("zh-CN");
    expect(
      formatOverviewSummaryLabel(
        {
          ...EMPTY_SUMMARY,
          readFileCount: 1,
          paseoActions: { "List worktrees": 1 },
        },
        t,
        "zh-CN",
      ),
    ).toBe("读取了 1 个文件，list worktrees");

    expect(
      formatOverviewSummaryLabel(
        {
          ...EMPTY_SUMMARY,
          readFileCount: 1,
          paseoActions: {
            "List worktrees": 1,
            toString: 2,
          },
        },
        t,
        "zh-CN",
      ),
    ).toBe("读取了 1 个文件，调用了 Paseo 3 次");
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
