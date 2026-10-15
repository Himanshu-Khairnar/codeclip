/**
 * Canonical file-type rules for the whole app.
 *
 * Keeping this in one dependency-free module means the upload signer, the
 * server fallback uploader, and the clip viewer can never disagree about how a
 * filename maps to a Cloudinary resource type or to a public_id.
 */

export type CloudinaryResourceType = "image" | "video" | "raw";

/** Uploaded as Cloudinary `image` assets (Cloudinary appends the format). */
export const IMAGE_EXTENSIONS = new Set([
  "jpg", "jpeg", "png", "gif", "webp", "ico", "bmp",
]);

/** Uploaded as Cloudinary `video` assets — audio uses the video asset type. */
export const VIDEO_AUDIO_EXTENSIONS = new Set([
  "mp4", "webm", "mov", "avi", "mkv",
  "mp3", "wav", "ogg", "m4a", "flac", "aac",
]);

/** Word / Excel / PowerPoint — previewed through the Office web viewer. */
export const OFFICE_EXTENSIONS = new Set(["doc", "docx", "xls", "xlsx", "ppt", "pptx"]);

/** Extensions the clip viewer can render inline. */
export const PREVIEW_EXTENSIONS = new Set([
  "jpg", "jpeg", "png", "gif", "webp", "svg",
  "mp4", "webm", "mp3", "wav", "ogg", "m4a", "flac",
  "pdf",
  ...OFFICE_EXTENSIONS,
  "txt", "md", "csv", "json", "log", "js", "ts", "py", "html", "css", "xml", "yaml", "yml",
]);

/** Extensions rendered as plain text in the viewer. */
export const TEXT_PREVIEW_EXTENSIONS = new Set([
  "txt", "md", "csv", "json", "log", "js", "ts", "jsx", "tsx", "py", "html", "css", "xml", "yaml", "yml",
]);

/** Lowercased, sanitized extension without the dot, or "" when absent. */
export function getFileExtension(filename: string): string {
  if (!filename) return "";
  const dot = filename.lastIndexOf(".");
  if (dot <= 0 || dot === filename.length - 1) return "";
  return filename.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function getResourceType(filename: string): CloudinaryResourceType {
  const ext = getFileExtension(filename);
  if (IMAGE_EXTENSIONS.has(ext)) return "image";
  if (VIDEO_AUDIO_EXTENSIONS.has(ext)) return "video";
  return "raw";
}

export function isPdf(filename: string): boolean {
  return getFileExtension(filename) === "pdf";
}

export function isOfficeDoc(filename: string): boolean {
  return OFFICE_EXTENSIONS.has(getFileExtension(filename));
}

/**
 * Embed URL for Microsoft's public Office viewer. The file must be reachable
 * by Microsoft's servers, which our Cloudinary delivery URLs are.
 */
export function officeViewerUrl(fileUrl: string): string {
  return `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(fileUrl)}`;
}

/**
 * Validate a new display name for an uploaded file. The extension must stay
 * the same so previews, icons and the stored Cloudinary asset keep matching.
 * Returns the cleaned name, or an error message.
 */
export function validateRename(
  current: string,
  next: string
): { ok: true; filename: string } | { ok: false; message: string } {
  const cleaned = next.trim().split(/[/\\]/).pop()?.trim() || "";
  if (!cleaned) return { ok: false, message: "File name can't be empty." };
  if (cleaned.length > 255) return { ok: false, message: "File name is too long." };
  if (cleaned === "." || cleaned === "..") return { ok: false, message: "That isn't a valid file name." };
  if (getFileExtension(cleaned) !== getFileExtension(current)) {
    const ext = getFileExtension(current);
    return { ok: false, message: ext ? `Keep the .${ext} extension.` : "The file extension can't change." };
  }
  return { ok: true, filename: cleaned };
}

export function isPreviewable(filename: string, resourceType?: string): boolean {
  return (
    PREVIEW_EXTENSIONS.has(getFileExtension(filename)) ||
    resourceType === "image" ||
    resourceType === "video"
  );
}

export function isTextPreview(filename: string): boolean {
  return TEXT_PREVIEW_EXTENSIONS.has(getFileExtension(filename));
}

/**
 * Cloudinary requires the file extension to be part of the public_id for
 * `raw` assets **only**. Media public_ids must *not* include it, otherwise the
 * delivered URL doubles up (e.g. `name.jpg.jpg`).
 *
 * Without the extension a raw delivery URL loses its format, so browsers
 * download an untyped file (and PDFs won't render) instead of serving it with
 * the right Content-Type.
 */
export function buildPublicId(
  filename: string,
  now: number = Date.now(),
  resourceType: CloudinaryResourceType = getResourceType(filename)
): string {
  const dot = filename.lastIndexOf(".");
  const base = dot > 0 ? filename.slice(0, dot) : filename;
  const baseName = base.split(/[/\\]/).pop() || base;
  const sanitized = baseName.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 100) || "file";
  const id = `${now}-${sanitized}`;
  const ext = getFileExtension(filename);
  return resourceType === "raw" && ext ? `${id}.${ext}` : id;
}

const AUDIO_EXTENSIONS = new Set(["mp3", "wav", "ogg", "m4a", "flac", "aac"]);

const KIND_LABELS = [
  ["image", "image", "images"],
  ["video", "video", "videos"],
  ["audio", "audio file", "audio files"],
  ["pdf", "PDF", "PDFs"],
  ["document", "document", "documents"],
  ["other", "file", "files"],
] as const;

type FileKind = (typeof KIND_LABELS)[number][0];

function fileKind(filename: string): FileKind {
  const ext = getFileExtension(filename);
  if (IMAGE_EXTENSIONS.has(ext) || ext === "svg") return "image";
  if (AUDIO_EXTENSIONS.has(ext)) return "audio";
  if (VIDEO_AUDIO_EXTENSIONS.has(ext)) return "video";
  if (ext === "pdf") return "pdf";
  if (OFFICE_EXTENSIONS.has(ext)) return "document";
  return "other";
}

/** Human summary of a file list by kind, e.g. "2 images, 1 PDF". */
export function summarizeFiles(filenames: string[]): string {
  const counts = new Map<FileKind, number>();
  for (const name of filenames) {
    const kind = fileKind(name);
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  return KIND_LABELS.filter(([kind]) => counts.has(kind))
    .map(([kind, one, many]) => {
      const n = counts.get(kind)!;
      return `${n} ${n === 1 ? one : many}`;
    })
    .join(", ");
}

/**
 * Small square thumbnail for a Cloudinary image delivery URL, or undefined
 * for anything that isn't one.
 */
export function thumbnailUrl(path: string, size = 96): string | undefined {
  const marker = "/image/upload/";
  if (!path.includes(marker)) return undefined;
  return path.replace(marker, `${marker}c_fill,w_${size},h_${size},q_auto,f_auto/`);
}
