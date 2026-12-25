/**
 * Pure helpers for the desk pet's long-press slash-command menu.
 *
 * Kept out of the renderer so the menu model can be exercised without React
 * Native: this module depends only on pure TypeScript tables and merge helpers.
 *
 * @module paseo/pets/pet-slash-commands
 */

import {
  CLIENT_SLASH_COMMANDS,
  type ClientSlashCommand,
  type ClientSlashCommandKind,
} from "@/client-slash-commands";
import { mergeSlashCommandSources } from "@/plugins/client-slash-commands/model";

export type PetSlashCommandTab = "command" | "skill";
export type PetSlashCommandIconKind = "paseo" | "provider";
export type PetSlashCommandExecution = "immediate" | "confirm" | "insert";
export type PetSlashCommandOrigin = "client" | "provider";

/** A command as the daemon reports it (`listCommands`). */
export interface RemoteSlashCommand {
  readonly name: string;
  readonly description: string;
  readonly argumentHint?: string;
  readonly kind?: string;
}

export interface PetSlashCommand {
  readonly id: string;
  readonly name: string;
  readonly insert: string;
  readonly label: string;
  readonly tab: PetSlashCommandTab;
  readonly icon: PetSlashCommandIconKind;
  readonly execution: PetSlashCommandExecution;
  readonly origin: PetSlashCommandOrigin;
  readonly clientKind?: ClientSlashCommandKind;
}

export interface PetSlashCommandSections {
  readonly commands: readonly PetSlashCommand[];
  readonly skills: readonly PetSlashCommand[];
}

export interface BuildPetSlashCommandSectionsInput {
  readonly remote?: readonly RemoteSlashCommand[];
  readonly isDraftContext?: boolean;
}

/** Chinese labels for Paseo's built-in client-side slash commands. */
const CLIENT_COMMAND_LABELS: Readonly<Record<ClientSlashCommandKind, string>> = {
  "archive-agent": "归档当前会话",
  "replace-agent-with-draft": "清空并新建会话",
};

/** Chinese labels for common slash commands reported by agent providers. */
const KNOWN_COMMAND_LABELS: Readonly<Record<string, string>> = {
  exit: "归档当前会话",
  clear: "清空并新建会话",
  compact: "压缩上下文",
  plan: "计划模式",
  "grill-me": "深度访谈对齐方案",
  goal: "长期目标模式",
  goals: "查看目标列表",
  rewind: "回退对话",
  undo: "撤销上一步",
  model: "切换模型",
  mode: "切换模式",
  build: "构建模式",
  help: "查看帮助",
  status: "查看状态",
  stop: "停止当前回合",
  resume: "恢复会话",
  init: "初始化项目",
  review: "代码审查",
  test: "运行测试",
  commit: "提交改动",
  export: "导出会话日志",
  context: "查看上下文用量",
  usage: "查看额度用量",
  schedule: "定时与周期任务",
  boost: "深度增强模式",
  learn: "沉淀行为规则",
  teamwork: "多代理协作",
  swarm: "启动蜂群协作",
  browser: "浏览器操作",
  loop: "循环执行",
  debug: "排查调试",
  "extra-usage": "查看附加额度",
  heapdump: "导出内存快照",
  new: "新建会话",
  feedback: "记录会话反馈",
  permission: "切换权限与审批预设",
  advisor: "启用强模型顾问",
  agents: "管理子代理",
  autocompact: "设置自动压缩阈值",
  color: "设置输入框颜色",
  config: "按项修改设置",
  effort: "设置思考强度",
  fast: "切换快速模式",
  focus: "切换专注视图",
  import: "导入其他代理配置",
  insights: "生成会话分析报告",
  "list-agents": "查看可通信会话",
  mcp: "管理 MCP 服务",
  "output-style": "切换输出风格",
  recap: "生成一句话摘要",
  "reload-plugins": "重载会话插件",
  "reload-skills": "重载磁盘技能",
  rename: "重命名当前会话",
  "skill-doctor": "诊断闲置技能开销",
};

