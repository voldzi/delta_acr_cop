import type { MessagingBootstrapResponse } from "./types.js";
import {
  chatBridgeChannelName,
  chatUnreadStorageKey,
  chatVoiceCallStorageKey,
  decodeChatVoiceCall,
  decodeChatSummary,
  decodeChatUnread,
  encodeChatVoiceCall,
  encodeChatSummary,
  encodeChatUnread,
  type ChatSummaryMessage,
  type ChatVoiceCallMessage
} from "./bridge.js";

const matrixDeviceIdStoragePrefix = "cop.messaging.matrixDeviceId.v2";
const fallbackMatrixDeviceIds = new Map<string, string>();

export function getOrCreateMatrixDeviceId(ownerId: string): string {
  const storageKey = `${matrixDeviceIdStoragePrefix}.${stableStorageKey(ownerId)}`;
  try {
    const stored = window.localStorage.getItem(storageKey);
    if (isValidMatrixDeviceId(stored)) {
      return stored;
    }
    const next = createMatrixDeviceId();
    window.localStorage.setItem(storageKey, next);
    return next;
  } catch {
    const fallback = fallbackMatrixDeviceIds.get(storageKey) ?? createMatrixDeviceId();
    fallbackMatrixDeviceIds.set(storageKey, fallback);
    return fallback;
  }
}

export function rotateMatrixDeviceId(ownerId: string): string {
  const storageKey = `${matrixDeviceIdStoragePrefix}.${stableStorageKey(ownerId)}`;
  const next = createMatrixDeviceId();
  try {
    window.localStorage.setItem(storageKey, next);
  } catch {
    fallbackMatrixDeviceIds.set(storageKey, next);
  }
  return next;
}

export function publishChatUnreadCount(count: number): void {
  const payload = encodeChatUnread(count);
  publishChatBridgePayload(payload);
}

export function publishChatSummarySnapshot(input: {
  syncState: ChatSummaryMessage["syncState"];
  totalUnread: number;
  unreadRooms?: ChatSummaryMessage["unreadRooms"];
}): void {
  const payload = encodeChatSummary(input);
  publishChatBridgePayload(payload, encodeChatUnread(payload.totalUnread));
}

export function publishChatVoiceCallSnapshot(input: {
  callId: string;
  direction: ChatVoiceCallMessage["direction"];
  eligibleParticipants?: ChatVoiceCallMessage["eligibleParticipants"];
  kind?: ChatVoiceCallMessage["kind"];
  participants?: ChatVoiceCallMessage["participants"];
  phase: ChatVoiceCallMessage["phase"];
  roomId: string;
  title?: string;
}): void {
  const payload = encodeChatVoiceCall(input);
  publishChatBridgePayload(payload, null);
}

function publishChatBridgePayload(
  payload: ChatSummaryMessage | ChatVoiceCallMessage | ReturnType<typeof encodeChatUnread>,
  storedPayload: typeof payload | null = payload
): void {
  if (window.parent !== window) {
    window.parent.postMessage(payload, window.location.origin);
  }
  try {
    if (storedPayload) {
      window.localStorage.setItem(chatUnreadStorageKey, JSON.stringify(storedPayload));
    }
    window.localStorage.removeItem(chatVoiceCallStorageKey);
  } catch {
    // Same-origin host bridge sync is best effort; chat must keep working when storage is blocked.
  }
  if (typeof BroadcastChannel !== "undefined") {
    try {
      const channel = new BroadcastChannel(chatBridgeChannelName);
      channel.postMessage(payload);
      channel.close();
    } catch {
      // BroadcastChannel is optional and may be blocked in private browsing modes.
    }
  }
}

export function applyChatUnreadPayload(value: unknown, onCount: (count: number) => void): boolean {
  const count = decodeChatUnread(value);
  if (count === null) {
    return false;
  }
  onCount(count);
  return true;
}

export function applyChatSummaryPayload(value: unknown, onSummary: (summary: ChatSummaryMessage) => void): boolean {
  const summary = decodeChatSummary(value);
  if (!summary) {
    return false;
  }
  onSummary(summary);
  return true;
}

