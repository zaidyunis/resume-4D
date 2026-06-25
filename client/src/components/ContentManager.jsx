import { useMemo, useState } from "react";

import { useData } from "../data/DataContext.jsx";
import { extractFiles } from "../lib/api.js";
import {
  ACCEPTED_FILE_TYPES,
  MAX_CONTENT_FILES,
  MAX_FILE_BYTES,
  formatBytes,
} from "../lib/limits.js";

// Shared content-pool UI used by both the first-run onboarding step and the
// settings page. Handles client-side size/count limits and upload extraction.
function ContentManager({ onUploaded, showList = true, allowClear = true }) {
  const { contentFiles, addContent, removeContent, clearContent } = useData();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const summary = useMemo(() => {
    const totalChars = contentFiles.reduce(
      (sum, file) => sum + (file.content?.length || 0),
      0,
    );
    const count = contentFiles.length;
    return `${count}/${MAX_CONTENT_FILES} file${count === 1 ? "" : "s"} · ${totalChars.toLocaleString()} characters`;
  }, [contentFiles]);

  async function handleUpload(event) {
    const selected = Array.from(event.target.files || []);
    event.target.value = "";
    if (!selected.length) return;
    setError("");

    if (contentFiles.length + selected.length > MAX_CONTENT_FILES) {
      setError(
        `You can store at most ${MAX_CONTENT_FILES} content files. Remove some first.`,
      );
      return;
    }

    const tooBig = selected.find((file) => file.size > MAX_FILE_BYTES);
    if (tooBig) {
      setError(
        `${tooBig.name} is ${formatBytes(tooBig.size)}; the limit is ${formatBytes(MAX_FILE_BYTES)} per file.`,
      );
      return;
    }

    setBusy("Extracting and saving files...");
    try {
      const data = await extractFiles(selected);
      await addContent(data.files);
      onUploaded?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  }

  async function handleRemove(id) {
    setError("");
    try {
      await removeContent(id);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleClear() {
    setError("");
    try {
      await clearContent();
    } catch (err) {
      setError(err.message);
    }
  }

  const atLimit = contentFiles.length >= MAX_CONTENT_FILES;

  return (
    <div className="flex flex-col gap-5">
      {error ? (
        <p className="border border-red-300 px-3 py-2 text-sm text-red-600">{error}</p>
      ) : null}
      {busy ? <p className="label-mono text-neutral-500">{busy}</p> : null}

      <label
        className={[
          "cursor-pointer border border-neutral-300 px-4 py-3 text-sm transition-colors hover:border-black",
          atLimit ? "pointer-events-none opacity-40" : "",
        ].join(" ")}
      >
        <span className="font-medium">Upload files</span>
        <span className="label-mono ml-2">PDF · DOCX · TXT · MD</span>
        <input
          className="sr-only"
          type="file"
          multiple
          accept={ACCEPTED_FILE_TYPES}
          onChange={handleUpload}
          disabled={atLimit || Boolean(busy)}
        />
      </label>

      {showList && contentFiles.length ? (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <p className="label-mono">{summary}</p>
            {allowClear ? (
              <button
                className="label-mono text-neutral-500 underline underline-offset-4 hover:text-black"
                type="button"
                onClick={handleClear}
              >
                Clear all
              </button>
            ) : null}
          </div>
          <ul className="flex flex-col divide-y divide-neutral-200 border border-neutral-200">
            {contentFiles.map((file) => (
              <li
                className="flex items-center justify-between px-3 py-2 text-sm"
                key={file.id}
              >
                <span className="truncate">{file.name}</span>
                <button
                  className="label-mono ml-4 shrink-0 text-neutral-500 underline underline-offset-4 hover:text-black"
                  type="button"
                  onClick={() => handleRemove(file.id)}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

export default ContentManager;
