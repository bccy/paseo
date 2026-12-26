import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { OverviewSummary } from "./model";

export type PaseoActionGroup =
  | "agent"
  | "workspace"
  | "terminal"
  | "changeRequest"
  | "schedule"
  | "provider"
  | "browser"
  | "other";

export interface ZhPaseoActionInfo {
  readonly label: string;
  readonly group: Exclude<PaseoActionGroup, "other">;
}

const ZH_PASEO_GROUP_LABELS: Readonly<Record<PaseoActionGroup, (count: number) => string>> = {
  agent: (count) => `智能体操作 ${count} 次`,
  workspace: (count) => `工作区操作 ${count} 次`,
  terminal: (count) => `终端操作 ${count} 次`,
  changeRequest: (count) => `变更请求操作 ${count} 次`,
  schedule: (count) => `定时任务操作 ${count} 次`,
  provider: (count) => `提供方操作 ${count} 次`,
  browser: (count) => `浏览器操作 ${count} 次`,
  other: (count) => `调用了 Paseo ${count} 次`,
};

/**
 * Chinese past-tense action labels and domain groups keyed by
 * `PASEO_TOOL_CATALOG[*].completedLabel`. Kept in this module rather than all 9
 * locale resource bundles so Chinese overview summaries localize and compact
 * Paseo tool calls without drifting upstream i18n key parity.
 */
export const ZH_PASEO_ACTION_INFO: Readonly<Record<string, ZhPaseoActionInfo>> = {
  // Agents
  "Created agent": { label: "创建了智能体", group: "agent" },
  "Sent message": { label: "发送了消息", group: "agent" },
  "Subscribed to agent": { label: "订阅了智能体", group: "agent" },
  "Unsubscribed from agent": { label: "取消订阅了智能体", group: "agent" },
  "Listed agent subscriptions": { label: "列出了智能体订阅", group: "agent" },
  "Checked agent": { label: "查看了智能体状态", group: "agent" },
  "Read agent activity": { label: "查看了智能体活动", group: "agent" },
  "Listed agents": { label: "列出了智能体", group: "agent" },
  "Updated agent": { label: "更新了智能体", group: "agent" },
  "Set agent mode": { label: "切换了智能体模式", group: "agent" },
  "Canceled agent": { label: "取消了智能体", group: "agent" },
  "Archived agent": { label: "归档了智能体", group: "agent" },
  "Killed agent": { label: "终止了智能体", group: "agent" },
  "Listed permissions": { label: "列出了待审批请求", group: "agent" },
  "Responded to permission": { label: "响应了审批请求", group: "agent" },

  // Workspaces and scripts
  "Created workspace": { label: "创建了工作区", group: "workspace" },
  "Listed hosts": { label: "列出了主机", group: "workspace" },
  "Listed workspaces": { label: "列出了工作区", group: "workspace" },
  "Inspected workspace": { label: "查看了工作区", group: "workspace" },
  "Renamed workspace": { label: "重命名了工作区", group: "workspace" },
  "Updated workspace": { label: "更新了工作区", group: "workspace" },
  "Archived workspace": { label: "归档了工作区", group: "workspace" },
  "Listed scripts": { label: "列出了脚本", group: "workspace" },
  "Started script": { label: "启动了脚本", group: "workspace" },
  "Stopped script": { label: "停止了脚本", group: "workspace" },

  // Terminals
  "Created terminal": { label: "创建了终端", group: "terminal" },
  "Listed terminals": { label: "列出了终端", group: "terminal" },
  "Read terminal": { label: "读取了终端", group: "terminal" },
  "Sent keys": { label: "发送了按键", group: "terminal" },
  "Killed terminal": { label: "关闭了终端", group: "terminal" },

  // Change requests
  "Watching change request": { label: "关注了变更请求", group: "changeRequest" },
  "Stopped watching change request": { label: "取消关注了变更请求", group: "changeRequest" },
  "Change request update": { label: "收到变更请求更新", group: "changeRequest" },

  // Schedules and heartbeats
  "Created schedule": { label: "创建了定时任务", group: "schedule" },
  "Created heartbeat": { label: "创建了心跳", group: "schedule" },
  "Updated schedule": { label: "更新了定时任务", group: "schedule" },
  "Listed schedules": { label: "列出了定时任务", group: "schedule" },
  "Inspected schedule": { label: "查看了定时任务", group: "schedule" },
  "Read schedule logs": { label: "读取了定时任务日志", group: "schedule" },
  "Ran schedule": { label: "运行了定时任务", group: "schedule" },
  "Paused schedule": { label: "暂停了定时任务", group: "schedule" },
  "Resumed schedule": { label: "恢复了定时任务", group: "schedule" },
  "Deleted schedule": { label: "删除了定时任务", group: "schedule" },
  "Deleted heartbeat": { label: "删除了心跳", group: "schedule" },

  // Providers
  "Listed providers": { label: "列出了提供方", group: "provider" },
  "Listed models": { label: "列出了模型", group: "provider" },
  "Listed profiles": { label: "列出了配置档", group: "provider" },
  "Inspected provider": { label: "查看了提供方", group: "provider" },

  // Browser
  "Listed browser hosts": { label: "列出了浏览器主机", group: "browser" },
  "Listed browser tabs": { label: "列出了浏览器标签页", group: "browser" },
  "Opened browser tab": { label: "打开了浏览器标签页", group: "browser" },
  "Closed browser tab": { label: "关闭了浏览器标签页", group: "browser" },
  Navigated: { label: "导航了页面", group: "browser" },
  "Went back": { label: "后退了页面", group: "browser" },
  "Went forward": { label: "前进了页面", group: "browser" },
  "Reloaded page": { label: "刷新了页面", group: "browser" },
  "Snapshotted page": { label: "抓取了页面快照", group: "browser" },
  "Took screenshot": { label: "截取了页面截图", group: "browser" },
  "Clicked element": { label: "点击了元素", group: "browser" },
  "Hovered element": { label: "悬停了元素", group: "browser" },
  "Dragged element": { label: "拖拽了元素", group: "browser" },
  "Filled field": { label: "填写了输入框", group: "browser" },
  "Selected option": { label: "选择了选项", group: "browser" },
  "Typed text": { label: "输入了文本", group: "browser" },
  "Pressed key": { label: "按下了按键", group: "browser" },
  "Uploaded files": { label: "上传了文件", group: "browser" },
  "Waited for page": { label: "等待了页面", group: "browser" },
  "Scrolled page": { label: "滚动了页面", group: "browser" },
  "Resized browser": { label: "调整了浏览器窗口", group: "browser" },
  "Read browser logs": { label: "读取了浏览器日志", group: "browser" },
  "Ran JavaScript": { label: "执行了 JavaScript", group: "browser" },
};