/** Chinese labels for common skills surfaced through slash commands. */
const KNOWN_SKILL_LABELS: Readonly<Record<string, string>> = {
  paseo: "Paseo 宿主与代理管理",
  "paseo-advisor": "召唤顾问给第二意见",
  "paseo-committee": "双专家根因分析",
  "paseo-handoff": "完整上下文交接任务",
  "paseo-help": "Paseo 使用与排障帮助",
  "paseo-plugin": "开发与管理 Paseo 插件",
  "paseo-ios-release": "跟版打包 iOS 安装包",
  "agent-browser": "本地无头浏览器调试",
  "agy-customizations": "自定义技能与插件指南",
  "antigravity-guide": "Antigravity 功能与计费指南",
  "chrome-extensions": "Chrome 扩展开发指南",
  conversations: "本地会话管理接口",
  "modern-web-guidance": "现代前端最佳实践",
  "run-workflow": "运行多代理编排脚本",
  "release-beta": "发布 Paseo 测试版",
  "release-stable": "发布 Paseo 正式版",
  "win-power": "Windows 远兮主机电源管理",
  swarm: "启动蜂群协作",
  swarm_monitor: "蜂群停滞巡检",
  swarm_narrator: "蜂群总览解说",
  swarm_pane: "蜂群概览面板",
  usage: "查看用量与额度",
  "create-statusline": "自定义状态栏",
  "deepseek-build-review": "DeepSeek 并行实现审查",
  imagegen: "AI 生成与编辑图片",
  "openai-docs": "OpenAI 文档与 API 问答",
  "review-agent": "只读代码缺陷审查",
  "skill-creator": "创建与更新技能",
  "skill-installer": "安装 Codex 技能",
  "match-settings-to-the-task": "按任务调整设置",
  "magpie-route-check": "核查 Magpie 路由通道",
  "dsh-doc": "查询 DSH 功能与插件文档",
  "dsh-orchestration": "DSH 多代理编排协作",
  "dsh-upgrade-plugin": "修复升级后 DSH 插件",
  office: "处理 Office 与 PDF 文件",
  automation: "设计后台定时自动化",
  document_deliverables: "生成交付文档",
  generative_ui: "生成交互式页面组件",
  "mcp-app-development": "开发 MCP 应用",
  memory: "查看与管理记忆",
  "migrate-agent-settings": "迁移代理配置与技能",
  "migrate-workflows": "迁移旧版工作流",
  "permissioned-github": "授权访问 GitHub",
  plugin: "管理与开发插件",
  theme: "定制界面主题",
  "ui-plugin-navigation": "导航界面插件面板",
  "auto-mode-setup": "配置自动审批环境",
  batch: "并行批量改码提 PR",
  "claude-api": "Claude API 与 SDK 参考",
  "claude-approvals": "审批策略配置指南",
  "code-review": "全面代码缺陷审查",
  dataviz: "数据图表可视化指南",
  "deep-research": "多源深度调研报告",
  "design-sync": "同步设计系统组件",
  doctor: "诊断修复 Claude 配置",
  "fewer-permission-prompts": "生成只读白名单降弹窗",
  "plugin-authoring": "编写 Claude 扩展模块",
  run: "启动并实测当前应用",
  "run-skill-generator": "生成项目运行技能",
  "security-review": "分支改动安全审查",
  simplify: "代码精简与重构清理",
  "store-screenshots": "刷新应用商店截图",
  "team-onboarding": "生成团队上手指南",
  "update-config": "配置 Hooks 与权限规则",
  verify: "端到端行为验收验证",
  "workflow-authoring": "编写工作流编排脚本",
  "workflow-launch-exec": "执行服务端工作流交接",
};

/**
 * Whitelist of slash commands that must stay in the "command" tab when a
 * provider does not distinguish `kind: "skill"` from `kind: "command"` (e.g.
 * Antigravity over ACP).
 */
const KNOWN_COMMAND_NAMES = new Set<string>([
  ...Object.keys(KNOWN_COMMAND_LABELS),
  "cost",
  "config",
  "doctor",
  "login",
  "logout",
  "mcp",
  "memory",
  "permissions",
  "diff",
  "fast",
  "hooks",
  "rename",
  "share",
  "stats",
  "theme",
  "todos",
  "upgrade",
  "fork",
  "cancel",
  "retry",
  "reset",
  "quit",
  "q",
  "version",
]);

/**
 * Non-destructive, argument-free remote commands that execute immediately while
 * preserving the user's current composer draft.
 */
