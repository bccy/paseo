import { selectSubagentBucket } from "@/stores/session-agent-index";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { afterEach, describe, expect, it } from "vitest";
import {
  createSubagentsForParentSelector,
  selectProviderSubagentsForParent,
  selectSubagentsForParent,
} from "./select";
import { isFinishedSubagent } from "./archive-finished";
import { createWorkspaceAgentVisibilitySelector } from "@/workspace-tabs/agent-visibility";
import { getProviderSubagentDescriptor } from "./provider-index";
import { providerSubagentKey, useProviderSubagentStore } from "./provider-store";
import { useSessionStore, type Agent } from "@/stores/session-store";
import { countFieldReads } from "@/test/count-field-reads";
import { IterationCountingMap } from "@/test/iteration-counting-map";

const SERVER_ID = "server-1";
const AGENT_TIMESTAMP = new Date("2026-03-08T10:00:00.000Z");
const EMPTY_PENDING_ARCHIVE_IDS = new Set<string>();

function readDescriptor(id: string) {
  return getProviderSubagentDescriptor(
    useProviderSubagentStore.getState().descriptors,
    providerSubagentKey(SERVER_ID, "parent-a", id),
  );
}

const PROVIDER_CHILD = {
  id: "provider-child",
  parentAgentId: "parent-a",
  provider: "codex",
  title: "Provider child",
  description: null,
  status: "completed",
  createdAt: "2026-03-08T10:01:00.000Z",
  updatedAt: "2026-03-08T10:02:00.000Z",
  toolCallId: "call-1",
} as const;

const AGENT_DEFAULTS: Agent = {
  serverId: SERVER_ID,
  id: "agent",
  provider: "codex",
  status: "idle",
  turn: { phase: "idle", cancellationRequestId: null },
  createdAt: AGENT_TIMESTAMP,
  updatedAt: AGENT_TIMESTAMP,
  lastUserMessageAt: null,
  lastActivityAt: AGENT_TIMESTAMP,
  capabilities: {
    supportsStreaming: true,
    supportsSessionPersistence: true,
    supportsDynamicModes: true,
    supportsMcpServers: true,
    supportsReasoningStream: true,
    supportsToolInvocations: true,
  },
  currentModeId: null,
  availableModes: [],
  pendingPermissions: [],
  persistence: null,
  runtimeInfo: undefined,
  lastUsage: undefined,
  lastError: null,
  title: "Agent",
  cwd: "/tmp/project",
  model: null,
  thinkingOptionId: undefined,
  requiresAttention: false,
  attentionReason: null,
  attentionTimestamp: null,
  archivedAt: null,
  parentAgentId: null,
  labels: {},
  projectPlacement: null,
};

function makeAgent(input: Partial<Agent> & Pick<Agent, "id">): Agent {
  return {
    ...AGENT_DEFAULTS,
    ...input,
    labels: {
      ...(input.parentAgentId ? { "paseo.parent-agent-id": input.parentAgentId } : {}),
      ...input.labels,
    },
  };
}

function setAgents(agents: Agent[]): void {
  useSessionStore.getState().initializeSession(SERVER_ID, null as unknown as DaemonClient);
  useSessionStore
    .getState()
    .setAgents(SERVER_ID, new Map(agents.map((agent) => [agent.id, agent])));
}

afterEach(() => {
  useSessionStore.getState().clearSession(SERVER_ID);
  useProviderSubagentStore.setState({
    descriptors: new Map(),
    timelines: new Map(),
    hiddenFromTrack: new Set(),
    pendingArchivedIds: new Set(),
    archiveFenceByParent: new Map(),
  });
});

