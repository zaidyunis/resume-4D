import { Link, useNavigate } from "react-router-dom";

import { useData } from "../data/DataContext.jsx";
import { MAX_RESUMES } from "../lib/limits.js";

function ResumesPage() {
  const navigate = useNavigate();
  const { jobs, removeResume } = useData();

  async function handleDelete(event, id) {
    event.stopPropagation();
    await removeResume(id);
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-8">
      <div className="flex items-baseline justify-between">
        <div className="flex flex-col gap-3">
          <p className="label-mono">Archive</p>
          <h1 className="text-2xl font-semibold tracking-tight">Past resumes</h1>
        </div>
        <Link className="btn-outline" to="/create">
          New resume
        </Link>
      </div>

      <p className="label-mono">
        {jobs.length}/{MAX_RESUMES} saved
      </p>

      {jobs.length ? (
        <ul className="flex flex-col divide-y divide-neutral-200 border border-neutral-200">
          {jobs.map((job) => (
            <li
              className="flex cursor-pointer items-center justify-between gap-4 px-4 py-3 transition-colors hover:bg-neutral-50"
              key={job.id}
              onClick={() => navigate(`/resumes/${job.id}`)}
            >
              <div className="min-w-0">
                <span className="block truncate text-sm font-medium">
                  {job.title}
                </span>
                <span className="label-mono">
                  {new Date(job.created_at).toLocaleString()}
                </span>
              </div>
              <button
                className="label-mono shrink-0 text-neutral-500 underline underline-offset-4 hover:text-red-600"
                type="button"
                onClick={(event) => handleDelete(event, job.id)}
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="border border-neutral-200 px-4 py-10 text-center">
          <p className="text-sm text-neutral-600">No resumes yet.</p>
          <Link
            className="mt-3 inline-block text-sm underline underline-offset-4"
            to="/create"
          >
            Create your first one
          </Link>
        </div>
      )}
    </div>
  );
}

export default ResumesPage;
