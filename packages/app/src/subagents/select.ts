import type { AgentAddress } from "@getpaseo/protocol/addresses";
import {
  getAgentStatusPriority,
  type AgentStateBucketInput,
} from "@getpaseo/protocol/agent-state-bucket";
import { useEffect, useMemo } from "react";
import { usePendingArchiveAgentKeys } from "@/hooks/use-archive-agent";
import { useRunAfterWorkspaceSwitch } from "@/mobile-panels/switch-cover";
import equal from "fast-deep-equal";
import { useStoreWithEqualityFn } from "zustand/traditional";
import { selectSubagentBucket } from "@/stores/session-agent-index";
import { useSessionStore, type Agent } from "@/stores/session-store";
import { parentPrefix, type ProviderDescriptors } from "./provider-index";
import {
  providerSubagentLifecycleStatus,
  refreshProviderSubagents,
  useProviderSubagentStore,
} from "./provider-store";
import type { ProviderSubagentDescriptorPayload } from "@getpaseo/protocol/messages";

export interface PaseoSubagentRow {
  kind: "paseo";
  address: AgentAddress;
  id: Agent["id"];
  provider: Agent["provider"];
  title: Agent["title"];
  /** Managed agents have a real title, so the union's task line is always absent for them. */
  description: null;
  subtitle: null;
  status: Agent["status"];
  /** Absent from older daemons. Lets a row find the workspace the agent runs in. */
  workspaceId?: Agent["workspaceId"];
  backgroundWork?: Agent["backgroundWork"];
  waitingOn?: Agent["waitingOn"];
  turn: Agent["turn"];
  requiresAttention: Agent["requiresAttention"];
  /**
   * Why the host flagged the row, and how many permission answers are outstanding. Ordering
   * reads them because `requiresAttention` alone cannot tell a permission question apart from a
   * turn that merely finished.
   */
  attentionReason?: Agent["attentionReason"];
  pendingPermissionCount?: number;
  createdAt: Agent["createdAt"];
}

export interface ProviderSubagentRow {
  kind: "provider";
  id: string;
  parentAgentId: string;
  provider: ProviderSubagentDescriptorPayload["provider"];
  // `title` is the subagent type ("Explore", "general-purpose") and repeats across a fan-out;
  // `description` is the task it was given. Both are carried so presentation can choose which
  // one names the row — collapsing them here is what makes every row read alike.
  title: string | null;
  description: string | null;
  /** Compact provider-owned context. The app displays it without interpreting its contents. */
  subtitle: string | null;
  status: ProviderSubagentDescriptorPayload["status"];
  requiresAttention: boolean;
  createdAt: Date;
}

export type SubagentRow = PaseoSubagentRow | ProviderSubagentRow;

type SessionStoreSnapshot = ReturnType<typeof useSessionStore.getState>;
type ProviderSubagentStoreSnapshot = Pick<
  ReturnType<typeof useProviderSubagentStore.getState>,
  "pendingArchivedIds" | "hiddenFromTrack"
> & {
  descriptors: Pick<ProviderDescriptors, "get">;
};

interface SelectSubagentsParams {
  serverId: string;
  parentAgentId: string;
  /** Select children of this provider subagent instead of children of the managed agent. */
  providerParentSubagentId?: string;
}

const EMPTY_SUBAGENT_ROWS: SubagentRow[] = [];
const EMPTY_PROVIDER_SUBAGENT_ROWS: ProviderSubagentRow[] = [];

function toSubagentRow(agent: Agent): SubagentRow {
  return {
    kind: "paseo",
    address: { serverId: agent.serverId, agentId: agent.id },
    id: agent.id,
    provider: agent.provider,
    title: agent.title,
    description: null,
    subtitle: null,
    status: agent.status,
    workspaceId: agent.workspaceId,
    backgroundWork: agent.backgroundWork,
    waitingOn: agent.waitingOn,
    turn: agent.turn,
    requiresAttention: agent.requiresAttention,
    attentionReason: agent.attentionReason,
    pendingPermissionCount: agent.pendingPermissions.length,
    createdAt: agent.createdAt,
  };
}

/**
 * The band a row sorts into, taken from the protocol's own agent-state priority table: the row
 * blocked on a permission answer first, then failures, then work in flight, then everything
 * settled. Within a band the newest sits on top, so a subagent that just started is visible
 * without scrolling.
 *
 * The band is derived from `attentionReason`, not from `requiresAttention`. The host sets that
 * flag with `attentionReason: "finished"` the moment a turn completes, so ranking on the boolean
 * alone put freshly finished rows in the same band as rows waiting on the user — and those rows
 * then buried the ones still running. `getAgentStatusPriority` keys off the reason instead,
 * which is what tells a stopped process apart from a finished one.
 *
 * Subagent rows have no read state of their own: the track is where a failed child stays visible
 * after the parent's attention was cleared, so a lifecycle `error` always ranks with the
 * failures. The shared table otherwise treats a read error as settled.
 */