describe("selectSubagentsForParent", () => {
  it("keeps equal child IDs on different hosts qualified to the complete parent address", () => {
    const parentId = "shared-parent";
    const childId = "shared-child";
    const local = makeAgent({
      id: childId,
      parentAgentId: parentId,
      labels: { "paseo.parent-agent-id": parentId, "paseo.parent-server-id": SERVER_ID },
    });
    const remote = makeAgent({
      id: childId,
      serverId: "server-2",
      parentAgentId: null,
      labels: { "paseo.parent-agent-id": parentId, "paseo.parent-server-id": SERVER_ID },
    });
    setAgents([local]);
    useSessionStore.getState().initializeSession("server-2", null as unknown as DaemonClient);
    useSessionStore.getState().setAgents("server-2", new Map([[childId, remote]]));
    try {
      const rows = selectSubagentsForParent(
        useSessionStore.getState(),
        { serverId: SERVER_ID, parentAgentId: parentId },
        EMPTY_PENDING_ARCHIVE_IDS,
      );
      expect(rows).toHaveLength(2);
      expect(rows).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ address: { serverId: SERVER_ID, agentId: childId } }),
          expect.objectContaining({ address: { serverId: "server-2", agentId: childId } }),
        ]),
      );
    } finally {
      useSessionStore.getState().clearSession("server-2");
    }
  });

  it("hides cached provider children when the host does not support them", () => {
    useProviderSubagentStore.getState().applyUpdate(SERVER_ID, {
      kind: "upsert",
      subagent: { ...PROVIDER_CHILD, subtitle: "Codex worker · 4.2k tokens" },
    });
    const params = { serverId: SERVER_ID, parentAgentId: "parent-a" };

    expect(
      selectProviderSubagentsForParent(useProviderSubagentStore.getState(), params, false),
    ).toEqual([]);
    expect(
      selectProviderSubagentsForParent(useProviderSubagentStore.getState(), params, true).map(
        (row) => row.id,
      ),
    ).toEqual(["provider-child"]);
    expect(
      selectProviderSubagentsForParent(useProviderSubagentStore.getState(), params, true)[0]
        ?.subtitle,
    ).toBe("Codex worker · 4.2k tokens");
  });

  it("selects updated children without scanning the global descriptor map", () => {
    const store = useProviderSubagentStore.getState();
    const subagent = { ...PROVIDER_CHILD, status: "running" as const, toolCallId: null };
    const params = { serverId: SERVER_ID, parentAgentId: "parent-a" };
    store.applyUpdate(SERVER_ID, { kind: "upsert", subagent });
    const select = () =>
      selectProviderSubagentsForParent(useProviderSubagentStore.getState(), params, true);
    expect(select().map(({ status }) => status)).toEqual(["running"]);

    store.applyUpdate(SERVER_ID, {
      kind: "upsert",
      subagent: { ...subagent, status: "completed" },
    });
    const previous = useProviderSubagentStore.getState();
    store.applyUpdate(SERVER_ID, {
      kind: "upsert",
      subagent: { ...subagent, id: "other", parentAgentId: "parent-b" },
    });
    const snapshot = useProviderSubagentStore.getState();
    const descriptors = { get: snapshot.descriptors.get.bind(snapshot.descriptors) };
    const updated = selectProviderSubagentsForParent({ ...snapshot, descriptors }, params, true);
    expect(updated.map(({ status }) => status)).toEqual(["completed"]);

    const other = { ...params, parentAgentId: "parent-b" };
    expect(selectProviderSubagentsForParent(previous, other, true)).toEqual([]);
    expect(
      selectProviderSubagentsForParent(useProviderSubagentStore.getState(), other, true),
    ).toHaveLength(1);

    store.applyUpdate(SERVER_ID, {
      kind: "remove",
      parentAgentId: params.parentAgentId,
      subagentId: subagent.id,
    });
    expect(select()).toEqual([]);
  });

  it("hides locally dismissed provider children while retaining their descriptor", () => {
    const store = useProviderSubagentStore.getState();
    store.applyUpdate(SERVER_ID, {
      kind: "upsert",
      subagent: PROVIDER_CHILD,
    });
    store.hideFromTrack(SERVER_ID, "parent-a", ["provider-child"]);

    expect(
      selectProviderSubagentsForParent(
        useProviderSubagentStore.getState(),
        { serverId: SERVER_ID, parentAgentId: "parent-a" },
        true,
      ),
    ).toEqual([]);
    expect(readDescriptor("provider-child")?.id).toBe("provider-child");
  });

  it("filters out archivedAt and pendingArchivedIds rows while keeping descriptors for open tabs, and restores on running resume", () => {
    const store = useProviderSubagentStore.getState();
    const base = {
      parentAgentId: "parent-a",
      provider: "claude" as const,
      title: "Explore",
      description: null,
      status: "completed" as const,
      createdAt: "2026-03-08T10:01:00.000Z",
      updatedAt: "2026-03-08T10:02:00.000Z",
      toolCallId: "call-1",
    };
    store.applyUpdate(SERVER_ID, {
      kind: "upsert",
      subagent: {
        ...base,
        id: "confirmed-archived",
        archivedAt: "2026-03-08T10:03:00.000Z",
      },
    });
    store.applyUpdate(SERVER_ID, {
      kind: "upsert",
      subagent: { ...base, id: "pending-archived", archivedAt: null },
    });
    store.applyUpdate(SERVER_ID, {
      kind: "upsert",
      subagent: { ...base, id: "visible-finished", archivedAt: null },
    });

    store.markPendingArchive(SERVER_ID, "parent-a", ["pending-archived"]);

    const params = { serverId: SERVER_ID, parentAgentId: "parent-a" };
    expect(
      selectProviderSubagentsForParent(useProviderSubagentStore.getState(), params, true).map(
        (row) => row.id,
      ),
    ).toEqual(["visible-finished"]);
    for (const id of ["confirmed-archived", "pending-archived", "visible-finished"]) {
      expect(readDescriptor(id)?.id).toBe(id);
    }

    // Resuming an archived subagent as running makes it reappear in the track.
    store.applyUpdate(SERVER_ID, {
      kind: "upsert",
      subagent: { ...base, id: "confirmed-archived", status: "running", archivedAt: null },
    });
    expect(
      selectProviderSubagentsForParent(useProviderSubagentStore.getState(), params, true).map(
        (row) => row.id,
      ),
    ).toEqual(["confirmed-archived", "visible-finished"]);
  });

  it("places nested provider children only beneath their direct provider parent", () => {
    const store = useProviderSubagentStore.getState();
    const base = {
      parentAgentId: "parent-a",
      provider: "claude" as const,
      title: "general-purpose",
      subtitle: null,
      status: "running" as const,
      createdAt: "2026-09-04T10:00:00.000Z",
      updatedAt: "2026-09-04T10:00:00.000Z",
      toolCallId: null,
    };
    store.applyUpdate(SERVER_ID, {
      kind: "upsert",
      subagent: { ...base, id: "direct", description: "Direct", parentSubagentId: null },
    });
    store.applyUpdate(SERVER_ID, {
      kind: "upsert",
      subagent: {
        ...base,
        id: "nested",
        description: "Nested",
        parentSubagentId: "direct",
      },
    });

    expect(
      selectProviderSubagentsForParent(
        useProviderSubagentStore.getState(),
        { serverId: SERVER_ID, parentAgentId: "parent-a" },
        true,
        true,
      ).map((row) => row.id),
    ).toEqual(["direct"]);
    expect(
      selectProviderSubagentsForParent(
        useProviderSubagentStore.getState(),
        {
          serverId: SERVER_ID,
          parentAgentId: "parent-a",
          providerParentSubagentId: "direct",
        },
        true,
        true,
      ).map((row) => row.id),
    ).toEqual(["nested"]);
  });

  it("returns only non-archived children for the requested parent", () => {
    setAgents([
      makeAgent({ id: "parent-a" }),
      makeAgent({ id: "child-a", parentAgentId: "parent-a" }),
      makeAgent({
        id: "archived-child",
        parentAgentId: "parent-a",
        archivedAt: new Date("2026-03-08T12:00:00.000Z"),
      }),
    ]);

    const rows = selectSubagentsForParent(
      useSessionStore.getState(),
      {
        serverId: SERVER_ID,
        parentAgentId: "parent-a",
      },
      EMPTY_PENDING_ARCHIVE_IDS,
    );

    expect(rows.map((row) => row.id)).toEqual(["child-a"]);
  });

  it("excludes background children from the track", () => {
    setAgents([
      makeAgent({ id: "parent-a" }),
      makeAgent({ id: "child-a", parentAgentId: "parent-a" }),
      makeAgent({ id: "background-child", parentAgentId: "parent-a", background: true }),
    ]);

    const rows = selectSubagentsForParent(
      useSessionStore.getState(),
      { serverId: SERVER_ID, parentAgentId: "parent-a" },
      EMPTY_PENDING_ARCHIVE_IDS,
    );

    expect(rows.map((row) => row.id)).toEqual(["child-a"]);
  });

  it("excludes siblings, unrelated agents, and grandchildren", () => {
    setAgents([
      makeAgent({ id: "parent-a" }),
      makeAgent({ id: "parent-b" }),
      makeAgent({ id: "child-a", parentAgentId: "parent-a" }),
      makeAgent({ id: "sibling-b", parentAgentId: "parent-b" }),
      makeAgent({ id: "grandchild-a", parentAgentId: "child-a" }),
      makeAgent({ id: "unrelated" }),
    ]);

    const rows = selectSubagentsForParent(
      useSessionStore.getState(),
      {
        serverId: SERVER_ID,
        parentAgentId: "parent-a",
      },
      EMPTY_PENDING_ARCHIVE_IDS,
    );

    expect(rows.map((row) => row.id)).toEqual(["child-a"]);
  });

  it("shows only direct children for each parent", () => {
    setAgents([
      makeAgent({ id: "parent" }),
      makeAgent({ id: "child", parentAgentId: "parent" }),
      makeAgent({ id: "grandchild", parentAgentId: "child" }),
    ]);

    const parentRows = selectSubagentsForParent(
      useSessionStore.getState(),
      {
        serverId: SERVER_ID,
        parentAgentId: "parent",
      },
      EMPTY_PENDING_ARCHIVE_IDS,
    );
    const childRows = selectSubagentsForParent(
      useSessionStore.getState(),
      {
        serverId: SERVER_ID,
        parentAgentId: "child",
      },
      EMPTY_PENDING_ARCHIVE_IDS,
    );

    expect(parentRows.map((row) => row.id)).toEqual(["child"]);
    expect(childRows.map((row) => row.id)).toEqual(["grandchild"]);
  });

  it("marks only trees with active descendants", () => {
    setAgents([
      makeAgent({ id: "parent" }),
      makeAgent({ id: "busy-tree", parentAgentId: "parent" }),
      makeAgent({ id: "idle-middle", parentAgentId: "busy-tree" }),
      makeAgent({ id: "running-leaf", parentAgentId: "idle-middle", status: "running" }),
      makeAgent({ id: "finished-tree", parentAgentId: "parent" }),
      makeAgent({ id: "finished-leaf", parentAgentId: "finished-tree" }),
      makeAgent({
        id: "archived-leaf",
        parentAgentId: "finished-tree",
        status: "running",
        archivedAt: AGENT_TIMESTAMP,
      }),
    ]);

    const rows = selectSubagentsForParent(
      useSessionStore.getState(),
      { serverId: SERVER_ID, parentAgentId: "parent" },
      EMPTY_PENDING_ARCHIVE_IDS,
    );

    expect(rows.map((row) => [row.id, row.kind === "paseo" && row.hasBusyDescendant])).toEqual([
      ["busy-tree", true],
      ["finished-tree", false],
    ]);
    expect(rows.filter(isFinishedSubagent).map((row) => row.id)).toEqual(["finished-tree"]);
  });

  it("does not add descendants the daemon already counted", () => {
    setAgents([
      makeAgent({ id: "parent" }),
      makeAgent({ id: "child", parentAgentId: "parent", waitingOn: 2 }),
      makeAgent({ id: "grandchild", parentAgentId: "child", status: "running" }),
    ]);

    const [row] = selectSubagentsForParent(
      useSessionStore.getState(),
      { serverId: SERVER_ID, parentAgentId: "parent" },
      EMPTY_PENDING_ARCHIVE_IDS,
    );

    expect(row).toMatchObject({ id: "child", waitingOn: 2 });
  });

  // The track used to list subagents oldest-first. It now leads with whatever needs the user
  // and puts the newest row on top within each band, so a just-started subagent is visible
  // without scrolling. This assertion is inverted on purpose — the old order was the bug.
  it("sorts newest first within a status band", () => {
    setAgents([
      makeAgent({ id: "parent" }),
      makeAgent({
        id: "third",
        parentAgentId: "parent",
        createdAt: new Date("2026-03-08T10:03:00.000Z"),
      }),
      makeAgent({
        id: "first",
        parentAgentId: "parent",
        createdAt: new Date("2026-03-08T10:01:00.000Z"),
      }),
      makeAgent({
        id: "second",
        parentAgentId: "parent",
        createdAt: new Date("2026-03-08T10:02:00.000Z"),
      }),
    ]);

    const rows = selectSubagentsForParent(
      useSessionStore.getState(),
      {
        serverId: SERVER_ID,
        parentAgentId: "parent",
      },
      EMPTY_PENDING_ARCHIVE_IDS,
    );

    expect(rows.map((row) => row.id)).toEqual(["third", "second", "first"]);
  });

  // The creation times run opposite to the status order on purpose: a createdAt-only sort
  // would produce the exact reverse of what status ranking must produce, so this fails if the
  // rank comparison is dropped.
  it("leads with attention, then failures, then work in flight, then settled rows", () => {
    setAgents([
      makeAgent({ id: "parent" }),
      makeAgent({
        id: "needs-user",
        parentAgentId: "parent",
        status: "idle",
        requiresAttention: true,
        // A permission question is the only attention reason that means the process is stopped
        // and waiting on an answer, which is what earns the top band.
        attentionReason: "permission",
        createdAt: new Date("2026-03-08T10:01:00.000Z"),
      }),
      makeAgent({
        id: "failed",
        parentAgentId: "parent",
        status: "error",
        createdAt: new Date("2026-03-08T10:02:00.000Z"),
      }),
      makeAgent({
        id: "active",
        parentAgentId: "parent",
        status: "running",
        createdAt: new Date("2026-03-08T10:03:00.000Z"),
      }),
      makeAgent({
        id: "settled",
        parentAgentId: "parent",
        status: "idle",
        createdAt: new Date("2026-03-08T10:04:00.000Z"),
      }),
    ]);

    const rows = selectSubagentsForParent(
      useSessionStore.getState(),
      {
        serverId: SERVER_ID,
        parentAgentId: "parent",
      },
      EMPTY_PENDING_ARCHIVE_IDS,
    );

    expect(rows.map((row) => row.id)).toEqual(["needs-user", "failed", "active", "settled"]);
  });

  // The bug this pins: the host sets `requiresAttention` with `attentionReason: "finished"` as
  // soon as a turn completes, so a boolean-only rank put finished rows in the same band as rows
  // waiting on the user, and those freshly finished rows buried the row still running. The
  // timestamps are inverted — `finished` is the newest — so a createdAt-only sort yields
  // ["finished", "running"] too. Both the old rank and a plain newest-first sort get this wrong;
  // only reading `attentionReason` produces the expected order.
  it("keeps a running row above a row that only finished and awaits review", () => {
    setAgents([
      makeAgent({ id: "parent" }),
      makeAgent({
        id: "finished",
        parentAgentId: "parent",
        status: "idle",
        requiresAttention: true,
        attentionReason: "finished",
        createdAt: new Date("2026-03-08T10:09:00.000Z"),
      }),
      makeAgent({
        id: "running",
        parentAgentId: "parent",
        status: "running",
        requiresAttention: false,
        attentionReason: null,
        createdAt: new Date("2026-03-08T10:01:00.000Z"),
      }),
    ]);

    const rows = selectSubagentsForParent(
      useSessionStore.getState(),
      {
        serverId: SERVER_ID,
        parentAgentId: "parent",
      },
      EMPTY_PENDING_ARCHIVE_IDS,
    );

    expect(rows.map((row) => row.id)).toEqual(["running", "finished"]);
  });

  // A pending permission answer is a real stop, so it still outranks a running row even though
  // the host also marks it `requiresAttention` — and it outranks it regardless of age.
  it("keeps a permission question above a running row", () => {
    setAgents([
      makeAgent({ id: "parent" }),
      makeAgent({
        id: "running",
        parentAgentId: "parent",
        status: "running",
        createdAt: new Date("2026-03-08T10:09:00.000Z"),
      }),
      makeAgent({
        id: "blocked",
        parentAgentId: "parent",
        status: "running",
        requiresAttention: true,
        attentionReason: "permission",
        createdAt: new Date("2026-03-08T10:01:00.000Z"),
      }),
    ]);

    const rows = selectSubagentsForParent(
      useSessionStore.getState(),
      {
        serverId: SERVER_ID,
        parentAgentId: "parent",
      },
      EMPTY_PENDING_ARCHIVE_IDS,
    );

    expect(rows.map((row) => row.id)).toEqual(["blocked", "running"]);
  });

  // Provider rows spell "failed" where managed rows spell "error". Ranking must recognise both,
  // otherwise a failed provider child falls through to the settled band and sorts below a
  // still-running one. The timestamps run opposite to the expected order so a createdAt-only
  // sort cannot produce it by accident.
  it("ranks a failed provider child with the failures, above work in flight", () => {
    useProviderSubagentStore.getState().applyUpdate(SERVER_ID, {
      kind: "upsert",
      subagent: {
        id: "provider-running",
        parentAgentId: "parent-a",
        provider: "codex",
        title: "Running child",
        description: null,
        subtitle: null,
        status: "running",
        createdAt: "2026-03-08T10:03:00.000Z",
        updatedAt: "2026-03-08T10:03:00.000Z",
        toolCallId: null,
      },
    });
    useProviderSubagentStore.getState().applyUpdate(SERVER_ID, {
      kind: "upsert",
      subagent: {
        id: "provider-failed",
        parentAgentId: "parent-a",
        provider: "codex",
        title: "Failed child",
        description: null,
        subtitle: null,
        status: "failed",
        createdAt: "2026-03-08T10:01:00.000Z",
        updatedAt: "2026-03-08T10:01:00.000Z",
        toolCallId: null,
      },
    });

    const rows = selectProviderSubagentsForParent(
      useProviderSubagentStore.getState(),
      { serverId: SERVER_ID, parentAgentId: "parent-a" },
      true,
    );

    expect(rows.map((row) => row.id)).toEqual(["provider-failed", "provider-running"]);
  });

  it("maps only row-rendered fields and does not expose onOpen", () => {
    const createdAt = new Date("2026-03-08T10:01:00.000Z");
    const pendingPermission: Agent["pendingPermissions"][number] = {
      id: "permission-1",
      provider: "claude",
      name: "shell",
      kind: "tool",
      title: "Run the tests",
    };
    setAgents([
      makeAgent({ id: "parent" }),
      makeAgent({
        id: "child",
        parentAgentId: "parent",
        provider: "claude",
        title: "Review child",
        status: "running",
        workspaceId: "workspace-1",
        backgroundWork: { count: 1 },
        requiresAttention: true,
        attentionReason: "permission",
        pendingPermissions: [pendingPermission],
        createdAt,
        model: "should-not-leak",
        cwd: "/private/project",
      }),
    ]);

    const rows = selectSubagentsForParent(
      useSessionStore.getState(),
      {
        serverId: SERVER_ID,
        parentAgentId: "parent",
      },
      EMPTY_PENDING_ARCHIVE_IDS,
    );

    expect(rows).toEqual([
      {
        kind: "paseo",
        address: { serverId: SERVER_ID, agentId: "child" },
        id: "child",
        provider: "claude",
        title: "Review child",
        description: null,
        subtitle: null,
        status: "running",
        workspaceId: "workspace-1",
        backgroundWork: { count: 1 },
        hasBusyDescendant: false,
        turn: { phase: "idle", cancellationRequestId: null },
        requiresAttention: true,
        attentionReason: "permission",
        pendingPermissionCount: 1,
        createdAt,
      },
    ]);
    expect(Object.keys(rows[0] ?? {}).sort()).toEqual([
      "address",
      "attentionReason",
      "backgroundWork",
      "createdAt",
      "description",
      "hasBusyDescendant",
      "id",
      "kind",
      "pendingPermissionCount",
      "provider",
      "requiresAttention",
      "status",
      "subtitle",
      "title",
      "turn",
      "waitingOn",
      "workspaceId",
    ]);
    expect(rows[0]).not.toHaveProperty("onOpen");
    expect(rows[0]).not.toHaveProperty("model");
    expect(rows[0]).not.toHaveProperty("cwd");
    expect(rows[0]).not.toHaveProperty("pendingPermissions");
  });

  it("moves a child when parentAgentId changes", () => {
    const child = makeAgent({ id: "child", parentAgentId: "parent-a" });
    setAgents([makeAgent({ id: "parent-a" }), makeAgent({ id: "parent-b" }), child]);

    expect(
      selectSubagentsForParent(
        useSessionStore.getState(),
        {
          serverId: SERVER_ID,
          parentAgentId: "parent-a",
        },
        EMPTY_PENDING_ARCHIVE_IDS,
      ).map((row) => row.id),
    ).toEqual(["child"]);
    expect(
      selectSubagentsForParent(
        useSessionStore.getState(),
        {
          serverId: SERVER_ID,
          parentAgentId: "parent-b",
        },
        EMPTY_PENDING_ARCHIVE_IDS,
      ).map((row) => row.id),
    ).toEqual([]);

    setAgents([
      makeAgent({ id: "parent-a" }),
      makeAgent({ id: "parent-b" }),
      { ...child, parentAgentId: "parent-b", labels: { "paseo.parent-agent-id": "parent-b" } },
    ]);

    expect(
      selectSubagentsForParent(
        useSessionStore.getState(),
        {
          serverId: SERVER_ID,
          parentAgentId: "parent-a",
        },
        EMPTY_PENDING_ARCHIVE_IDS,
      ).map((row) => row.id),
    ).toEqual([]);
    expect(
      selectSubagentsForParent(
        useSessionStore.getState(),
        {
          serverId: SERVER_ID,
          parentAgentId: "parent-b",
        },
        EMPTY_PENDING_ARCHIVE_IDS,
      ).map((row) => row.id),
    ).toEqual(["child"]);
  });

  it("excludes children whose archive is pending", () => {
    setAgents([
      makeAgent({ id: "parent" }),
      makeAgent({ id: "child-a", parentAgentId: "parent" }),
      makeAgent({ id: "child-b", parentAgentId: "parent" }),
    ]);

    const rows = selectSubagentsForParent(
      useSessionStore.getState(),
      {
        serverId: SERVER_ID,
        parentAgentId: "parent",
      },
      new Set([`${SERVER_ID}:child-b`]),
    );

    expect(rows.map((row) => row.id)).toEqual(["child-a"]);
  });

  it("returns the shared empty array when pending archive hides the last child", () => {
    setAgents([makeAgent({ id: "parent" }), makeAgent({ id: "child", parentAgentId: "parent" })]);

    const rows = selectSubagentsForParent(
      useSessionStore.getState(),
      {
        serverId: SERVER_ID,
        parentAgentId: "parent",
      },
      new Set([`${SERVER_ID}:child`]),
    );

    expect(rows).toEqual([]);
    expect(rows).toBe(
      selectSubagentsForParent(
        useSessionStore.getState(),
        {
          serverId: SERVER_ID,
          parentAgentId: "missing-parent",
        },
        EMPTY_PENDING_ARCHIVE_IDS,
      ),
    );
  });
});