const IMMEDIATE_REMOTE_COMMAND_NAMES = new Set<string>([
  "compact",
  "status",
  "help",
  "context",
  "usage",
  "extra-usage",
  "goals",
  "stop",
  "resume",
  "export",
  "undo",
  "heapdump",
  "recap",
  "reload-skills",
  "list-agents",
  "insights",
  "skill-doctor",
]);

/**
 * Built-in session/control commands that some providers (notably Claude Code's
 * flat command list) advertise with `kind: "skill"` even though they are native
 * slash commands rather than reusable skills.
 */
const BUILTIN_COMMANDS_MARKED_AS_SKILL = new Set<string>([
  "advisor",
  "agents",
  "autocompact",
  "color",
  "config",
  "effort",
  "fast",
  "focus",
  "goal",
  "import",
  "insights",
  "list-agents",
  "mcp",
  "model",
  "output-style",
  "recap",
  "reload-plugins",
  "reload-skills",
  "rename",
  "skill-doctor",
]);

const SKILL_DESCRIPTION_MAX_COMMAND_LENGTH = 80;
const SKILL_DESCRIPTION_MIN_ENGLISH_WORDS = 8;
const SKILL_TRIGGER_PHRASE_PATTERN =
  /\b(use when|activate for|use this skill|when the user asks?|only for)\b/i;
