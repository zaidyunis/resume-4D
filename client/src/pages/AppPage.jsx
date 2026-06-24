import { useCallback, useEffect, useMemo, useState } from "react";

import { useAuth } from "../auth/AuthContext.jsx";
import {
  addContentFiles,
  addJob,
  clearContentFiles,
  deleteContentFile,
  deleteJob,
  listContentFiles,
  listJobs,
} from "../lib/db.js";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "";

async function parseJsonResponse(response) {
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(data?.error || "Request failed. Please try again.");
  }
  return data;
}

async function extractFiles(files) {
  const formData = new FormData();
  Array.from(files).forEach((file) => formData.append("files", file));
  const response = await fetch(`${API_BASE}/api/extract`, {
    method: "POST",
    body: formData,
  });
  return parseJsonResponse(response);
}

function downloadBase64Docx(base64, filename) {
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  const blob = new Blob([bytes], {
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function jobTitleFromPosting(posting) {
  const firstLine = posting
    .split("\n")
    .map((line) => line.trim())
    .find(Boolean);
  if (firstLine) {
    return firstLine.length > 60 ? `${firstLine.slice(0, 57)}...` : firstLine;
  }
  return `Resume ${new Date().toLocaleDateString()}`;
}

function AppPage() {
  const { user, signOut } = useAuth();

  const [contentFiles, setContentFiles] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [jobMode, setJobMode] = useState("paste");
  const [resumeName, setResumeName] = useState("");
  const [jobText, setJobText] = useState("");
  const [jobUrl, setJobUrl] = useState("");
  const [jobFileName, setJobFileName] = useState("");
  const [selectedJob, setSelectedJob] = useState(null);
  const [loading, setLoading] = useState("");
  const [error, setError] = useState("");

  const hasProfile = contentFiles.length > 0;

  const profileSummary = useMemo(() => {
    const totalChars = contentFiles.reduce(
      (sum, file) => sum + (file.content?.length || 0),
      0,
    );
    return `${contentFiles.length} file${contentFiles.length === 1 ? "" : "s"} · ${totalChars.toLocaleString()} characters`;
  }, [contentFiles]);

  const loadData = useCallback(async () => {
    setError("");
    try {
      const [files, history] = await Promise.all([listContentFiles(), listJobs()]);
      setContentFiles(files);
      setJobs(history);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleProfileUpload(event) {
    const files = event.target.files;
    if (!files?.length) return;
    setError("");
    setLoading("Extracting and saving files...");
    try {
      const data = await extractFiles(files);
      await addContentFiles(data.files);
      await loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading("");
      event.target.value = "";
    }
  }

  async function handleDeleteFile(id) {
    setError("");
    try {
      await deleteContentFile(id);
      setContentFiles((current) => current.filter((file) => file.id !== id));
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleClearProfile() {
    setError("");
    try {
      await clearContentFiles();
      setContentFiles([]);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleJobFileUpload(event) {
    const files = event.target.files;
    if (!files?.length) return;
    setError("");
    setLoading("Extracting job posting file...");
    try {
      const data = await extractFiles(files);
      setJobText(data.files.map((file) => file.text).join("\n\n"));
      setJobFileName(data.files.map((file) => file.name).join(", "));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading("");
      event.target.value = "";
    }
  }

  async function getJobPostingText() {
    if (jobMode === "url") {
      const response = await fetch(`${API_BASE}/api/fetch-url`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: jobUrl }),
      });
      const data = await parseJsonResponse(response);
      return data.text;
    }
    return jobText;
  }

  async function handleGenerate(event) {
    event.preventDefault();
    setError("");

    if (!hasProfile) {
      setError("Upload at least one content file first.");
      return;
    }
    if (jobMode === "url" && !jobUrl.trim()) {
      setError("Enter a job posting URL.");
      return;
    }
    if (jobMode !== "url" && !jobText.trim()) {
      setError("Add a job posting before generating.");
      return;
    }

    setLoading("Generating tailored resume...");
    try {
      const postingText = await getJobPostingText();
      const response = await fetch(`${API_BASE}/api/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contentFiles: contentFiles.map((file) => ({
            name: file.name,
            text: file.content,
          })),
          jobPosting: postingText,
        }),
      });
      const data = await parseJsonResponse(response);

      const saved = await addJob({
        title: resumeName.trim() || jobTitleFromPosting(postingText),
        jobPosting: postingText,
        hardKeywords: data.hardKeywords,
        softKeywords: data.softKeywords,
        previewText: data.previewText,
        docxBase64: data.docxBase64,
      });
      if (saved) {
        setJobs((current) => [saved, ...current]);
        setSelectedJob(saved);
        setResumeName("");
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading("");
    }
  }

  async function handleDeleteJob(id) {
    setError("");
    try {
      await deleteJob(id);
      setJobs((current) => current.filter((job) => job.id !== id));
      setSelectedJob((current) => (current?.id === id ? null : current));
    } catch (err) {
      setError(err.message);
    }
  }

  const modes = [
    ["paste", "Paste"],
    ["url", "URL"],
    ["file", "File"],
  ];

  return (
    <div className="min-h-screen bg-white text-black">
      <header className="flex items-center justify-between border-b border-neutral-200 px-6 py-4">
        <span className="text-base font-semibold tracking-tight">Resume Tailor</span>
        <div className="flex items-center gap-4 text-sm text-neutral-500">
          <span>{user?.email}</span>
          <button
            className="text-black underline underline-offset-2"
            type="button"
            onClick={() => signOut()}
          >
            Sign out
          </button>
        </div>
      </header>

      <main className="mx-auto flex max-w-3xl flex-col gap-16 px-6 py-12">
        {error ? (
          <p className="border border-red-300 px-3 py-2 text-sm text-red-600">{error}</p>
        ) : null}
        {loading ? <p className="text-sm text-neutral-500">{loading}</p> : null}

        <section className="flex flex-col gap-5">
          <div className="flex items-baseline justify-between">
            <h2 className="text-lg font-semibold tracking-tight">1. Your content</h2>
            {hasProfile ? (
              <button
                className="text-sm text-neutral-500 underline underline-offset-2 hover:text-black"
                type="button"
                onClick={handleClearProfile}
              >
                Clear all
              </button>
            ) : null}
          </div>
          <p className="text-sm text-neutral-500">
            Upload everything you might put on a resume. PDF, DOCX, TXT, or
            Markdown; only the text is stored.
          </p>

          <label className="cursor-pointer border border-neutral-300 px-4 py-3 text-sm hover:border-black">
            <span className="font-medium">Upload files</span>
            <input
              className="sr-only"
              type="file"
              multiple
              accept=".pdf,.docx,.txt,.md,.markdown"
              onChange={handleProfileUpload}
            />
          </label>

          {hasProfile ? (
            <div className="flex flex-col gap-2">
              <p className="text-sm text-neutral-500">{profileSummary}</p>
              <ul className="flex flex-col divide-y divide-neutral-200 border border-neutral-200">
                {contentFiles.map((file) => (
                  <li
                    className="flex items-center justify-between px-3 py-2 text-sm"
                    key={file.id}
                  >
                    <span className="truncate">{file.name}</span>
                    <button
                      className="ml-4 shrink-0 text-neutral-500 underline underline-offset-2 hover:text-black"
                      type="button"
                      onClick={() => handleDeleteFile(file.id)}
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>

        <section className="flex flex-col gap-5">
          <h2 className="text-lg font-semibold tracking-tight">2. New job</h2>

          <div className="flex gap-4 text-sm">
            {modes.map(([value, label]) => (
              <button
                className={
                  jobMode === value
                    ? "text-[var(--accent)] underline underline-offset-4"
                    : "text-neutral-500 hover:text-black"
                }
                key={value}
                type="button"
                onClick={() => setJobMode(value)}
              >
                {label}
              </button>
            ))}
          </div>

          <form className="flex flex-col gap-4" onSubmit={handleGenerate}>
            <label className="flex flex-col gap-1.5">
              <span className="text-sm text-black">Resume name</span>
              <input
                className="border border-neutral-300 px-3 py-2 text-sm outline-none focus:border-black"
                placeholder="e.g. Acme Frontend Engineer (optional)"
                type="text"
                value={resumeName}
                onChange={(event) => setResumeName(event.target.value)}
              />
            </label>

            {jobMode === "url" ? (
              <input
                className="border border-neutral-300 px-3 py-2 text-sm outline-none focus:border-black"
                placeholder="https://company.com/jobs/role"
                type="url"
                value={jobUrl}
                onChange={(event) => setJobUrl(event.target.value)}
              />
            ) : null}

            {jobMode === "file" ? (
              <div className="flex flex-col gap-2">
                <label className="cursor-pointer border border-neutral-300 px-4 py-3 text-sm hover:border-black">
                  <span className="font-medium">Upload job posting</span>
                  <input
                    className="sr-only"
                    type="file"
                    accept=".pdf,.docx,.txt,.md,.markdown"
                    onChange={handleJobFileUpload}
                  />
                </label>
                {jobFileName ? (
                  <p className="text-sm text-neutral-500">Loaded: {jobFileName}</p>
                ) : null}
              </div>
            ) : null}

            {jobMode !== "url" ? (
              <textarea
                className="min-h-56 border border-neutral-300 px-3 py-2 text-sm outline-none focus:border-black"
                placeholder="Paste the job description here..."
                value={jobText}
                onChange={(event) => setJobText(event.target.value)}
              />
            ) : null}

            <button
              className="self-start bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
              type="submit"
              disabled={Boolean(loading)}
            >
              Generate tailored resume
            </button>
          </form>
        </section>

        <section className="flex flex-col gap-5">
          <h2 className="text-lg font-semibold tracking-tight">3. Result</h2>
          {selectedJob ? (
            <ResultView job={selectedJob} />
          ) : (
            <p className="text-sm text-neutral-500">
              Generate a resume or open one from your history to view it here.
            </p>
          )}
        </section>

        <section className="flex flex-col gap-5">
          <h2 className="text-lg font-semibold tracking-tight">History</h2>
          {jobs.length ? (
            <ul className="flex flex-col divide-y divide-neutral-200 border border-neutral-200">
              {jobs.map((job) => (
                <li
                  className="flex items-center justify-between gap-4 px-3 py-2 text-sm"
                  key={job.id}
                >
                  <button
                    className="min-w-0 flex-1 text-left"
                    type="button"
                    onClick={() => setSelectedJob(job)}
                  >
                    <span className="block truncate">{job.title}</span>
                    <span className="text-xs text-neutral-500">
                      {new Date(job.created_at).toLocaleString()}
                    </span>
                  </button>
                  <button
                    className="shrink-0 text-neutral-500 underline underline-offset-2 hover:text-black"
                    type="button"
                    onClick={() => handleDeleteJob(job.id)}
                  >
                    Delete
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-neutral-500">No past resumes yet.</p>
          )}
        </section>
      </main>
    </div>
  );
}

function ResultView({ job }) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4">
        <KeywordRow label="Hard keywords" keywords={job.hard_keywords} />
        <KeywordRow label="Soft keywords" keywords={job.soft_keywords} />
      </div>

      {job.docx_base64 ? (
        <button
          className="self-start bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90"
          type="button"
          onClick={() => downloadBase64Docx(job.docx_base64, "tailored-resume.docx")}
        >
          Download DOCX
        </button>
      ) : null}

      <div className="border border-neutral-200 p-4">
        <p className="mb-3 text-xs uppercase tracking-wide text-neutral-500">
          Preview (text only; the DOCX uses the standard format)
        </p>
        <pre className="whitespace-pre-wrap text-sm leading-6 text-black">
          {job.preview_text}
        </pre>
      </div>
    </div>
  );
}

function KeywordRow({ label, keywords }) {
  const list = Array.isArray(keywords) ? keywords : [];
  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium">{label}</span>
      {list.length ? (
        <div className="flex flex-wrap gap-2">
          {list.map((keyword) => (
            <span
              className="border border-neutral-300 px-2 py-0.5 text-xs text-neutral-700"
              key={keyword}
            >
              {keyword}
            </span>
          ))}
        </div>
      ) : (
        <span className="text-sm text-neutral-500">None.</span>
      )}
    </div>
  );
}

export default AppPage;
