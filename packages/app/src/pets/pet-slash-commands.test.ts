import { describe, expect, it } from "vitest";
import {
  buildPetSlashCommandSections,
  type PetPluginSlashCommandInput,
  type RemoteSlashCommand,
} from "./pet-slash-commands";

describe("buildPetSlashCommandSections", () => {
  it("returns only Paseo client commands with confirm execution when remote and plugin lists are empty", () => {
    expect(buildPetSlashCommandSections()).toEqual({
      commands: [
        {
          id: "client:exit",
          name: "exit",
          insert: "/exit ",
          label: "归档当前会话",
          tab: "command",
          icon: "paseo",
          execution: "confirm",
          origin: "client",
          clientKind: "archive-agent",
        },
        {
          id: "client:clear",
          name: "clear",
          insert: "/clear ",
          label: "清空并新建会话",
          tab: "command",
          icon: "paseo",
          execution: "confirm",
          origin: "client",
          clientKind: "replace-agent-with-draft",
        },
      ],
      skills: [],
    });
  });

  it("hides built-in, plugin, and remote exit/clear/aliases in draft context while keeping other entries", () => {
    const result = buildPetSlashCommandSections({
      isDraftContext: true,
      pluginCommands: [
        { pluginId: "plugin.demo", name: "clear", description: "插件版清空" },
        { pluginId: "plugin.demo", name: "exit", description: "插件版退出" },
        { pluginId: "plugin.demo", name: "new", description: "插件版新建" },
        {
          pluginId: "plugin.demo",
          name: "sync-notes",
          description: "同步项目笔记",
          argumentHint: "",
        },
      ],
      remote: [
        { name: "clear", description: "Clear conversation", kind: "command" },
        { name: "exit", description: "Exit conversation", kind: "command" },
        { name: "quit", description: "Quit conversation", kind: "command" },
        { name: "q", description: "Quick exit", kind: "command" },
        { name: "new", description: "Start a new session", kind: "command" },
        { name: "plan", description: "Enter planning mode", kind: "command" },
        { name: "paseo-advisor", description: "Ask an advisor", kind: "skill" },
      ],
    });

    expect(result.commands.map((item) => item.name)).toEqual(["sync-notes", "plan"]);
    expect(result.skills.map((item) => item.name)).toEqual(["paseo-advisor"]);
  });

  it("routes explicit kind='skill' entries to skills, keeps their own descriptions, and guards prototype keys", () => {
    const result = buildPetSlashCommandSections({
      isDraftContext: true,
      remote: [
        { name: "status", description: "Custom skill named status", kind: "skill" },
        { name: "custom-skill", description: "Short desc", kind: "skill" },
        { name: "toString", description: "Serialize payload", kind: "command" },
        { name: "constructor", description: "Build object", kind: "skill" },
      ],
    });

    expect(result.commands).toEqual([
      {
        id: "provider:toString",
        name: "toString",
        insert: "/toString ",
        label: "Serialize payload",
        tab: "command",
        icon: "provider",
        execution: "insert",
        origin: "provider",
      },
    ]);
    expect(result.skills).toEqual([
      {
        id: "provider:status",
        name: "status",
        insert: "/status ",
        label: "Custom skill named status",
        tab: "skill",
        icon: "provider",
        execution: "insert",
        origin: "provider",
      },
      {
        id: "provider:custom-skill",
        name: "custom-skill",
        insert: "/custom-skill ",
        label: "Short desc",
        tab: "skill",
        icon: "provider",
        execution: "insert",
        origin: "provider",
      },
      {
        id: "provider:constructor",
        name: "constructor",
        insert: "/constructor ",
        label: "Build object",
        tab: "skill",
        icon: "provider",
        execution: "insert",
        origin: "provider",
      },
    ]);
  });

  it("splits Antigravity/ACP entries lacking kind='skill' into commands and skills via heuristics", () => {
    const remote: RemoteSlashCommand[] = [
      // Known command whitelist must stay in commands even with a very long description.
      {
        name: "compact",
        kind: "command",
        description:
          "Compact the current conversation history into a concise summary to reclaim context window space and speed up subsequent turns.",
      },
      { name: "swarm", kind: "command", description: "Start a swarm session" },
      { name: "browser", kind: "command", description: "Open browser automation" },
      // Unknown short-description command stays in commands.
      { name: "quick-check", kind: "command", description: "Run quick check" },
      // Known skill table entries without kind='skill'.
      { name: "paseo", kind: "command", description: "Manage hosts and agents" },
      { name: "conversations", kind: "command", description: "Manage conversations" },
      { name: "win-power", kind: "command", description: "Wake Windows" },
      { name: "swarm_monitor", kind: "command", description: "Monitor swarm stalls" },
      // Name-pattern skills.
      { name: "paseo-custom-tool", kind: "command", description: "Custom paseo helper" },
      { name: "release-nightly", kind: "command", description: "Cut nightly" },
      { name: "agy-helper", kind: "command", description: "Helper" },
      { name: "headless-browser", kind: "command", description: "Drive browser" },
      { name: "api-guide", kind: "command", description: "API guide" },
      { name: "edge-extensions", kind: "command", description: "Build extensions" },
      { name: "deploy-workflow", kind: "command", description: "Run workflow" },
      // Description-pattern skills (>80 chars, trigger phrase, or multi-word English guide).
      {
        name: "canary-rollout",
        kind: "command",
        description:
          "Automate phased canary rollouts and validate service health metrics before shifting production traffic.",
      },
      {
        name: "port-doctor",
        kind: "command",
        description: "Use when debugging local ports",
      },
      {
        name: "schema-audit",
        kind: "command",
        description: "Inspect database tables and verify index coverage across staging schemas",
      },
    ];

    const result = buildPetSlashCommandSections({ isDraftContext: true, remote });

    expect(result.commands.map((item) => item.name)).toEqual([
      "compact",
      "swarm",
      "browser",
      "quick-check",
    ]);
    expect(result.skills.map((item) => item.name)).toEqual([
      "paseo",
      "conversations",
      "win-power",
      "swarm_monitor",
      "paseo-custom-tool",
      "release-nightly",
      "agy-helper",
      "headless-browser",
      "api-guide",
      "edge-extensions",
      "deploy-workflow",
      "canary-rollout",
      "port-doctor",
      "schema-audit",
    ]);
  });

  it("maps built-in Chinese labels for all required commands and skills without leading slashes", () => {
    const expectedCommandLabels: Record<string, string> = {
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
    };

    const expectedSkillLabels: Record<string, string> = {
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
      swarm_monitor: "蜂群停滞巡检",
      swarm_pane: "蜂群概览面板",
    };

    const remote: RemoteSlashCommand[] = [
      ...Object.keys(expectedCommandLabels).map((name) => ({
        name,
        description: `English description for ${name}`,
        kind: "command",
      })),
      ...Object.keys(expectedSkillLabels).map((name) => ({
        name,
        description: `English skill description for ${name}`,
        kind: "command",
      })),
      { name: "multiline-cmd", description: "  第一行\n\n   第二行  ", kind: "command" },
      { name: "blank-desc-cmd", description: "   \n\t  ", kind: "command" },
    ];

    const result = buildPetSlashCommandSections({ isDraftContext: true, remote });

    for (const [name, expectedLabel] of Object.entries(expectedCommandLabels)) {
      const entry = result.commands.find((item) => item.name === name);
      expect(entry, `expected command ${name}`).toBeDefined();
      expect(entry?.label).toBe(expectedLabel);
      expect(entry?.label.startsWith("/")).toBe(false);
    }

    for (const [name, expectedLabel] of Object.entries(expectedSkillLabels)) {
      const entry = result.skills.find((item) => item.name === name);
      expect(entry, `expected skill ${name}`).toBeDefined();
      expect(entry?.label).toBe(expectedLabel);
      expect(entry?.label.startsWith("/")).toBe(false);
    }

    expect(result.commands.find((item) => item.name === "multiline-cmd")?.label).toBe(
      "第一行 第二行",
    );
    expect(result.commands.find((item) => item.name === "blank-desc-cmd")?.label).toBe(
      "blank-desc-cmd",
    );
  });

  it("assigns icons accurately across paseo, plugin, and provider origins", () => {
    const result = buildPetSlashCommandSections({
      pluginCommands: [
        {
          pluginId: "my.plugin",
          name: "paseo-plugin-cmd",
          description: "插件自定义命令",
        },
      ],
      remote: [
        { name: "paseo", description: "Paseo skill", kind: "skill" },
        { name: "paseo-advisor", description: "Advisor", kind: "skill" },
        { name: "paseox", description: "Not Paseo prefix", kind: "command" },
        { name: "compact", description: "Compact", kind: "command" },
        { name: "agent-browser", description: "Browser skill", kind: "skill" },
      ],
    });

    const all = [...result.commands, ...result.skills];
    const iconByName = Object.fromEntries(all.map((item) => [item.name, item.icon]));

    expect(iconByName).toEqual({
      exit: "paseo",
      clear: "paseo",
      "paseo-plugin-cmd": "provider",
      paseox: "provider",
      compact: "provider",
      paseo: "paseo",
      "paseo-advisor": "paseo",
      "agent-browser": "provider",
    });
  });

  it("filters Antigravity-only plugin commands out of non-Antigravity sessions and localizes AGY/Codex skills", () => {
    const pluginCommands: PetPluginSlashCommandInput[] = [
      {
        pluginId: "dsh-paseo",
        name: "account",
        description: "查看或切换这个智能体的 Antigravity 账号",
        argumentHint: "[account]",
      },
      {
        pluginId: "dsh-paseo",
        name: "orchestrator",
        description: "查看或切换编排器的规划/执行模型（如 default、quality、balanced）",
        argumentHint: "[preset]",
      },
      {
        pluginId: "dsh-paseo",
        name: "genui",
        description: "为当前会话启用 GenUI 交互组件指令",
        argumentHint: "[prompt]",
      },
    ];

    const dshResult = buildPetSlashCommandSections({
      isDraftContext: true,
      provider: "deepseek-harness-native",
      pluginCommands,
      remote: [
        { name: "feedback", description: "记录对本次会话的反馈", kind: "command" },
        { name: "permission", description: "切换权限预设", kind: "command" },
      ],
    });
    expect(dshResult.commands.map((item) => [item.name, item.label, item.icon])).toEqual([
      ["genui", "启用 GenUI 卡片", "provider"],
      ["feedback", "记录会话反馈", "provider"],
      ["permission", "切换权限与审批预设", "provider"],
    ]);

    const agyResult = buildPetSlashCommandSections({
      isDraftContext: true,
      provider: "antigravity",
      pluginCommands,
      remote: [
        {
          name: "swarm",
          description: "(Preview & Quota Heavy) Run a swarm: several agents working in parallel",
          kind: "skill",
        },
        {
          name: "usage",
          description: "Show session token usage and account quota",
          kind: "skill",
        },
      ],
    });
    expect(
      agyResult.commands.map((item) => [item.name, item.label, item.execution, item.icon]),
    ).toEqual([
      ["account", "切换 AGY 账号", "insert", "provider"],
      ["orchestrator", "切换编排器模型", "insert", "provider"],
      ["genui", "启用 GenUI 卡片", "insert", "provider"],
      ["usage", "查看额度用量", "immediate", "provider"],
    ]);
    expect(agyResult.skills.map((item) => [item.name, item.label, item.icon])).toEqual([
      ["swarm", "启动蜂群协作", "provider"],
    ]);

    const codexResult = buildPetSlashCommandSections({
      isDraftContext: true,
      provider: "codex",
      pluginCommands,
      remote: [
        {
          name: "create-statusline",
          description: "Build and enable a custom MCP statusline",
          kind: "skill",
        },
        {
          name: "deepseek-build-review",
          description: "Orchestrate non-trivial code implementation",
          kind: "skill",
        },
        { name: "imagegen", description: "Generate or edit raster images", kind: "skill" },
        { name: "openai-docs", description: "API first-timers, Codex/Work Q&A", kind: "skill" },
        {
          name: "review-agent",
          description: "Perform a read-only defect-first review",
          kind: "skill",
        },
      ],
    });
    expect(codexResult.commands.map((item) => item.name)).toEqual(["genui"]);
    expect(codexResult.skills.map((item) => [item.name, item.label])).toEqual([
      ["create-statusline", "自定义状态栏"],
      ["deepseek-build-review", "DeepSeek 并行实现审查"],
      ["imagegen", "AI 生成与编辑图片"],
      ["openai-docs", "OpenAI 文档与 API 问答"],
      ["review-agent", "只读代码缺陷审查"],
    ]);
  });

  it("assigns execution policies across confirm, immediate, and insert", () => {
    const immediateNames = [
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
    ];
    const insertNames = [
      "plan",
      "goal",
      "grill-me",
      "rewind",
      "schedule",
      "boost",
      "learn",
      "teamwork",
      "swarm",
      "browser",
    ];

    const pluginCommands: PetPluginSlashCommandInput[] = [
      { pluginId: "p1", name: "plug-run", description: "立即执行插件", argumentHint: "   " },
      { pluginId: "p1", name: "plug-arg", description: "带参插件", argumentHint: "<target>" },
    ];

    const remote: RemoteSlashCommand[] = [
      ...immediateNames.map((name) => ({
        name,
        description: name,
        // Even with an optional hint like [instructions], whitelisted immediate commands stay immediate.
        argumentHint: name === "compact" ? "[instructions]" : "",
        kind: "command",
      })),
      ...insertNames.map((name) => ({
        name,
        description: name,
        argumentHint: "",
        kind: "command",
      })),
      { name: "paseo-advisor", description: "Advisor", argumentHint: "", kind: "skill" },
    ];

    const result = buildPetSlashCommandSections({ pluginCommands, remote });

    expect(result.commands.find((item) => item.name === "exit")?.execution).toBe("confirm");
    expect(result.commands.find((item) => item.name === "clear")?.execution).toBe("confirm");
    expect(result.commands.find((item) => item.name === "plug-run")?.execution).toBe("immediate");
    expect(result.commands.find((item) => item.name === "plug-arg")?.execution).toBe("insert");

    for (const name of immediateNames) {
      expect(
        result.commands.find((item) => item.name === name)?.execution,
        `expected ${name} immediate`,
      ).toBe("immediate");
    }

    for (const name of insertNames) {
      expect(
        result.commands.find((item) => item.name === name)?.execution,
        `expected ${name} insert`,
      ).toBe("insert");
    }

    expect(result.skills.find((item) => item.name === "paseo-advisor")?.execution).toBe("insert");
  });

  it("deduplicates by client > plugin > provider priority and preserves server ordering", () => {
    const result = buildPetSlashCommandSections({
      pluginCommands: [
        // Collides with built-in client command -> client wins.
        { pluginId: "p1", name: "clear", description: "插件版清空" },
        // Collides with client alias -> client wins.
        { pluginId: "p1", name: "new", description: "插件版新建" },
        // Unique plugin command wins over provider duplicate and later plugin duplicate.
        { pluginId: "p1", name: "deploy", description: "插件部署", argumentHint: "" },
        { pluginId: "p2", name: "deploy", description: "重复插件部署", argumentHint: "<env>" },
      ],
      remote: [
        { name: "clear", description: "Remote clear", kind: "command" },
        { name: "deploy", description: "Remote deploy", kind: "command" },
        { name: "status", description: "Show status", kind: "command" },
        { name: "paseo-help", description: "Help skill", kind: "skill" },
        { name: "compact", description: "Compact context", kind: "command" },
        { name: "status", description: "Duplicate status", kind: "command" },
        { name: "agent-browser", description: "Browser skill", kind: "skill" },
        { name: "paseo-help", description: "Duplicate skill", kind: "skill" },
        { name: "plan", description: "Plan mode", kind: "command" },
      ],
    });

    expect(result.commands.map((item) => `${item.origin}:${item.name}`)).toEqual([
      "client:exit",
      "client:clear",
      "plugin:deploy",
      "provider:status",
      "provider:compact",
      "provider:plan",
    ]);
    expect(result.commands.find((item) => item.name === "deploy")).toMatchObject({
      id: "plugin:p1:deploy",
      label: "插件部署",
      pluginId: "p1",
      icon: "provider",
      execution: "immediate",
    });
    expect(result.skills.map((item) => item.name)).toEqual(["paseo-help", "agent-browser"]);
  });
});
