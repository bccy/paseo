import type { Agent, SessionState } from "@/stores/session-store";
import {
  isAgentToolCallItem,
  type AgentToolCallItem,
  type StreamItem,
  type TodoEntry,
  type UserMessageItem,
} from "@/types/stream";
import { memoizeOnSessionMaps } from "@/utils/memoize-on-session-maps";

export type PetAgent = Pick<
  Agent,
  | "id"
  | "parentAgentId"
  | "archivedAt"
  | "lastActivityAt"
  | "updatedAt"
  | "turn"
  | "status"
  | "pendingPermissions"
  | "requiresAttention"
>;

export interface PetSession extends Pick<
  SessionState,
  "serverId" | "focusedAgentId" | "agentStreamHead" | "agentStreamTail" | "agentTasks"
> {
  agents: ReadonlyMap<string, PetAgent>;
}

interface PetStoreSource {
  sessions: Record<string, PetSession>;
}

interface ActiveAgent {
  serverId: string;
  agentId: string;
}

function activityAt(agent: PetAgent | undefined): number {
  return (agent?.lastActivityAt ?? agent?.updatedAt)?.getTime() ?? 0;
}

function pickActiveAgent(state: PetStoreSource): ActiveAgent | null {
  let best: ActiveAgent | null = null;
  let latest = Number.NEGATIVE_INFINITY;
  const sessions = Object.values(state.sessions);
  for (const session of sessions) {
    const agentId = session.focusedAgentId;
    if (agentId === null || !session.agents.has(agentId)) continue;
    const at = activityAt(session.agents.get(agentId));
    if (at > latest) {
      latest = at;
      best = { serverId: session.serverId, agentId };
    }
  }
  if (best) return best;
  for (const session of sessions) {
    for (const agent of session.agents.values()) {
      if (agent.archivedAt || agent.parentAgentId) continue;
      const at = activityAt(agent);
      if (at > latest) {
        latest = at;
        best = { serverId: session.serverId, agentId: agent.id };
      }
    }
  }
  return best;
}

interface StreamSummary {
  user: UserMessageItem | null;
  running: AgentToolCallItem | null;
  recent: AgentToolCallItem | null;
  thought: boolean | undefined;
  toolCount: number;
  atBoundary: boolean;
}

const EMPTY_STREAM: StreamSummary = {
  user: null,
  running: null,
  recent: null,
  thought: undefined,
  toolCount: 0,
  atBoundary: false,
};

function summarize(items: readonly StreamItem[], openTurnId: string | null): StreamSummary {
  const result = { ...EMPTY_STREAM };
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index];
    if (!item) continue;
    if (index === items.length - 1)
      result.thought = item.kind === "thought" && item.status === "loading";
    if (item.kind === "user_message") {
      result.user ??= item;
      if (openTurnId === null || item.turnId !== openTurnId) {
        result.atBoundary = true;
        break;
      }
    } else if (isAgentToolCallItem(item)) {
      result.toolCount += 1;
      result.recent ??= item;
      if (item.payload.data.status === "running") result.running ??= item;
    }
  }
  return result;
}

function createStreamReader() {
  const summaries = new WeakMap<
    readonly StreamItem[],
    { openTurnId: string | null; summary: StreamSummary }
  >();
  return (items: readonly StreamItem[] | undefined, openTurnId: string | null) => {
    if (!items?.length) return EMPTY_STREAM;
    const previous = summaries.get(items);
    if (previous?.openTurnId === openTurnId) return previous.summary;
    const summary = summarize(items, openTurnId);
    summaries.set(items, { openTurnId, summary });
    return summary;
  };
}

function commandOf(item: AgentToolCallItem | null): string | null {
  const detail = item?.payload.data.detail;
  return detail?.type === "shell" && typeof detail.command === "string" ? detail.command : null;
}

interface Signals {
  agent: PetAgent | undefined;
  user: UserMessageItem | null;
  running: AgentToolCallItem | null;
  recent: AgentToolCallItem | null;
  thought: boolean;
  turnToolCount: number;
}

