/**
 * Execution strategy dispatcher for the desk pet's slash-command menu.
 *
 * Kept pure and dependency-injected so every execution path (`insert`,
 * `immediate` for plugin/provider, `confirm` for destructive client commands)
 * and edge case (draft context, disconnected host, mid-confirm session switch,
 * async failures) can be unit tested without React Native or live stores.
 *
 * @module paseo/pets/pet-command-execute
 */

import type { Agent } from "@/stores/session-store";
import type { PluginClientSlashCommand } from "@/plugins/client-slash-commands";
import { executePluginClientSlashCommand } from "@/plugins/client-slash-commands/model";
import type { ConfirmDialogInput } from "@/utils/confirm-dialog";
import type { PetSlashCommand } from "./pet-slash-commands";

export type PetCommandToastVariant = "success" | "warning" | "error";

export interface PetCommandExecutionContext {
  readonly serverId: string;
  readonly workspaceKey: string | null;
  readonly draftKey: string | null;
  readonly tabId: string | null;
  readonly agentId: string | null;
}

export interface PetCommandExecutionDeps {
  readonly insertText: (draftKey: string, text: string) => void;
  readonly showToast: (message: string, variant: PetCommandToastVariant) => void;
  readonly confirm: (input: ConfirmDialogInput) => Promise<boolean>;
  readonly findPluginCommand: (command: PetSlashCommand) => PluginClientSlashCommand | undefined;
  readonly sendAgentMessage: (input: {
    serverId: string;
    agentId: string;
    text: string;
  }) => Promise<void>;
  readonly isHostConnected: (serverId: string) => boolean;
  readonly hasClient: (serverId: string) => boolean;
  readonly getAgent: (serverId: string, agentId: string) => Agent | null;
  /** Re-reads the currently focused chat right after async confirmation. */
  readonly getCurrentTarget?: () => PetCommandExecutionContext;
  readonly unpinAgent: (workspaceKey: string, agentId: string) => void;
  readonly replaceTabWithDraft: (workspaceKey: string, tabId: string, agent: Agent) => void;
  readonly closeTab: (workspaceKey: string, tabId: string) => void;
  readonly archiveAgent: (input: { serverId: string; agentId: string }) => Promise<void>;
}

function formatErrorReason(error: unknown): string {
  if (error instanceof Error) {
    const message = error.message.trim();
    if (message.length > 0) return message;
  }
  if (typeof error === "string" && error.trim().length > 0) {
    return error.trim();
  }
  return "请稍后再试";
}

function resolveConfirmDialogInput(command: PetSlashCommand): ConfirmDialogInput {
  const isReplaceWithDraft =
    command.clientKind === "replace-agent-with-draft" || command.name === "clear";
  if (isReplaceWithDraft) {
    return {
      title: "清空并新建会话",
      message: "将归档当前会话并开启新草稿，确定继续吗？",
      confirmLabel: "确认",
      cancelLabel: "取消",
      destructive: true,
    };
  }
  return {
    title: "归档当前会话",
    message: "将归档并关闭当前会话标签，确定继续吗？",
    confirmLabel: "确认",
    cancelLabel: "取消",
    destructive: true,
  };
}

function isSameAgentTarget(
  initial: PetCommandExecutionContext,
  current: PetCommandExecutionContext,
): boolean {
  return (
    initial.serverId === current.serverId &&
    initial.workspaceKey === current.workspaceKey &&
    initial.tabId === current.tabId &&
    initial.agentId === current.agentId
  );
}

async function runPluginImmediateCommand(
  command: PetSlashCommand,
  deps: PetCommandExecutionDeps,
): Promise<void> {
  const pluginCommand = deps.findPluginCommand(command);
  if (!pluginCommand) {
    deps.showToast(`「${command.label}」当前不可用`, "warning");
    return;
  }

  let failed = false;
  await new Promise<void>((resolve) => {
    executePluginClientSlashCommand({
      command: {
        run: async (args: string) => {
          await pluginCommand.run(args);
          resolve();
        },
      },
      args: "",
      onError: (error) => {
        failed = true;
        deps.showToast(`执行「${command.label}」失败：${formatErrorReason(error)}`, "error");
        resolve();
      },
    });
  });

  if (!failed) {
    deps.showToast(`已执行：${command.label}`, "success");
  }
}