function isChineseLanguage(language: string | undefined): boolean {
  return typeof language === "string" && language.toLowerCase().startsWith("zh");
}

function getZhPaseoActionInfo(action: string): ZhPaseoActionInfo | undefined {
  return Object.hasOwn(ZH_PASEO_ACTION_INFO, action) ? ZH_PASEO_ACTION_INFO[action] : undefined;
}

function formatSinglePaseoAction(action: string, count: number, chinese: boolean): string {
  const localized = chinese
    ? (getZhPaseoActionInfo(action)?.label ?? action.toLocaleLowerCase())
    : action.toLocaleLowerCase();
  return count === 1 ? localized : `${localized} ×${count}`;
}

function formatPaseoActionParts(
  paseoActions: Readonly<Record<string, number>>,
  chinese: boolean,
): string[] {
  const entries = Object.entries(paseoActions).filter(([, count]) => count > 0);
  if (entries.length === 0) {
    return [];
  }
  if (!chinese || entries.length === 1) {
    return entries.map(([action, count]) => formatSinglePaseoAction(action, count, chinese));
  }

  // Keep single-line mobile summary badges readable when a turn invokes multiple
  // distinct Paseo tools: collapse multi-action domains into a short domain count,
  // and roll up 3+ distinct domains into a single Paseo total.
  const grouped = new Map<
    PaseoActionGroup,
    { entries: Array<[string, number]>; totalCount: number }
  >();
  let totalCalls = 0;

  for (const entry of entries) {
    const [action, count] = entry;
    totalCalls += count;
    const group: PaseoActionGroup = getZhPaseoActionInfo(action)?.group ?? "other";
    const bucket = grouped.get(group);
    if (bucket) {
      bucket.entries.push(entry);
      bucket.totalCount += count;
    } else {
      grouped.set(group, { entries: [entry], totalCount: count });
    }
  }

  if (grouped.size >= 3) {
    return [ZH_PASEO_GROUP_LABELS.other(totalCalls)];
  }

  const parts: string[] = [];
  for (const [group, bucket] of grouped) {
    if (bucket.entries.length === 1) {
      const [onlyAction, onlyCount] = bucket.entries[0]!;
      parts.push(formatSinglePaseoAction(onlyAction, onlyCount, true));
    } else {
      parts.push(ZH_PASEO_GROUP_LABELS[group](bucket.totalCount));
    }
  }
  return parts;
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
  parts.push(...formatPaseoActionParts(summary.paseoActions, chinese));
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
