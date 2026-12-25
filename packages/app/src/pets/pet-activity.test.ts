import { describe, expect, it, vi } from "vitest";
import type { AgentToolCallItem, StreamItem } from "@/types/stream";
import {
  createPetActivitySelector,
  createPetTodoListSelector,
  type PetAgent,
  type PetSession,
} from "./pet-activity";

function makeSession(serverId: string, activityAt = 1): PetSession {
  const agent: PetAgent = {
    id: "root",
    updatedAt: new Date(activityAt),
    lastActivityAt: new Date(activityAt),
    parentAgentId: null,
    turn: { phase: "open", turnId: "turn", startedAt: null, cancellationRequestId: null },
    status: "running",
    pendingPermissions: [],
  };
  return {
    serverId,
    focusedAgentId: agent.id,
    agents: new Map([[agent.id, agent]]),
    agentTasks: new Map(),
    agentStreamHead: new Map(),
    agentStreamTail: new Map(),
  };
}

const message: StreamItem = {
  kind: "user_message",
  id: "prompt",
  turnId: "turn",
  timestamp: new Date(100),
  text: "hello",
};

const tool: AgentToolCallItem = {
  kind: "tool_call",
  id: "tool",
  timestamp: new Date(50),
  payload: {
    source: "agent",
    data: {
      provider: "codex",
      name: "shell",
      status: "running",
      callId: "shell-1",
      detail: { type: "shell", command: "pwd" },
      error: null,
    },
  },
};