describe("createSubagentsForParentSelector", () => {
  const params = { serverId: SERVER_ID, parentAgentId: "parent" };

  function streamTick(text: string): void {
    useSessionStore.getState().setAgentStreamState(SERVER_ID, "parent", {
      head: [
        {
          kind: "assistant_message",
          id: "message-1",
          text,
          timestamp: new Date("2026-03-08T10:05:00.000Z"),
        },
      ],
    });
  }

  it("returns the cached rows without walking agents when a stream tick leaves them unchanged", () => {
    const agents = new IterationCountingMap<string, Agent>(
      [
        makeAgent({ id: "parent" }),
        makeAgent({ id: "child", parentAgentId: "parent" }),
        makeAgent({ id: "unrelated" }),
      ].map((agent) => [agent.id, agent]),
    );
    useSessionStore.getState().initializeSession(SERVER_ID, null as unknown as DaemonClient);
    useSessionStore.getState().setAgents(SERVER_ID, agents);
    const select = createSubagentsForParentSelector(params, EMPTY_PENDING_ARCHIVE_IDS);
    const before = select(useSessionStore.getState());
    const reads = countFieldReads(agents.values());
    const iterationsAfterFirstSelect = agents.iterations;

    for (let tick = 0; tick < 100; tick += 1) {
      streamTick(`token ${tick}`);
      expect(select(useSessionStore.getState())).toBe(before);
    }

    expect(useSessionStore.getState().sessions[SERVER_ID]?.agents).toBe(agents);
    expect(agents.iterations).toBe(iterationsAfterFirstSelect);
    expect(reads()).toBe(0);
    expect(before.map((row) => row.id)).toEqual(["child"]);
  });

  it("recomputes when the agents map changes", () => {
    setAgents([makeAgent({ id: "parent" }), makeAgent({ id: "child-a", parentAgentId: "parent" })]);
    const select = createSubagentsForParentSelector(params, EMPTY_PENDING_ARCHIVE_IDS);
    const before = select(useSessionStore.getState());

    useSessionStore.getState().setAgents(SERVER_ID, (current) => {
      const child = makeAgent({
        id: "child-b",
        parentAgentId: "parent",
        createdAt: new Date("2026-03-08T10:01:00.000Z"),
      });
      return new Map(current).set(child.id, child);
    });
    const after = select(useSessionStore.getState());

    expect(after).not.toBe(before);
    // child-b is newer, and the track now puts the newest row on top within a band.
    expect(after.map((row) => row.id)).toEqual(["child-b", "child-a"]);
  });

  it.each([0, 1])("tracks grandchild activity with %i daemon waits", (waitingOn) => {
    setAgents([
      makeAgent({ id: "parent" }),
      makeAgent({ id: "child", parentAgentId: "parent", waitingOn }),
      makeAgent({ id: "grandchild", parentAgentId: "child" }),
    ]);
    const select = createSubagentsForParentSelector(params, EMPTY_PENDING_ARCHIVE_IDS);
    const directChildren = () =>
      selectSubagentBucket(useSessionStore.getState().sessions[SERVER_ID]!.agentIndex, {
        serverId: SERVER_ID,
        agentId: "parent",
      });
    const bucket = directChildren();
    expect(bucket?.has("child")).toBe(true);
    const check = (hasBusyDescendant: boolean) => {
      expect(directChildren()).toBe(bucket);
      const rows = select(useSessionStore.getState());
      expect(rows[0]).toMatchObject({ waitingOn, hasBusyDescendant });
      expect(rows.filter(isFinishedSubagent)).toHaveLength(waitingOn || hasBusyDescendant ? 0 : 1);
    };
    check(false);
    for (const status of ["running", "idle"] as const) {
      useSessionStore
        .getState()
        .setAgents(SERVER_ID, (current) =>
          new Map(current).set("grandchild", { ...current.get("grandchild")!, status }),
        );
      check(status === "running");
    }
  });

  it("keeps the previous rows when a changed agents map yields the same rows", () => {
    setAgents([
      makeAgent({ id: "parent" }),
      makeAgent({ id: "child", parentAgentId: "parent" }),
      makeAgent({ id: "unrelated" }),
    ]);
    const select = createSubagentsForParentSelector(params, EMPTY_PENDING_ARCHIVE_IDS);
    const before = select(useSessionStore.getState());

    useSessionStore.getState().setAgents(SERVER_ID, (current) => {
      return new Map(current).set("unrelated", makeAgent({ id: "unrelated", status: "running" }));
    });

    expect(select(useSessionStore.getState())).toBe(before);
  });

  it("applies the pending archive ids it was created with", () => {
    setAgents([
      makeAgent({ id: "parent" }),
      makeAgent({ id: "child-a", parentAgentId: "parent" }),
      makeAgent({ id: "child-b", parentAgentId: "parent" }),
    ]);

    const rows = createSubagentsForParentSelector(
      params,
      new Set([`${SERVER_ID}:child-b`]),
    )(useSessionStore.getState());

    expect(rows.map((row) => row.id)).toEqual(["child-a"]);
  });
  it("does no agent map walks for 100 stream commits with unchanged source maps", () => {
    const agents = new IterationCountingMap<string, Agent>(
      Array.from({ length: 200 }, (_, i) => {
        const agent = makeAgent({
          id: `agent-${i}`,
          workspaceId: "workspace",
          parentAgentId: i < 3 ? null : `agent-${i % 3}`,
        });
        return [agent.id, agent] as const;
      }),
    );
    useSessionStore.getState().initializeSession(SERVER_ID, null as unknown as DaemonClient);
    useSessionStore.getState().setAgents(SERVER_ID, agents);
    const selectVisibility = createWorkspaceAgentVisibilitySelector({
      serverId: SERVER_ID,
      workspaceId: "workspace",
    });
    const selectChildren = Array.from({ length: 3 }, (_, i) =>
      createSubagentsForParentSelector(
        { serverId: SERVER_ID, parentAgentId: `agent-${i}` },
        EMPTY_PENDING_ARCHIVE_IDS,
      ),
    );
    const select = (state: ReturnType<typeof useSessionStore.getState>) => {
      selectVisibility(state);
      selectChildren.forEach((selector) => selector(state));
    };
    select(useSessionStore.getState());
    const reads = countFieldReads(agents.values());
    const before = agents.iterations;
    const unsubscribe = useSessionStore.subscribe(select);
    try {
      for (let tick = 0; tick < 100; tick++) {
        useSessionStore.getState().setAgentStreamState(SERVER_ID, "agent-0", {
          head: [
            {
              kind: "assistant_message",
              id: "message",
              text: `token ${tick}`,
              timestamp: AGENT_TIMESTAMP,
            },
          ],
        });
      }
      expect(useSessionStore.getState().sessions[SERVER_ID]?.agents).toBe(agents);
      expect(agents.iterations - before).toBe(0);
      expect(reads()).toBe(0);
    } finally {
      unsubscribe();
      useSessionStore.getState().clearSession(SERVER_ID);
    }
  });
});