export function applyChatVoiceCallPayload(value: unknown, onVoiceCall: (call: ChatVoiceCallMessage) => void): boolean {
  const call = decodeChatVoiceCall(value);
  if (!call) {
    return false;
  }
  onVoiceCall(call);
  return true;
}

export function readStoredChatUnreadCount(): number | null {
  try {
    const stored = window.localStorage.getItem(chatUnreadStorageKey);
    let count: number | null = null;
    if (stored) {
      const parsed = JSON.parse(stored) as unknown;
      const summary = decodeChatSummary(parsed);
      if (summary) {
        return summary.totalUnread;
      }
      applyChatUnreadPayload(parsed, (nextCount) => {
        count = nextCount;
      });
    }
    return count;
  } catch {
    return null;
  }
}

export function readStoredChatSummarySnapshot(): ChatSummaryMessage | null {
  try {
    const stored = window.localStorage.getItem(chatUnreadStorageKey);
    const snapshot = stored ? decodeChatSummary(JSON.parse(stored) as unknown) : null;
    if (!snapshot) return null;
    const summary = { ...snapshot, unreadRooms: [] };
    if (snapshot.unreadRooms.length > 0) window.localStorage.setItem(chatUnreadStorageKey, JSON.stringify(summary));
    return summary;
  } catch {
    return null;
  }
}

export function readStoredChatVoiceCallSnapshot(): ChatVoiceCallMessage | null {
  try {
    window.localStorage.removeItem(chatVoiceCallStorageKey);
  } catch {
    // Older clients may have stored a call snapshot.
  }
  return null;
}

export function clearStoredChatBridgeSnapshots(): void {
  try {
    window.localStorage.removeItem(chatUnreadStorageKey);
    window.localStorage.removeItem(chatVoiceCallStorageKey);
  } catch {
    // Blocked storage cannot participate in the bridge.
  }
}

export async function fetchMatrixUnreadCount(
  bootstrap: MessagingBootstrapResponse,
  signal?: AbortSignal
): Promise<number> {
  if (!bootstrap.homeserverBaseUrl || !bootstrap.accessToken) {
    return 0;
  }
  const filter = {
    presence: { limit: 0 },
    room: {
      account_data: { limit: 0 },
      ephemeral: { limit: 0 },
      state: { limit: 0 },
      timeline: { limit: 0 }
    }
  };
  const params = new URLSearchParams({
    filter: JSON.stringify(filter),
    timeout: "0"
  });
  const response = await fetch(
    `${trimTrailingSlash(bootstrap.homeserverBaseUrl)}/_matrix/client/v3/sync?${params.toString()}`,
    {
      headers: { Authorization: `Bearer ${bootstrap.accessToken}` },
      signal
    }
  );
  if (!response.ok) {
    throw new Error(`Matrix unread sync failed: ${response.status}`);
  }
  const payload = (await response.json()) as MatrixSyncUnreadResponse;
  const joinedRooms = payload.rooms?.join ?? {};
  const inviteCount = Object.keys(payload.rooms?.invite ?? {}).length;
  const joinedCount = Object.values(joinedRooms).reduce((total, room) => {
    const notificationCount = Number(room?.unread_notifications?.notification_count ?? 0);
    return total + (Number.isFinite(notificationCount) ? Math.max(0, notificationCount) : 0);
  }, 0);
  return joinedCount + inviteCount;
}

interface MatrixSyncUnreadResponse {
  rooms?: {
    invite?: Record<string, unknown>;
    join?: Record<
      string,
      {
        unread_notifications?: {
          highlight_count?: number;
          notification_count?: number;
        };
      }
    >;
  };
}

function createMatrixDeviceId(): string {
  const bytes = new Uint8Array(16);
  globalThis.crypto?.getRandomValues?.(bytes);
  if (bytes.every((value) => value === 0)) {
    return `COPWEB.${Date.now().toString(36)}`;
  }
  return `COPWEB.${Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("")}`;
}

function isValidMatrixDeviceId(value: string | null): value is string {
  return Boolean(value && /^[A-Za-z0-9._=-]{1,64}$/u.test(value));
}

function stableStorageKey(value: string): string {
  return (
    value
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._=-]+/gu, "_")
      .slice(0, 96) || "anonymous"
  );
}

function trimTrailingSlash(value: string): string {
  return value.replace(/\/+$/u, "");
}