const ENGLISH_WORD_PATTERN = /[A-Za-z][A-Za-z0-9'-]*/g;

/** Collapse multi-line or padded text into one concise line. */
function singleLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function normalizeCommandName(rawName: string): string {
  return rawName.trim().replace(/^\/+/, "");
}

function isPaseoCommandName(name: string): boolean {
  return name === "paseo" || name.startsWith("paseo-");
}

function looksLikeSkillName(name: string): boolean {
  return (
    isPaseoCommandName(name) ||
    name.startsWith("release-") ||
    name.startsWith("agy-") ||
    name.startsWith("skill:") ||
    name.startsWith("skill-") ||
    name.startsWith("swarm_") ||
    name.includes("-browser") ||
    name.includes("-guide") ||
    name.includes("-guidance") ||
    name.includes("-extensions") ||
    name.includes("-extension") ||
    name.includes("-workflow") ||
    name.includes("-skill") ||
    name === "win-power"
  );
}

function looksLikeSkillDescription(description: string): boolean {
  const collapsed = singleLine(description);
  if (!collapsed) return false;
  if (collapsed.length > SKILL_DESCRIPTION_MAX_COMMAND_LENGTH) return true;
  if (SKILL_TRIGGER_PHRASE_PATTERN.test(collapsed)) return true;
  const englishWords = collapsed.match(ENGLISH_WORD_PATTERN);
  return (englishWords?.length ?? 0) >= SKILL_DESCRIPTION_MIN_ENGLISH_WORDS;
}

function isUsageQuotaCommand(command: RemoteSlashCommand): boolean {
  return command.name === "usage" && /\b(token usage|account quota)\b/i.test(command.description);
}

function isMisclassifiedBuiltinCommand(command: RemoteSlashCommand): boolean {
  if (isUsageQuotaCommand(command)) return true;
  if (!BUILTIN_COMMANDS_MARKED_AS_SKILL.has(command.name)) return false;
  const desc = singleLine(command.description);
  if (desc.length > 120) return false;
  if (SKILL_TRIGGER_PHRASE_PATTERN.test(desc)) return false;
  if (/\((?:user|project)\)\s*$/i.test(desc)) return false;
  return true;
}

/** Visual width of a menu label (ASCII = 1, CJK/full-width = 2) for clean short-to-long sorting. */
function labelDisplayWidth(text: string): number {
  let width = 0;
  for (const char of text) {
    width += (char.codePointAt(0) ?? 0) <= 0x7f ? 1 : 2;
  }
  return width;
}

function compareByLabelLength(a: PetSlashCommand, b: PetSlashCommand): number {
  const widthDiff = labelDisplayWidth(a.label) - labelDisplayWidth(b.label);
  if (widthDiff !== 0) return widthDiff;
  const charDiff = a.label.length - b.label.length;
  if (charDiff !== 0) return charDiff;
  const localeDiff = a.label.localeCompare(b.label, "zh-CN");
  if (localeDiff !== 0) return localeDiff;
  return a.name.localeCompare(b.name);
}

function resolveRemoteTab(command: RemoteSlashCommand): PetSlashCommandTab {
  if (isMisclassifiedBuiltinCommand(command)) {
    return "command";
  }
  if (command.kind?.trim().toLowerCase() === "skill") {
    return "skill";
  }
  if (KNOWN_COMMAND_NAMES.has(command.name)) {
    return "command";
  }
  if (Object.hasOwn(KNOWN_SKILL_LABELS, command.name)) {
    return "skill";
  }
  if (looksLikeSkillName(command.name)) {
    return "skill";
  }
  if (looksLikeSkillDescription(command.description)) {
    return "skill";
  }
  return "command";
}

function lookupLabel(table: Readonly<Record<string, string>>, key: string): string | undefined {
  return Object.hasOwn(table, key) ? table[key] : undefined;
}

function resolveRemoteLabel(command: RemoteSlashCommand, tab: PetSlashCommandTab): string {
  const known =
    tab === "skill"
      ? lookupLabel(KNOWN_SKILL_LABELS, command.name)
      : lookupLabel(KNOWN_COMMAND_LABELS, command.name);
  if (known) return known;
  return singleLine(command.description) || command.name;
}

function resolveRemoteExecution(name: string, tab: PetSlashCommandTab): PetSlashCommandExecution {
  if (tab === "skill") return "insert";
  return IMMEDIATE_REMOTE_COMMAND_NAMES.has(name) ? "immediate" : "insert";
}

function resolveClientExecution(
  kind: ClientSlashCommandKind,
  fallback: "immediate" | "insert",
): PetSlashCommandExecution {
  if (kind === "archive-agent" || kind === "replace-agent-with-draft") {
    return "confirm";
  }
  return fallback;
}

function dedupeRemoteCommands(
  remote: readonly RemoteSlashCommand[] | undefined,
): RemoteSlashCommand[] {
  const deduped: RemoteSlashCommand[] = [];
  const seenNames = new Set<string>();
  for (const command of remote ?? []) {
    const name = normalizeCommandName(command.name);
    if (!name || seenNames.has(name)) continue;
    seenNames.add(name);
    deduped.push({ ...command, name });
  }
  return deduped;
}

function toClientPetCommand(command: ClientSlashCommand): PetSlashCommand {
  return {
    id: `client:${command.name}`,
    name: command.name,
    insert: `/${command.name} `,
    label: CLIENT_COMMAND_LABELS[command.kind] ?? (singleLine(command.description) || command.name),
    tab: "command",
    icon: "paseo",
    execution: resolveClientExecution(command.kind, command.execution),
    origin: "client",
    clientKind: command.kind,
  };
}

function toRemotePetCommand(command: RemoteSlashCommand): PetSlashCommand {
  const tab = resolveRemoteTab(command);
  return {
    id: `provider:${command.name}`,
    name: command.name,
    insert: `/${command.name} `,
    label: resolveRemoteLabel(command, tab),
    tab,
    icon: isPaseoCommandName(command.name) ? "paseo" : "provider",
    execution: resolveRemoteExecution(command.name, tab),
    origin: "provider",
  };
}

/**
 * Build the two tabs (`commands` and `skills`) displayed in the desk pet's
 * long-press slash-command menu.
 */
export function buildPetSlashCommandSections(
  input?: BuildPetSlashCommandSectionsInput,
): PetSlashCommandSections {
  const isDraftContext = input?.isDraftContext ?? false;
  const merged = mergeSlashCommandSources({
    builtIn: CLIENT_SLASH_COMMANDS,
    plugins: [],
    provider: dedupeRemoteCommands(input?.remote),
    onPluginCollision() {},
  });

  const commands: PetSlashCommand[] = [];
  const skills: PetSlashCommand[] = [];

  for (const entry of merged) {
    if (entry.source === "built-in") {
      if (!isDraftContext) {
        commands.push(toClientPetCommand(entry.command));
      }
      continue;
    }

    if (entry.source !== "provider") {
      continue;
    }

    const item = toRemotePetCommand(entry.command);
    if (item.tab === "skill") {
      skills.push(item);
    } else {
      commands.push(item);
    }
  }

  commands.sort(compareByLabelLength);
  skills.sort(compareByLabelLength);

  return { commands, skills };
}