function subagentRankInput(row: SubagentRow): AgentStateBucketInput {
  if (row.kind === "paseo") {
    const permission =
      (row.pendingPermissionCount ?? 0) > 0 || row.attentionReason === "permission";
    const failed = row.status === "error" && !permission;
    return {
      status: row.status,
      pendingPermissionCount: row.pendingPermissionCount ?? 0,
      attentionReason: failed ? "error" : (row.attentionReason ?? null),
      requiresAttention: failed ? true : row.requiresAttention,
      backgroundWork: row.backgroundWork,
    };
  }
  // Provider rows spell their lifecycle differently — `running | completed | failed | canceled`
  // against `initializing | idle | running | error | closed` — so `failed` has to become `error`
  // before the shared table can read it. Provider rows carry no `attentionReason` either, so a
  // failed child has to spell the unread-error input that keeps it in the failures band.
  const status = providerSubagentLifecycleStatus(row.status);
  return status === "error"
    ? { status, requiresAttention: true, attentionReason: "error" }
    : { status };
}

function compareSubagentRows(left: SubagentRow, right: SubagentRow): number {
  const byRank =
    getAgentStatusPriority(subagentRankInput(left)) -
    getAgentStatusPriority(subagentRankInput(right));
  if (byRank !== 0) return byRank;
  return right.createdAt.getTime() - left.createdAt.getTime();
}

type SubagentBucket = ReadonlyMap<string, Agent> | undefined;

/** Each host's direct subagents of this parent. */
function selectSubagentBuckets(
  state: SessionStoreSnapshot,
  params: SelectSubagentsParams,
): Array<[string, SubagentBucket]> {
  const parent = { serverId: params.serverId, agentId: params.parentAgentId };
  return Object.entries(state.sessions).map(([serverId, session]) => [
    serverId,
    selectSubagentBucket(session.agentIndex, parent),
  ]);
}

function isVisiblePaseoSubagent(
  agent: Agent,
  serverId: string,
  pendingArchiveIds?: ReadonlySet<string>,
): boolean {
  return (
    !agent.archivedAt &&
    !agent.background &&
    !(pendingArchiveIds && pendingArchiveIds.has(`${serverId}:${agent.id}`))
  );
}

function toSubagentRows(
  buckets: Array<[string, SubagentBucket]>,
  pendingArchiveIds: ReadonlySet<string>,
): SubagentRow[] {
  const rows: SubagentRow[] = [];
  for (const [serverId, bucket] of buckets) {
    for (const agent of bucket?.values() ?? []) {
      if (!isVisiblePaseoSubagent(agent, serverId, pendingArchiveIds)) continue;
      rows.push(toSubagentRow(agent));
    }
  }

  if (rows.length === 0) {
    return EMPTY_SUBAGENT_ROWS;
  }

  rows.sort(compareSubagentRows);
  return rows;
}

export function selectSubagentsForParent(
  state: SessionStoreSnapshot,
  params: SelectSubagentsParams,
  pendingArchiveIds: ReadonlySet<string>,
): SubagentRow[] {
  return toSubagentRows(selectSubagentBuckets(state, params), pendingArchiveIds);
}

// Session-store selectors run on every store update. Reuse the previous rows until one of this
// parent's buckets changes, and keep them when a recompute yields equal rows so the hook's
// equality check stays O(1).
export function createSubagentsForParentSelector(
  params: SelectSubagentsParams,
  pendingArchiveIds: ReadonlySet<string>,
): (state: SessionStoreSnapshot) => SubagentRow[] {
  let previousBuckets: Array<[string, SubagentBucket]> = [];
  let previousRows: SubagentRow[] | null = null;

  return (state) => {
    const buckets = selectSubagentBuckets(state, params);
    if (
      previousRows &&
      buckets.length === previousBuckets.length &&
      buckets.every(
        ([serverId, bucket], index) =>
          previousBuckets[index]?.[0] === serverId && previousBuckets[index]?.[1] === bucket,
      )
    ) {
      return previousRows;
    }

    const rows = toSubagentRows(buckets, pendingArchiveIds);
    previousBuckets = buckets;
    if (!previousRows || !equal(previousRows, rows)) {
      previousRows = rows;
    }
    return previousRows;
  };
}

function isVisibleProviderSubagent(
  state: ProviderSubagentStoreSnapshot,
  key: string,
  subagent: ProviderSubagentDescriptorPayload,
  params: SelectSubagentsParams,
  nestingSupported: boolean,
): boolean {
  if (
    subagent.archivedAt != null ||
    state.pendingArchivedIds.has(key) ||
    state.hiddenFromTrack.has(key)
  ) {
    return false;
  }
  if (
    nestingSupported &&
    (subagent.parentSubagentId ?? null) !== (params.providerParentSubagentId ?? null)
  ) {
    return false;
  }
  return true;
}

