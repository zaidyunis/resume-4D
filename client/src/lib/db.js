import { supabase } from "./supabase.js";

function unwrap({ data, error }) {
  if (error) throw new Error(error.message);
  return data;
}

function stripNullBytes(value) {
  return typeof value === "string" ? value.replace(/\u0000/g, "") : value;
}

export async function listContentFiles() {
  return unwrap(
    await supabase
      .from("content_files")
      .select("id, name, type, content, created_at")
      .order("created_at", { ascending: true }),
  );
}

export async function addContentFiles(files) {
  const rows = files.map((file) => ({
    name: file.name,
    type: file.type ?? null,
    content: stripNullBytes(file.text ?? ""),
  }));
  return unwrap(
    await supabase
      .from("content_files")
      .insert(rows)
      .select("id, name, type, content, created_at"),
  );
}

export async function deleteContentFile(id) {
  unwrap(await supabase.from("content_files").delete().eq("id", id));
}

export async function clearContentFiles() {
  unwrap(
    await supabase
      .from("content_files")
      .delete()
      .not("id", "is", null),
  );
}

export async function listJobs() {
  return unwrap(
    await supabase
      .from("jobs")
      .select(
        "id, title, job_posting, hard_keywords, soft_keywords, job_summary, tailoring_notes, preview_text, docx_base64, created_at",
      )
      .order("created_at", { ascending: false }),
  );
}

export async function addJob(job) {
  const rows = [
    {
      title: job.title,
      job_posting: job.jobPosting ?? null,
      hard_keywords: job.hardKeywords ?? [],
      soft_keywords: job.softKeywords ?? [],
      job_summary: job.jobSummary ?? null,
      tailoring_notes: job.tailoringNotes ?? [],
      preview_text: job.previewText ?? null,
      docx_base64: job.docxBase64 ?? null,
    },
  ];
  const data = unwrap(
    await supabase
      .from("jobs")
      .insert(rows)
      .select(
        "id, title, job_posting, hard_keywords, soft_keywords, job_summary, tailoring_notes, preview_text, docx_base64, created_at",
      ),
  );
  return data?.[0] ?? null;
}

export async function deleteJob(id) {
  unwrap(await supabase.from("jobs").delete().eq("id", id));
}
