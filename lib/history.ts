/**
 * Clips created on or opened from this device, kept in localStorage. The
 * owner token stored here is what lets this browser edit or delete a clip.
 * Client-only — never import from server code.
 */

export type HistoryKind = "created" | "accessed";

export interface HistoryItem {
  code: string;
  /** Absent on items saved by older versions, which were all created here. */
  kind?: HistoryKind;
  url: string;
  textSnippet: string;
  fileCount: number;
  /** e.g. "2 images, 1 PDF" — absent on items saved by older versions. */
  fileSummary?: string;
  totalSize?: number;
  /** Cloudinary thumbnail of the first image, if any. */
  thumbnail?: string;
  createdAt: number;
  expiresAt?: number;
  ownerToken?: string;
  /** Last time this device opened the clip. */
  accessedAt?: number;
}

const HISTORY_KEY = "codeclip-history";
const MAX_ITEMS = 30;

/** Items saved before `kind` existed were all created on this device. */
export function historyKind(item: HistoryItem): HistoryKind {
  return item.kind ?? (item.ownerToken ? "created" : "accessed");
}

function write(items: HistoryItem[]) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(items));
  } catch {
    // storage full or blocked — ignore
  }
}

/** Saved clips, minus any that have already expired. */
export function loadHistory(): HistoryItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    const items = raw ? (JSON.parse(raw) as HistoryItem[]) : [];
    const live = items.filter((h) => !h.expiresAt || h.expiresAt > Date.now());
    if (live.length !== items.length) write(live);
    return live;
  } catch {
    return [];
  }
}

export function saveHistoryItem(item: HistoryItem) {
  const items = loadHistory().filter((h) => h.code !== item.code);
  items.unshift(item);
  write(items.slice(0, MAX_ITEMS));
}

export interface AccessedClip {
  code: string;
  text?: string;
  files: { filename: string; path: string; size: number }[];
  createdAt?: string;
  expiresAt?: string;
  fileSummary: string;
  thumbnail?: string;
}

/**
 * Remember a clip this device opened. A clip created here keeps its
 * "created" entry (and owner token); only its snapshot and access time
 * are refreshed.
 */
export function recordAccessedClip(clip: AccessedClip) {
  const existing = loadHistory().find((h) => h.code === clip.code);
  const now = Date.now();
  const expiresAt = clip.expiresAt ? new Date(clip.expiresAt).getTime() : existing?.expiresAt;
  saveHistoryItem({
    ...existing,
    code: clip.code,
    kind: existing ? historyKind(existing) : "accessed",
    url: existing?.url ?? `${window.location.origin}/clip/${clip.code}`,
    textSnippet: (clip.text || "").trim().slice(0, 80),
    fileCount: clip.files.length,
    fileSummary: clip.fileSummary,
    totalSize: clip.files.reduce((s, f) => s + (f.size || 0), 0),
    thumbnail: clip.thumbnail,
    createdAt: existing?.createdAt ?? (clip.createdAt ? new Date(clip.createdAt).getTime() : now),
    expiresAt,
    accessedAt: now,
  });
}

export function removeHistoryItem(code: string): HistoryItem[] {
  const next = loadHistory().filter((h) => h.code !== code);
  write(next);
  return next;
}

export function getOwnerToken(code: string): string | undefined {
  return loadHistory().find((h) => h.code === code)?.ownerToken;
}

/** Headers that identify this browser as the clip's creator, if it is. */
export function ownerHeaders(code: string): Record<string, string> {
  const token = getOwnerToken(code);
  return token ? { "x-owner-token": token } : {};
}