export function selectProviderSubagentsForParent(
  state: ProviderSubagentStoreSnapshot,
  params: SelectSubagentsParams,
  supported: boolean,
  nestingSupported = false,
): ProviderSubagentRow[] {
  if (!supported) return EMPTY_PROVIDER_SUBAGENT_ROWS;
  if (params.providerParentSubagentId && !nestingSupported) return EMPTY_PROVIDER_SUBAGENT_ROWS;
  const rows: ProviderSubagentRow[] = [];
  const bucket = state.descriptors.get(parentPrefix(params.serverId, params.parentAgentId));
  if (!bucket) return EMPTY_PROVIDER_SUBAGENT_ROWS;
  for (const [key, subagent] of bucket) {
    if (!isVisibleProviderSubagent(state, key, subagent, params, nestingSupported)) {
      continue;
    }
    rows.push({
      kind: "provider",
      id: subagent.id,
      parentAgentId: subagent.parentAgentId,
      provider: subagent.provider,
      title: subagent.title,
      description: subagent.description,
      subtitle: subagent.subtitle ?? null,
      status: subagent.status,
      requiresAttention: subagent.status === "failed",
      createdAt: new Date(subagent.createdAt),
    });
  }
  rows.sort(compareSubagentRows);
  return rows;
}

const ignoreProviderSubagentRefreshError = () => undefined;

/** Schedules one post-switch provider subagent list refresh for `parentAgentId`. */
export function useRefreshProviderSubagents({
  serverId,
  parentAgentId,
  enabled = true,
}: {
  serverId: string;
  parentAgentId: string;
  enabled?: boolean;
}): void {
  const client = useSessionStore((state) => {
    if (!enabled) return null;
    const session = state.sessions[serverId];
    return session?.serverInfo?.features?.providerSubagents === true
      ? (session.client ?? null)
      : null;
  });
  const runAfterSwitch = useRunAfterWorkspaceSwitch();

  useEffect(() => {
    if (!enabled || !client) return;
    return runAfterSwitch(() => {
      void refreshProviderSubagents(client, serverId, parentAgentId).catch(
        ignoreProviderSubagentRefreshError,
      );
    });
  }, [client, enabled, parentAgentId, runAfterSwitch, serverId]);
}

/** Lightweight presence check sharing the exact visibility rules of `useSubagentsForParent`. */
export function useHasSubagentsForParent(params: SelectSubagentsParams): boolean {
  const { serverId, parentAgentId, providerParentSubagentId } = params;
  const hasPaseo = useSessionStore((state) => {
    if (providerParentSubagentId) return false;
    const parent = { serverId, agentId: parentAgentId };
    for (const [hostId, session] of Object.entries(state.sessions)) {
      const bucket = selectSubagentBucket(session.agentIndex, parent);
      if (!bucket) continue;
      for (const agent of bucket.values()) {
        if (isVisiblePaseoSubagent(agent, hostId)) {
          return true;
        }
      }
    }
    return false;
  });
  const supported = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.providerSubagents === true,
  );
  const nestingSupported = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.providerSubagentNesting === true,
  );
  const hasProvider = useProviderSubagentStore((state) => {
    if (!supported) return false;
    if (providerParentSubagentId && !nestingSupported) return false;
    const bucket = state.descriptors.get(parentPrefix(serverId, parentAgentId));
    if (!bucket || bucket.size === 0) return false;
    for (const [key, subagent] of bucket) {
      if (isVisibleProviderSubagent(state, key, subagent, params, nestingSupported)) {
        return true;
      }
    }
    return false;
  });
  return hasPaseo || hasProvider;
}

export function useSubagentsForParent(
  params: SelectSubagentsParams,
  options: { refresh?: boolean } = {},
): SubagentRow[] {
  const { serverId, parentAgentId } = params;
  const pendingArchiveIds = usePendingArchiveAgentKeys();
  const selectPaseoRows = useMemo(
    () => createSubagentsForParentSelector({ serverId, parentAgentId }, pendingArchiveIds),
    [serverId, parentAgentId, pendingArchiveIds],
  );
  const paseoRows = useStoreWithEqualityFn(useSessionStore, selectPaseoRows, equal);
  const supported = useSessionStore(
    (state) => state.sessions[params.serverId]?.serverInfo?.features?.providerSubagents === true,
  );
  const nestingSupported = useSessionStore(
    (state) =>
      state.sessions[params.serverId]?.serverInfo?.features?.providerSubagentNesting === true,
  );
  const providerRows = useStoreWithEqualityFn(
    useProviderSubagentStore,
    (state) => selectProviderSubagentsForParent(state, params, supported, nestingSupported),
    equal,
  );

  useRefreshProviderSubagents({
    serverId: params.serverId,
    parentAgentId: params.parentAgentId,
    enabled: options.refresh !== false,
  });

  return useMemo(() => {
    if (params.providerParentSubagentId) return providerRows;
    if (providerRows.length === 0) return paseoRows;
    const rows = [...paseoRows, ...providerRows];
    rows.sort(compareSubagentRows);
    return rows;
  }, [params.providerParentSubagentId, paseoRows, providerRows]);
}
