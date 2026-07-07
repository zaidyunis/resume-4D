import { Link, useNavigate, useParams } from "react-router-dom";

import { useData } from "../data/DataContext.jsx";
import { downloadBase64Docx } from "../lib/api.js";

function KeywordRow({ label, keywords }) {
  const list = Array.isArray(keywords) ? keywords : [];
  return (
    <div className="flex flex-col gap-2">
      <span className="label-mono">{label}</span>
      {list.length ? (
        <div className="flex flex-wrap gap-2">
          {list.map((keyword) => (
            <span
              className="border border-neutral-300 px-2 py-0.5 font-mono text-xs text-neutral-700"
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

function ResumeDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { jobs, removeResume } = useData();

  const job = jobs.find((item) => item.id === id);

  if (!job) {
    return (
      <div className="mx-auto flex max-w-2xl flex-col gap-4">
        <p className="text-sm text-neutral-600">Resume not found.</p>
        <Link className="text-sm underline underline-offset-4" to="/resumes">
          Back to resumes
        </Link>
      </div>
    );
  }

  const filename = `${job.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.docx`;
  const tailoringNotes = Array.isArray(job.tailoring_notes) ? job.tailoring_notes : [];

  async function handleDelete() {
    await removeResume(job.id);
    navigate("/resumes", { replace: true });
  }

  function handleDownload() {
    downloadBase64Docx(job.docx_base64, filename);
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-8">
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-3">
          <Link className="label-mono hover:text-black" to="/resumes">
            &larr; Resumes
          </Link>
          <h1 className="truncate text-2xl font-semibold tracking-tight">
            {job.title}
          </h1>
          <p className="label-mono">
            {new Date(job.created_at).toLocaleString()}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-3">
          {job.docx_base64 ? (
            <button className="btn-primary" type="button" onClick={handleDownload}>
              Download DOCX
            </button>
          ) : null}
          <button
            className="label-mono text-neutral-500 underline underline-offset-4 hover:text-red-600"
            type="button"
            onClick={handleDelete}
          >
            Delete
          </button>
        </div>
      </div>

      {job.job_summary ? (
        <div className="flex flex-col gap-2">
          <span className="label-mono">Job summary</span>
          <p className="text-sm leading-6 text-neutral-700">{job.job_summary}</p>
        </div>
      ) : null}

      {tailoringNotes.length ? (
        <div className="flex flex-col gap-2">
          <span className="label-mono">Tailored to this job</span>
          <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm leading-6 text-neutral-700">
            {tailoringNotes.map((note, index) => (
              <li key={index}>{note}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="flex flex-col gap-4">
        <KeywordRow label="Hard keywords" keywords={job.hard_keywords} />
        <KeywordRow label="Soft keywords" keywords={job.soft_keywords} />
      </div>

      <div className="border border-neutral-200 p-4">
        <p className="label-mono mb-3">
          Preview — text only; the DOCX uses the standard format
        </p>
        <pre className="whitespace-pre-wrap font-sans text-sm leading-6 text-black">
          {job.preview_text}
        </pre>
      </div>

      {job.docx_base64 ? (
        <button className="btn-outline self-start" type="button" onClick={handleDownload}>
          Download DOCX
        </button>
      ) : null}
    </div>
  );
}

export default ResumeDetailPage;
