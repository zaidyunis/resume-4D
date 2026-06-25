// Shared production limits. These mirror the server-side and database-level
// enforcement; the client uses them only for friendly messaging before a
// request is ever sent.

export const MAX_FILE_BYTES = 8 * 1024 * 1024; // 8 MB per file
export const MAX_CONTENT_FILES = 10; // saved source files per user
export const MAX_RESUMES = 50; // saved tailored resumes per user
export const MAX_JOB_TEXT_CHARS = 1_000_000; // ~1 MB of job posting text

export const ACCEPTED_FILE_TYPES = ".pdf,.docx,.txt,.md,.markdown";

export function formatBytes(bytes) {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.ceil(bytes / 1024)} KB`;
}