function activitySnapshot(
  { agent, user, running, recent, thought, turnToolCount }: Signals,
  keywordId: string | null,
) {
  return {
    agentId: agent?.id ?? null,
    runningToolName: running?.payload.data.name ?? null,
    runningToolCommand: commandOf(running),
    runningToolAt: running?.timestamp.getTime() ?? 0,
    recentToolName: recent?.payload.data.name ?? null,
    recentToolCommand: commandOf(recent),
    recentToolAt: recent?.timestamp.getTime() ?? 0,
    turnToolCount,
    turnOpen: agent?.turn.phase === "open",
    thought,
    keywordId,
    userAt: user?.timestamp.getTime() ?? 0,
    agentError: agent?.status === "error",
    hasPendingPermission: (agent?.pendingPermissions.length ?? 0) > 0,
    requiresAttention: agent?.requiresAttention === true,
  };
}

const EMPTY_ACTIVITY = activitySnapshot(
  { ...EMPTY_STREAM, agent: undefined, thought: false, turnToolCount: 0 },
  null,
);

function createSignalReader() {
  const read = createStreamReader();
  return (session: PetSession, agent: PetAgent): Signals => {
    const { turn } = agent;
    const turnOpen = turn.phase === "open";
    const turnId = turnOpen ? turn.turnId : null;
    const head = read(session.agentStreamHead.get(agent.id), turnId);
    const tail = head.atBoundary
      ? EMPTY_STREAM
      : read(session.agentStreamTail.get(agent.id), turnId);
    return {
      agent,
      user: head.user ?? tail.user,
      running: turnOpen ? (head.running ?? tail.running) : null,
      recent: head.recent ?? tail.recent,
      thought: turnOpen && (head.thought ?? tail.thought ?? false),
      turnToolCount: head.toolCount + tail.toolCount,
    };
  };
}

export function createPetActivitySelector(
  matchKeyword: (text: string, enabled: boolean) => string | null,
) {
  const selectActive = memoizeOnSessionMaps<PetSession, PetStoreSource, ActiveAgent | null>(
    (session) => [session.serverId, session.agents, session.focusedAgentId],
    pickActiveAgent,
  );
  const readSignals = createSignalReader();
  const keywords = new WeakMap<UserMessageItem, string | null>();
  let previous: Signals | undefined;
  let result = EMPTY_ACTIVITY;
  return (state: PetStoreSource) => {
    const active = selectActive(state);
    if (!active) {
      previous = undefined;
      return EMPTY_ACTIVITY;
    }
    const session = state.sessions[active.serverId];
    const agent = session.agents.get(active.agentId);
    if (!agent) return EMPTY_ACTIVITY;
    const signals = readSignals(session, agent);
    const { user, running, recent, thought, turnToolCount } = signals;
    if (
      previous?.agent === agent &&
      previous.user === user &&
      previous.running === running &&
      previous.recent === recent &&
      previous.thought === thought &&
      previous.turnToolCount === turnToolCount
    )
      return result;
    if (user && !keywords.has(user)) keywords.set(user, matchKeyword(user.text, true));
    result = activitySnapshot(signals, user ? (keywords.get(user) ?? null) : null);
    previous = signals;
    return result;
  };
}

interface TodoListSnapshot {
  agentId: string;
  tasks: readonly TodoEntry[];
}

function selectMostRecentTodoList(state: PetStoreSource): TodoListSnapshot | null {
  let rootList: TodoListSnapshot | null = null;
  let rootActivity = Number.NEGATIVE_INFINITY;
  let otherList: TodoListSnapshot | null = null;
  let otherActivity = Number.NEGATIVE_INFINITY;

  for (const session of Object.values(state.sessions)) {
    for (const [agentId, tasks] of session.agentTasks) {
      if (tasks.length === 0) continue;
      const agent = session.agents.get(agentId);
      if (agent?.archivedAt) continue;
      const activity = activityAt(agent);
      if (!agent?.parentAgentId) {
        if (activity > rootActivity) {
          rootActivity = activity;
          rootList = { agentId, tasks };
        }
      } else if (activity > otherActivity) {
        otherActivity = activity;
        otherList = { agentId, tasks };
      }
    }
  }
  return rootList ?? otherList;
}

export function createPetTodoListSelector() {
  return memoizeOnSessionMaps<PetSession, PetStoreSource, TodoListSnapshot | null>(
    (session) => [session.agents, session.agentTasks],
    selectMostRecentTodoList,
  );
}
