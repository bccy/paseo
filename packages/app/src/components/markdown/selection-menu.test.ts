import { describe, expect, it } from "vitest";
import { resolveMarkdownSelectionMenuConfig } from "./selection-menu";

describe("resolveMarkdownSelectionMenuConfig", () => {
  it("returns Simplified Chinese labels for zh-CN and zh-Hans locales", () => {
    const zh = resolveMarkdownSelectionMenuConfig("zh-CN");
    expect(zh.copy?.label).toBe("复制");
    expect(zh.copyAsMarkdown?.label).toBe("复制为 Markdown");
    expect(zh.copyImageUrl?.label).toBe("复制图片链接");
    expect(resolveMarkdownSelectionMenuConfig("zh-Hans-CN")).toBe(zh);
  });

  it("keeps referential stability for identical locales and falls back to English", () => {
    const en = resolveMarkdownSelectionMenuConfig("en");
    expect(resolveMarkdownSelectionMenuConfig("en-US")).toBe(en);
    expect(resolveMarkdownSelectionMenuConfig(undefined)).toBe(en);
    expect(en.copyAsMarkdown?.label).toBe("Copy as Markdown");
  });
});