describe("pet activity", () => {
  it("keeps a running tool across steering and stops at a different turn in the same arrays", () => {
    const select = createPetActivitySelector((text) => text);
    const session = makeSession("host");
    const recent: StreamItem = {
      ...tool,
      id: "later",
      timestamp: new Date(150),
      payload: { source: "agent", data: { ...tool.payload.data, status: "completed" } },
    };
    const live = {
      ...session,
      agentStreamTail: new Map([["root", [tool]]]),
      agentStreamHead: new Map([["root", [message, recent]]]),
    };
    expect(select({ sessions: { host: live } })).toMatchObject({
      runningToolCommand: "pwd",
      runningToolAt: 50,
      recentToolAt: 150,
      turnToolCount: 2,
      keywordId: "hello",
      userAt: 100,
    });
    const agent = session.agents.get("root")!;
    const agents = new Map([
      [
        "root",
        {
          ...agent,
          turn: {
            phase: "open" as const,
            turnId: "next",
            startedAt: null,
            cancellationRequestId: null,
          },
        },
      ],
    ]);
    expect(select({ sessions: { host: { ...live, agents } } })).toMatchObject({
      runningToolName: null,
      recentToolAt: 150,
      turnToolCount: 1,
      userAt: 100,
    });
  });

  it("counts all tool calls in the latest completed turn across head and tail without leaking older turns", () => {
    const select = createPetActivitySelector(() => null);
    const session = makeSession("host");
    const agent = session.agents.get("root")!;
    const idleAgents = new Map<string, PetAgent>([
      [
        "root",
        {
          ...agent,
          turn: { phase: "idle", cancellationRequestId: null },
          status: "idle",
        },
      ],
    ]);
    const olderMessage: StreamItem = {
      ...message,
      id: "older-prompt",
      turnId: "turn-0",
      timestamp: new Date(10),
    };
    const latestMessage: StreamItem = {
      ...message,
      id: "latest-prompt",
      turnId: "turn-1",
      timestamp: new Date(100),
    };
    const makeDoneTool = (id: string, at: number): StreamItem => ({
      ...tool,
      id,
      timestamp: new Date(at),
      payload: {
        source: "agent",
        data: { ...tool.payload.data, callId: id, status: "completed" },
      },
    });
    const tail: StreamItem[] = [
      olderMessage,
      makeDoneTool("old-tool", 20),
      latestMessage,
      makeDoneTool("t1", 110),
      makeDoneTool("t2", 120),
      makeDoneTool("t3", 130),
    ];
    const head: StreamItem[] = [
      makeDoneTool("t4", 140),
      makeDoneTool("t5", 150),
      makeDoneTool("t6", 160),
      makeDoneTool("t7", 170),
      makeDoneTool("t8", 180),
    ];
    const live = {
      ...session,
      agents: idleAgents,
      agentStreamTail: new Map([["root", tail]]),
      agentStreamHead: new Map([["root", head]]),
    };
    const snapshot = select({ sessions: { host: live } });
    expect(snapshot.turnOpen).toBe(false);
    expect(snapshot.turnToolCount).toBe(8);
  });

  it("reuses unchanged history on streaming updates and reads replacements even at the same length", () => {
    const select = createPetActivitySelector((text) => text);
    const session = makeSession("host");
    const tail: StreamItem[] = [];
    const read = vi.fn(() => message);
    Object.defineProperty(tail, 0, { get: read });
    const live = { ...session, agentStreamTail: new Map([["root", tail]]) };
    const initial = select({ sessions: { host: live } });
    expect(initial.userAt).toBe(100);
    const other = { ...live, agentStreamHead: new Map([["other", [tool]]]) };
    expect(select({ sessions: { host: other } })).toBe(initial);
    const thought: StreamItem = {
      kind: "thought",
      id: "thought",
      status: "loading",
      timestamp: new Date(101),
      text: "...",
    };
    const streaming = { ...live, agentStreamHead: new Map([["root", [thought]]]) };
    expect(select({ sessions: { host: streaming } }).thought).toBe(true);
    expect(read).toHaveBeenCalledTimes(1);
    const replacement = new Map([["root", [{ ...message, text: "new" }]]]);
    expect(
      select({ sessions: { host: { ...streaming, agentStreamTail: replacement } } }).keywordId,
    ).toBe("new");
  });

  it("tracks the correct host on focus changes, removal, and fallback to the newest root", () => {
    const select = createPetActivitySelector(() => null);
    const first = { ...makeSession("first"), agentStreamHead: new Map([["root", [tool]]]) };
    const second = makeSession("second", 2);
    const blurred = { ...second, focusedAgentId: null };
    expect(select({ sessions: { first, second } }).runningToolAt).toBe(0);
    expect(select({ sessions: { first, second: blurred } }).runningToolAt).toBe(50);
    expect(
      select({ sessions: { first: { ...first, focusedAgentId: null }, second: blurred } })
        .runningToolAt,
    ).toBe(0);
    expect(select({ sessions: { first } }).runningToolAt).toBe(50);
    expect(select({ sessions: {} }).agentId).toBeNull();
  });
});

describe("pet todo progress", () => {
  it("reuses the same list across stream writes and rechecks both agent and task changes", () => {
    const select = createPetTodoListSelector();
    const session = makeSession("host");
    const root = session.agents.get("root")!;
    const child = { ...root, id: "child", parentAgentId: root.id, lastActivityAt: new Date(999) };
    const tasks = [{ text: "working", completed: false }];
    const agents = new Map([
      [root.id, root],
      [child.id, child],
    ]);
    const agentTasks = new Map([
      [child.id, tasks],
      [root.id, tasks],
    ]);
    const live = { ...session, agents, agentTasks };
    const initial = select({ sessions: { host: live } });
    expect(initial).toEqual({ agentId: "root", tasks });
    const changed = { ...live, agentStreamHead: new Map([["root", [message]]]) };
    expect(select({ sessions: { host: changed } })).toBe(initial);
    const archived = new Map(agents).set(root.id, { ...root, archivedAt: new Date(1000) });
    expect(select({ sessions: { host: { ...live, agents: archived } } })?.agentId).toBe("child");
    expect(
      select({ sessions: { host: { ...live, agents: archived, agentTasks: new Map() } } }),
    ).toBeNull();
  });
});
