import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { OverviewSummary } from "./model";

/**
 * Chinese past-tense action labels keyed by `PASEO_TOOL_CATALOG[*].completedLabel`.
 * Kept in this module rather than all 9 locale resource bundles so Chinese overview
 * summaries localize Paseo tool calls without drifting upstream i18n key parity.
 */
export const ZH_PASEO_ACTION_LABELS: Readonly<Record<string, string>> = {
  // Agents
  "Created agent": "创建了智能体",
  "Sent message": "发送了消息",
  "Subscribed to agent": "订阅了智能体",
  "Unsubscribed from agent": "取消订阅了智能体",
  "Listed agent subscriptions": "列出了智能体订阅",
  "Checked agent": "查看了智能体状态",
  "Read agent activity": "查看了智能体活动",
  "Listed agents": "列出了智能体",
  "Updated agent": "更新了智能体",
  "Set agent mode": "切换了智能体模式",
  "Canceled agent": "取消了智能体",
  "Archived agent": "归档了智能体",
  "Killed agent": "终止了智能体",
  "Listed permissions": "列出了待审批请求",
  "Responded to permission": "响应了审批请求",

  // Workspaces and scripts
  "Created workspace": "创建了工作区",
  "Listed hosts": "列出了主机",
  "Listed workspaces": "列出了工作区",
  "Inspected workspace": "查看了工作区",
  "Renamed workspace": "重命名了工作区",
  "Updated workspace": "更新了工作区",
  "Archived workspace": "归档了工作区",
  "Listed scripts": "列出了脚本",
  "Started script": "启动了脚本",
  "Stopped script": "停止了脚本",

  // Terminals
  "Created terminal": "创建了终端",
  "Listed terminals": "列出了终端",
  "Read terminal": "读取了终端",
  "Sent keys": "发送了按键",
  "Killed terminal": "关闭了终端",

  // Change requests
  "Watching change request": "关注了变更请求",
  "Stopped watching change request": "取消关注了变更请求",
  "Change request update": "收到变更请求更新",

  // Schedules and heartbeats
  "Created schedule": "创建了定时任务",
  "Created heartbeat": "创建了心跳",
  "Updated schedule": "更新了定时任务",
  "Listed schedules": "列出了定时任务",
  "Inspected schedule": "查看了定时任务",
  "Read schedule logs": "读取了定时任务日志",
  "Ran schedule": "运行了定时任务",
  "Paused schedule": "暂停了定时任务",
  "Resumed schedule": "恢复了定时任务",
  "Deleted schedule": "删除了定时任务",
  "Deleted heartbeat": "删除了心跳",

  // Providers
  "Listed providers": "列出了提供方",
  "Listed models": "列出了模型",
  "Listed profiles": "列出了配置档",
  "Inspected provider": "查看了提供方",

  // Browser
  "Listed browser hosts": "列出了浏览器主机",
  "Listed browser tabs": "列出了浏览器标签页",
  "Opened browser tab": "打开了浏览器标签页",
  "Closed browser tab": "关闭了浏览器标签页",
  Navigated: "导航了页面",
  "Went back": "后退了页面",
  "Went forward": "前进了页面",
  "Reloaded page": "刷新了页面",
  "Snapshotted page": "抓取了页面快照",
  "Took screenshot": "截取了页面截图",
  "Clicked element": "点击了元素",
  "Hovered element": "悬停了元素",
  "Dragged element": "拖拽了元素",
  "Filled field": "填写了输入框",
  "Selected option": "选择了选项",
  "Typed text": "输入了文本",
  "Pressed key": "按下了按键",
  "Uploaded files": "上传了文件",
  "Waited for page": "等待了页面",
  "Scrolled page": "滚动了页面",
  "Resized browser": "调整了浏览器窗口",
  "Read browser logs": "读取了浏览器日志",
  "Ran JavaScript": "执行了 JavaScript",
};

function isChineseLanguage(language: string | undefined): boolean {
  return typeof language === "string" && language.toLowerCase().startsWith("zh");
}

function formatPaseoActionPart(action: string, count: number, chinese: boolean): string {
  const localized =
    chinese && Object.hasOwn(ZH_PASEO_ACTION_LABELS, action)
      ? (ZH_PASEO_ACTION_LABELS[action] ?? action.toLocaleLowerCase())
      : action.toLocaleLowerCase();
  return count === 1 ? localized : `${localized} ×${count}`;
}

function joinSummaryParts(parts: string[], conjunction: string, chinese: boolean): string {
  if (parts.length === 0) {
    return "";
  }
  if (chinese) {
    return parts.join("，");
  }
  let joined = parts[0] ?? "";
  if (parts.length === 2) {
    joined = `${parts[0]} ${conjunction} ${parts[1]}`;
  } else if (parts.length > 2) {
    joined = `${parts.slice(0, -1).join(", ")}, ${conjunction} ${parts.at(-1)}`;
  }
  const firstCharacter = joined[0];
  return firstCharacter ? `${firstCharacter.toLocaleUpperCase()}${joined.slice(1)}` : joined;
}

export function formatOverviewSummaryLabel(
  summary: OverviewSummary,
  t: (key: string, options?: Record<string, unknown>) => string,
  language: string | undefined,
  leadingParts: readonly string[] = [],
): string {
  const chinese = isChineseLanguage(language);
  const parts = [...leadingParts];
  const entries = [
    [summary.editedFileCount, "toolCallGroup.editedFiles"],
    [summary.commandCount, "toolCallGroup.commands"],
    [summary.readFileCount, "toolCallGroup.readFiles"],
    [summary.searchCount, "toolCallGroup.searches"],
    [summary.otherToolCount, "toolCallGroup.otherTools"],
  ] as const;
  for (const [count, key] of entries) {
    if (count > 0) {
      parts.push(t(`${key}.${count === 1 ? "one" : "other"}`, { count }));
    }
  }
  for (const [action, count] of Object.entries(summary.paseoActions)) {
    parts.push(formatPaseoActionPart(action, count, chinese));
  }
  // Reasoning stays in the details; it is not an action in a work summary.
  // Keep a label for a group containing only reasoning.
  if (parts.length === 0 && summary.thoughtCount > 0) return t("toolCallGroup.thought");
  return joinSummaryParts(parts, t("toolCallGroup.and"), chinese);
}

/**
 * One sentence of what a stretch of agent work did, such as "Edited 2 files and ran 3 commands".
 * Leading parts come first, for summaries that count more than tool calls.
 */
export function useOverviewSummaryLabel(
  summary: OverviewSummary,
  leadingParts: readonly string[] = [],
): string {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? i18n.language;
  return useMemo(
    () => formatOverviewSummaryLabel(summary, t, language, leadingParts),
    [language, leadingParts, summary, t],
  );
}