async function runProviderImmediateCommand(
  command: PetSlashCommand,
  context: PetCommandExecutionContext,
  deps: PetCommandExecutionDeps,
): Promise<void> {
  if (context.agentId === null) {
    if (context.draftKey !== null) {
      deps.insertText(context.draftKey, command.insert);
      deps.showToast("草稿尚未创建会话，已将命令填入输入框", "warning");
    } else {
      deps.showToast("先打开一个会话再执行该命令", "warning");
    }
    return;
  }

  if (
    !context.serverId ||
    !deps.hasClient(context.serverId) ||
    !deps.isHostConnected(context.serverId)
  ) {
    deps.showToast(`当前主机未连接，无法执行「${command.label}」`, "warning");
    return;
  }

  try {
    await deps.sendAgentMessage({
      serverId: context.serverId,
      agentId: context.agentId,
      text: `/${command.name}`,
    });
    deps.showToast(`已执行：${command.label}`, "success");
  } catch (error) {
    deps.showToast(`执行「${command.label}」失败：${formatErrorReason(error)}`, "error");
  }
}

async function runConfirmClientCommand(
  command: PetSlashCommand,
  context: PetCommandExecutionContext,
  deps: PetCommandExecutionDeps,
): Promise<void> {
  if (
    !context.serverId ||
    context.workspaceKey === null ||
    context.tabId === null ||
    context.agentId === null
  ) {
    deps.showToast("当前会话不可归档", "warning");
    return;
  }

  const initialAgent = deps.getAgent(context.serverId, context.agentId);
  if (!initialAgent || initialAgent.archivedAt !== null) {
    deps.showToast("当前会话不可归档", "warning");
    return;
  }

  let confirmed = false;
  try {
    confirmed = await deps.confirm(resolveConfirmDialogInput(command));
  } catch (error) {
    deps.showToast(`确认操作失败：${formatErrorReason(error)}`, "error");
    return;
  }
  if (!confirmed) {
    return;
  }

  // Guard against the focused session changing while the confirmation modal was open.
  const currentTarget = deps.getCurrentTarget?.();
  if (currentTarget && !isSameAgentTarget(context, currentTarget)) {
    deps.showToast("当前会话已切换，已取消操作", "warning");
    return;
  }

  const latestAgent = deps.getAgent(context.serverId, context.agentId);
  if (!latestAgent || latestAgent.archivedAt !== null) {
    deps.showToast("当前会话已不可用，已取消操作", "warning");
    return;
  }

  const isReplaceWithDraft =
    command.clientKind === "replace-agent-with-draft" || command.name === "clear";

  try {
    deps.unpinAgent(context.workspaceKey, context.agentId);
    if (isReplaceWithDraft) {
      deps.replaceTabWithDraft(context.workspaceKey, context.tabId, latestAgent);
    } else {
      deps.closeTab(context.workspaceKey, context.tabId);
    }
    await deps.archiveAgent({ serverId: context.serverId, agentId: context.agentId });
    deps.showToast(`已执行：${command.label}`, "success");
  } catch (error) {
    deps.showToast(`执行「${command.label}」失败：${formatErrorReason(error)}`, "error");
  }
}

/**
 * Dispatches a selected command from the desk pet menu according to its
 * `execution` strategy (`insert`, `immediate`, or `confirm`).
 */
export async function executePetSlashCommand(input: {
  readonly command: PetSlashCommand;
  readonly context: PetCommandExecutionContext;
  readonly deps: PetCommandExecutionDeps;
}): Promise<void> {
  const { command, context, deps } = input;

  if (command.execution === "insert") {
    if (context.draftKey === null) {
      deps.showToast("先打开一个会话或草稿，再填入命令", "warning");
      return;
    }
    deps.insertText(context.draftKey, command.insert);
    return;
  }

  if (command.execution === "confirm") {
    await runConfirmClientCommand(command, context, deps);
    return;
  }

  // execution === "immediate"
  if (command.origin === "plugin") {
    await runPluginImmediateCommand(command, deps);
    return;
  }
  if (command.origin === "provider") {
    await runProviderImmediateCommand(command, context, deps);
    return;
  }
  // Defensive fallback if a client command ever marks itself immediate.
  await runConfirmClientCommand(command, context, deps);
}
