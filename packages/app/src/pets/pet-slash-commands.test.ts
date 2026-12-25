import { describe, expect, it } from "vitest";
import { buildPetSlashCommandSections, type RemoteSlashCommand } from "./pet-slash-commands";

describe("buildPetSlashCommandSections", () => {
  it("returns only Paseo client commands sorted by label length when remote list is empty", () => {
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

  it("hides built-in and remote exit/clear/aliases in draft context while keeping other entries", () => {
    const result = buildPetSlashCommandSections({
      isDraftContext: true,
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

    expect(result.commands.map((item) => item.name)).toEqual(["plan"]);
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

    expect(new Set(result.commands.map((item) => item.name))).toEqual(
      new Set(["compact", "swarm", "browser", "quick-check"]),
    );
    expect(new Set(result.skills.map((item) => item.name))).toEqual(
      new Set([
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
      ]),
    );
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

  it("assigns icons accurately across paseo and provider origins", () => {
    const result = buildPetSlashCommandSections({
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
      paseox: "provider",
      compact: "provider",
      paseo: "paseo",
      "paseo-advisor": "paseo",
      "agent-browser": "provider",
    });
  });

  it("localizes AGY/Codex/DSH skills and sorts both tabs from shortest to longest label", () => {
    const agyResult = buildPetSlashCommandSections({
      isDraftContext: true,
      remote: [
        { name: "grill-me", description: "Interview me", kind: "command" },
        { name: "compact", description: "Compact", kind: "command" },
        { name: "plan", description: "Plan", kind: "command" },
        {
          name: "usage",
          description: "Show session token usage and account quota",
          kind: "skill",
        },
        {
          name: "win-power",
          description: "Manage power, Wake-on-LAN",
          kind: "skill",
        },
        {
          name: "swarm",
          description: "(Preview & Quota Heavy) Run a swarm",
          kind: "skill",
        },
        {
          name: "paseo-committee",
          description: "Form a committee",
          kind: "skill",
        },
        {
          name: "paseo-ios-release",
          description: "Follow upstream and build IPA",
          kind: "skill",
        },
      ],
    });

    expect(agyResult.commands.map((item) => item.label)).toEqual([
      "计划模式",
      "压缩上下文",
      "查看额度用量",
      "深度访谈对齐方案",
    ]);
    expect(agyResult.commands.find((item) => item.name === "usage")?.execution).toBe("immediate");
    expect(agyResult.skills.map((item) => item.label)).toEqual([
      "启动蜂群协作",
      "双专家根因分析",
      "跟版打包 iOS 安装包",
      "Windows 远兮主机电源管理",
    ]);

    const codexResult = buildPetSlashCommandSections({
      isDraftContext: true,
      remote: [
        {
          name: "openai-docs",
          description: "API first-timers, Codex/Work Q&A",
          kind: "skill",
        },
        {
          name: "create-statusline",
          description: "Build and enable a custom MCP statusline",
          kind: "skill",
        },
        {
          name: "imagegen",
          description: "Generate or edit raster images",
          kind: "skill",
        },
        {
          name: "review-agent",
          description: "Perform a read-only defect-first review",
          kind: "skill",
        },
        {
          name: "deepseek-build-review",
          description: "Orchestrate non-trivial code implementation",
          kind: "skill",
        },
      ],
    });
    expect(codexResult.skills.map((item) => item.label)).toEqual([
      "自定义状态栏",
      "只读代码缺陷审查",
      "AI 生成与编辑图片",
      "DeepSeek 并行实现审查",
      "OpenAI 文档与 API 问答",
    ]);

    const claudeResult = buildPetSlashCommandSections({
      isDraftContext: true,
      remote: [
        { name: "config", description: "Set a setting by key", kind: "skill" },
        { name: "fast", description: "Toggle fast mode (Opus 5.5)", kind: "skill" },
        { name: "effort", description: "Set the model's effort level", kind: "skill" },
        { name: "rename", description: "Rename the current conversation", kind: "skill" },
        { name: "model", description: "Set the AI model for Claude Code", kind: "skill" },
        { name: "recap", description: "Generate a one-line session recap now", kind: "skill" },
        { name: "color", description: "Set the prompt bar color for this session", kind: "skill" },
        {
          name: "advisor",
          description: "Let Claude consult a stronger model at key moments",
          kind: "skill",
        },
        { name: "simplify", description: "Review the changed code for reuse", kind: "skill" },
        { name: "security-review", description: "Complete a security review", kind: "skill" },
      ],
    });
    expect(claudeResult.commands.map((item) => [item.name, item.label, item.execution])).toEqual([
      ["model", "切换模型", "insert"],
      ["config", "按项修改设置", "insert"],
      ["fast", "切换快速模式", "insert"],
      ["effort", "设置思考强度", "insert"],
      ["advisor", "启用强模型顾问", "insert"],
      ["color", "设置输入框颜色", "insert"],
      ["recap", "生成一句话摘要", "immediate"],
      ["rename", "重命名当前会话", "insert"],
    ]);
    expect(claudeResult.skills.map((item) => [item.name, item.label])).toEqual([
      ["security-review", "分支改动安全审查"],
      ["simplify", "代码精简与重构清理"],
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

    const result = buildPetSlashCommandSections({ remote });

    expect(result.commands.find((item) => item.name === "exit")?.execution).toBe("confirm");
    expect(result.commands.find((item) => item.name === "clear")?.execution).toBe("confirm");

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

  it("deduplicates by client > provider priority and sorts each tab by label length", () => {
    const result = buildPetSlashCommandSections({
      remote: [
        { name: "clear", description: "Remote clear", kind: "command" },
        { name: "status", description: "Show status", kind: "command" },
        { name: "paseo-help", description: "Help skill", kind: "skill" },
        { name: "compact", description: "Compact context", kind: "command" },
        { name: "status", description: "Duplicate status", kind: "command" },
        { name: "agent-browser", description: "Browser skill", kind: "skill" },
        { name: "paseo-help", description: "Duplicate skill", kind: "skill" },
        { name: "plan", description: "Plan mode", kind: "command" },
      ],
    });

    expect(result.commands.map((item) => `${item.origin}:${item.name}:${item.label}`)).toEqual([
      "provider:status:查看状态",
      "provider:plan:计划模式",
      "provider:compact:压缩上下文",
      "client:exit:归档当前会话",
      "client:clear:清空并新建会话",
    ]);
    expect(result.skills.map((item) => `${item.name}:${item.label}`)).toEqual([
      "agent-browser:本地无头浏览器调试",
      "paseo-help:Paseo 使用与排障帮助",
    ]);
  });
});
