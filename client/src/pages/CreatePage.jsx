import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { useData } from "../data/DataContext.jsx";
import { extractFiles, fetchUrlText, generateResume } from "../lib/api.js";
import {
  ACCEPTED_FILE_TYPES,
  MAX_FILE_BYTES,
  MAX_JOB_TEXT_CHARS,
  MAX_RESUMES,
  formatBytes,
} from "../lib/limits.js";

const MODES = [
  ["paste", "Paste"],
  ["url", "URL"],
  ["file", "File"],
];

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

function CreatePage() {
  const navigate = useNavigate();
  const { contentFiles, jobs, addResume } = useData();

  const [jobMode, setJobMode] = useState("paste");
  const [resumeName, setResumeName] = useState("");
  const [jobText, setJobText] = useState("");
  const [jobUrl, setJobUrl] = useState("");
  const [jobFileName, setJobFileName] = useState("");
  const [loading, setLoading] = useState("");
  const [error, setError] = useState("");

  const atResumeLimit = jobs.length >= MAX_RESUMES;

  async function handleJobFileUpload(event) {
    const selected = Array.from(event.target.files || []);
    event.target.value = "";
    if (!selected.length) return;
    setError("");

    const tooBig = selected.find((file) => file.size > MAX_FILE_BYTES);
    if (tooBig) {
      setError(
        `${tooBig.name} is ${formatBytes(tooBig.size)}; the limit is ${formatBytes(MAX_FILE_BYTES)}.`,
      );
      return;
    }

    setLoading("Extracting job posting...");
    try {
      const data = await extractFiles(selected);
      setJobText(data.files.map((file) => file.text).join("\n\n"));
      setJobFileName(data.files.map((file) => file.name).join(", "));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading("");
    }
  }

  async function resolveJobText() {
    if (jobMode === "url") {
      return fetchUrlText(jobUrl);
    }
    return jobText;
  }

  async function handleGenerate(event) {
    event.preventDefault();
    setError("");

    if (atResumeLimit) {
      setError(
        `You have reached the limit of ${MAX_RESUMES} saved resumes. Delete some from Resumes first.`,
      );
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
    if (jobText.length > MAX_JOB_TEXT_CHARS) {
      setError("That job posting is too long. Trim it down and try again.");
      return;
    }

    setLoading("Generating tailored resume...");
    try {
      const postingText = await resolveJobText();
      if (postingText.length > MAX_JOB_TEXT_CHARS) {
        setError("That job posting is too long. Trim it down and try again.");
        return;
      }
      const data = await generateResume({
        contentFiles: contentFiles.map((file) => ({
          name: file.name,
          text: file.content,
        })),
        jobPosting: postingText,
      });

      const saved = await addResume({
        title: resumeName.trim() || jobTitleFromPosting(postingText),
        jobPosting: postingText,
        hardKeywords: data.hardKeywords,
        softKeywords: data.softKeywords,
        jobSummary: data.jobSummary,
        tailoringNotes: data.tailoringNotes,
        previewText: data.previewText,
        docxBase64: data.docxBase64,
      });
      if (saved) {
        navigate(`/resumes/${saved.id}`);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading("");
    }
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-8">
      <div className="flex flex-col gap-3">
        <p className="label-mono">New resume</p>
        <h1 className="text-2xl font-semibold tracking-tight">
          Tailor a resume to a posting
        </h1>
        <p className="text-sm leading-6 text-neutral-600">
          Drawn from {contentFiles.length} content file
          {contentFiles.length === 1 ? "" : "s"}. Manage your pool in{" "}
          <Link className="underline underline-offset-4" to="/settings">
            Settings
          </Link>
          .
        </p>
      </div>

      {error ? (
        <p className="border border-red-300 px-3 py-2 text-sm text-red-600">{error}</p>
      ) : null}
      {loading ? <p className="label-mono text-neutral-500">{loading}</p> : null}
      {atResumeLimit ? (
        <p className="border border-neutral-300 px-3 py-2 text-sm text-neutral-700">
          You have {jobs.length}/{MAX_RESUMES} saved resumes. Delete one from{" "}
          <Link className="underline underline-offset-4" to="/resumes">
            Resumes
          </Link>{" "}
          to create more.
        </p>
      ) : null}

      <div className="flex gap-6">
        {MODES.map(([value, label]) => (
          <button
            className={
              jobMode === value
                ? "label-mono text-[var(--accent)] underline underline-offset-4"
                : "label-mono text-neutral-500 hover:text-black"
            }
            key={value}
            type="button"
            onClick={() => setJobMode(value)}
          >
            {label}
          </button>
        ))}
      </div>

      <form className="flex flex-col gap-5" onSubmit={handleGenerate}>
        <label className="flex flex-col gap-2">
          <span className="label-mono">Resume name (optional)</span>
          <input
            className="field"
            placeholder="e.g. Acme Frontend Engineer"
            type="text"
            value={resumeName}
            onChange={(event) => setResumeName(event.target.value)}
          />
        </label>

        {jobMode === "url" ? (
          <label className="flex flex-col gap-2">
            <span className="label-mono">Posting URL</span>
            <input
              className="field"
              placeholder="https://company.com/jobs/role"
              type="url"
              value={jobUrl}
              onChange={(event) => setJobUrl(event.target.value)}
            />
          </label>
        ) : null}

        {jobMode === "file" ? (
          <div className="flex flex-col gap-2">
            <label className="cursor-pointer border border-neutral-300 px-4 py-3 text-sm transition-colors hover:border-black">
              <span className="font-medium">Upload job posting</span>
              <input
                className="sr-only"
                type="file"
                accept={ACCEPTED_FILE_TYPES}
                onChange={handleJobFileUpload}
              />
            </label>
            {jobFileName ? (
              <p className="label-mono">Loaded: {jobFileName}</p>
            ) : null}
          </div>
        ) : null}

        {jobMode !== "url" ? (
          <label className="flex flex-col gap-2">
            <span className="label-mono">Job posting</span>
            <textarea
              className="field min-h-56"
              placeholder="Paste the job description here..."
              value={jobText}
              onChange={(event) => setJobText(event.target.value)}
            />
          </label>
        ) : null}

        <button
          className="btn-primary self-start"
          type="submit"
          disabled={Boolean(loading) || atResumeLimit}
        >
          Generate tailored resume
        </button>
      </form>
    </div>
  );
}

export default CreatePage;
