import { describe, expect, it, vi } from "vitest";
import type { Agent } from "@/stores/session-store";
import type { PluginClientSlashCommand } from "@/plugins/client-slash-commands";
import type { PetSlashCommand } from "./pet-slash-commands";
import {
  executePetSlashCommand,
  type PetCommandExecutionContext,
  type PetCommandExecutionDeps,
} from "./pet-command-execute";

function makeAgent(overrides: Partial<Agent> = {}): Agent {
  return {
    id: "agent-1",
    serverId: "srv-1",
    provider: "antigravity",
    cwd: "/repo",
    workspaceId: "ws-1",
    archivedAt: null,
    options: {},
    ...overrides,
  } as Agent;
}

function makeContext(
  overrides: Partial<PetCommandExecutionContext> = {},
): PetCommandExecutionContext {
  return {
    serverId: "srv-1",
    workspaceKey: "srv-1:ws-1",
    draftKey: "draft:srv-1:agent-1",
    tabId: "tab-1",
    agentId: "agent-1",
    ...overrides,
  };
}

function makeDeps(overrides: Partial<PetCommandExecutionDeps> = {}): PetCommandExecutionDeps {
  return {
    insertText: vi.fn(),
    showToast: vi.fn(),
    confirm: vi.fn(async () => true),
    findPluginCommand: vi.fn(() => undefined),
    sendAgentMessage: vi.fn(async () => {}),
    isHostConnected: vi.fn(() => true),
    hasClient: vi.fn(() => true),
    getAgent: vi.fn(() => makeAgent()),
    unpinAgent: vi.fn(),
    replaceTabWithDraft: vi.fn(),
    closeTab: vi.fn(),
    archiveAgent: vi.fn(async () => {}),
    ...overrides,
  };
}

describe("executePetSlashCommand", () => {
  it("inserts text for insert-strategy commands and skills", async () => {
    const deps = makeDeps();
    const command: PetSlashCommand = {
      id: "provider:plan",
      name: "plan",
      insert: "/plan ",
      label: "计划模式",
      tab: "command",
      icon: "provider",
      execution: "insert",
      origin: "provider",
    };

    await executePetSlashCommand({ command, context: makeContext(), deps });

    expect(deps.insertText).toHaveBeenCalledWith("draft:srv-1:agent-1", "/plan ");
    expect(deps.sendAgentMessage).not.toHaveBeenCalled();
    expect(deps.showToast).not.toHaveBeenCalled();
  });

  it("shows warning toast when insert command has no focused draft", async () => {
    const deps = makeDeps();
    const command: PetSlashCommand = {
      id: "provider:paseo-advisor",
      name: "paseo-advisor",
      insert: "/paseo-advisor ",
      label: "召唤顾问给第二意见",
      tab: "skill",
      icon: "paseo",
      execution: "insert",
      origin: "provider",
    };

    await executePetSlashCommand({
      command,
      context: makeContext({ draftKey: null }),
      deps,
    });

    expect(deps.insertText).not.toHaveBeenCalled();
    expect(deps.showToast).toHaveBeenCalledWith("先打开一个会话或草稿，再填入命令", "warning");
  });

  it("executes immediate provider commands without touching the draft", async () => {
    const deps = makeDeps();
    const command: PetSlashCommand = {
      id: "provider:compact",
      name: "compact",
      insert: "/compact ",
      label: "压缩上下文",
      tab: "command",
      icon: "provider",
      execution: "immediate",
      origin: "provider",
    };

    await executePetSlashCommand({ command, context: makeContext(), deps });

    expect(deps.insertText).not.toHaveBeenCalled();
    expect(deps.sendAgentMessage).toHaveBeenCalledWith({
      serverId: "srv-1",
      agentId: "agent-1",
      text: "/compact",
    });
    expect(deps.showToast).toHaveBeenCalledWith("已执行：压缩上下文", "success");
  });

  it("falls back to inserting into draft when immediate provider command is tapped in draft context", async () => {
    const deps = makeDeps();
    const command: PetSlashCommand = {
      id: "provider:status",
      name: "status",
      insert: "/status ",
      label: "查看状态",
      tab: "command",
      icon: "provider",
      execution: "immediate",
      origin: "provider",
    };

    await executePetSlashCommand({
      command,
      context: makeContext({ agentId: null, draftKey: "draft:srv-1:tab-1:draft_1" }),
      deps,
    });

    expect(deps.sendAgentMessage).not.toHaveBeenCalled();
    expect(deps.insertText).toHaveBeenCalledWith("draft:srv-1:tab-1:draft_1", "/status ");
    expect(deps.showToast).toHaveBeenCalledWith("草稿尚未创建会话，已将命令填入输入框", "warning");
  });

  it("warns without overwriting draft when host is disconnected", async () => {
    const deps = makeDeps({ isHostConnected: vi.fn(() => false) });
    const command: PetSlashCommand = {
      id: "provider:status",
      name: "status",
      insert: "/status ",
      label: "查看状态",
      tab: "command",
      icon: "provider",
      execution: "immediate",
      origin: "provider",
    };

    await executePetSlashCommand({ command, context: makeContext(), deps });

    expect(deps.insertText).not.toHaveBeenCalled();
    expect(deps.sendAgentMessage).not.toHaveBeenCalled();
    expect(deps.showToast).toHaveBeenCalledWith("当前主机未连接，无法执行「查看状态」", "warning");
  });

  it("shows error toast when immediate provider send rejects", async () => {
    const deps = makeDeps({
      sendAgentMessage: vi.fn(async () => {
        throw new Error("timeout");
      }),
    });
    const command: PetSlashCommand = {
      id: "provider:compact",
      name: "compact",
      insert: "/compact ",
      label: "压缩上下文",
      tab: "command",
      icon: "provider",
      execution: "immediate",
      origin: "provider",
    };

    await executePetSlashCommand({ command, context: makeContext(), deps });

    expect(deps.showToast).toHaveBeenCalledWith("执行「压缩上下文」失败：timeout", "error");
  });

  it("executes immediate plugin command without touching draft and reports success", async () => {
    const run = vi.fn(async () => {});
    const pluginCommand: PluginClientSlashCommand = {
      pluginId: "plugin-a",
      name: "sync",
      description: "同步",
      argumentHint: "",
      run,
    };
    const deps = makeDeps({ findPluginCommand: vi.fn(() => pluginCommand) });
    const command: PetSlashCommand = {
      id: "plugin:plugin-a:sync",
      name: "sync",
      insert: "/sync ",
      label: "同步",
      tab: "command",
      icon: "provider",
      execution: "immediate",
      origin: "plugin",
      pluginId: "plugin-a",
    };

    await executePetSlashCommand({ command, context: makeContext(), deps });

    expect(run).toHaveBeenCalledWith("");
    expect(deps.insertText).not.toHaveBeenCalled();
    expect(deps.showToast).toHaveBeenCalledWith("已执行：同步", "success");
  });

  it("shows only error toast when immediate plugin command fails", async () => {
    const pluginCommand: PluginClientSlashCommand = {
      pluginId: "plugin-a",
      name: "sync",
      description: "同步",
      argumentHint: "",
      run: vi.fn(async () => {
        throw new Error("boom");
      }),
    };
    const deps = makeDeps({ findPluginCommand: vi.fn(() => pluginCommand) });
    const command: PetSlashCommand = {
      id: "plugin:plugin-a:sync",
      name: "sync",
      insert: "/sync ",
      label: "同步",
      tab: "command",
      icon: "provider",
      execution: "immediate",
      origin: "plugin",
      pluginId: "plugin-a",
    };

    await executePetSlashCommand({ command, context: makeContext(), deps });

    expect(deps.showToast).toHaveBeenCalledTimes(1);
    expect(deps.showToast).toHaveBeenCalledWith("执行「同步」失败：boom", "error");
  });

  it("leaves draft and session untouched when confirm dialog is cancelled", async () => {
    const deps = makeDeps({ confirm: vi.fn(async () => false) });
    const command: PetSlashCommand = {
      id: "client:clear",
      name: "clear",
      insert: "/clear ",
      label: "清空并新建会话",
      tab: "command",
      icon: "paseo",
      execution: "confirm",
      origin: "client",
      clientKind: "replace-agent-with-draft",
    };

    await executePetSlashCommand({ command, context: makeContext(), deps });

    expect(deps.confirm).toHaveBeenCalledWith({
      title: "清空并新建会话",
      message: "将归档当前会话并开启新草稿，确定继续吗？",
      confirmLabel: "确认",
      cancelLabel: "取消",
      destructive: true,
    });
    expect(deps.unpinAgent).not.toHaveBeenCalled();
    expect(deps.replaceTabWithDraft).not.toHaveBeenCalled();
    expect(deps.archiveAgent).not.toHaveBeenCalled();
    expect(deps.insertText).not.toHaveBeenCalled();
  });

  it("runs /clear standard flow after confirmation without touching draft", async () => {
    const agent = makeAgent();
    const deps = makeDeps({ getAgent: vi.fn(() => agent) });
    const command: PetSlashCommand = {
      id: "client:clear",
      name: "clear",
      insert: "/clear ",
      label: "清空并新建会话",
      tab: "command",
      icon: "paseo",
      execution: "confirm",
      origin: "client",
      clientKind: "replace-agent-with-draft",
    };

    await executePetSlashCommand({ command, context: makeContext(), deps });

    expect(deps.unpinAgent).toHaveBeenCalledWith("srv-1:ws-1", "agent-1");
    expect(deps.replaceTabWithDraft).toHaveBeenCalledWith("srv-1:ws-1", "tab-1", agent);
    expect(deps.closeTab).not.toHaveBeenCalled();
    expect(deps.archiveAgent).toHaveBeenCalledWith({ serverId: "srv-1", agentId: "agent-1" });
    expect(deps.showToast).toHaveBeenCalledWith("已执行：清空并新建会话", "success");
  });

  it("runs /exit standard flow after confirmation", async () => {
    const deps = makeDeps();
    const command: PetSlashCommand = {
      id: "client:exit",
      name: "exit",
      insert: "/exit ",
      label: "归档当前会话",
      tab: "command",
      icon: "paseo",
      execution: "confirm",
      origin: "client",
      clientKind: "archive-agent",
    };

    await executePetSlashCommand({ command, context: makeContext(), deps });

    expect(deps.confirm).toHaveBeenCalledWith({
      title: "归档当前会话",
      message: "将归档并关闭当前会话标签，确定继续吗？",
      confirmLabel: "确认",
      cancelLabel: "取消",
      destructive: true,
    });
    expect(deps.unpinAgent).toHaveBeenCalledWith("srv-1:ws-1", "agent-1");
    expect(deps.closeTab).toHaveBeenCalledWith("srv-1:ws-1", "tab-1");
    expect(deps.replaceTabWithDraft).not.toHaveBeenCalled();
    expect(deps.archiveAgent).toHaveBeenCalledWith({ serverId: "srv-1", agentId: "agent-1" });
    expect(deps.showToast).toHaveBeenCalledWith("已执行：归档当前会话", "success");
  });

  it("aborts confirm action if the focused session changed while waiting for confirmation", async () => {
    const initialContext = makeContext({ agentId: "agent-1", tabId: "tab-1" });
    const switchedContext = makeContext({ agentId: "agent-2", tabId: "tab-2" });
    const deps = makeDeps({
      getCurrentTarget: vi.fn(() => switchedContext),
    });
    const command: PetSlashCommand = {
      id: "client:exit",
      name: "exit",
      insert: "/exit ",
      label: "归档当前会话",
      tab: "command",
      icon: "paseo",
      execution: "confirm",
      origin: "client",
      clientKind: "archive-agent",
    };

    await executePetSlashCommand({ command, context: initialContext, deps });

    expect(deps.unpinAgent).not.toHaveBeenCalled();
    expect(deps.closeTab).not.toHaveBeenCalled();
    expect(deps.archiveAgent).not.toHaveBeenCalled();
    expect(deps.showToast).toHaveBeenCalledWith("当前会话已切换，已取消操作", "warning");
  });

  it("shows error toast when archiveAgent rejects during confirm command", async () => {
    const deps = makeDeps({
      archiveAgent: vi.fn(async () => {
        throw new Error("network down");
      }),
    });
    const command: PetSlashCommand = {
      id: "client:exit",
      name: "exit",
      insert: "/exit ",
      label: "归档当前会话",
      tab: "command",
      icon: "paseo",
      execution: "confirm",
      origin: "client",
      clientKind: "archive-agent",
    };

    await executePetSlashCommand({ command, context: makeContext(), deps });

    expect(deps.showToast).toHaveBeenCalledWith("执行「归档当前会话」失败：network down", "error");
  });
});
