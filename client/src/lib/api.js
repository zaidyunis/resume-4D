import { supabase } from "./supabase.js";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "";

async function authHeaders(extra = {}) {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const token = session?.access_token;
  if (!token) {
    throw new Error("You are not signed in. Sign in and try again.");
  }
  return {
    ...extra,
    Authorization: `Bearer ${token}`,
  };
}

async function parseJsonResponse(response) {
  let data = null;
  try {
    data = await response.json();
  } catch {
    if (!response.ok) {
      throw new Error(
        response.status >= 502
          ? "Could not reach the API server. Make sure it is running, then try again."
          : `Request failed (${response.status}). Please try again.`,
      );
    }
    throw new Error("Unexpected empty response from the server.");
  }

  if (!response.ok) {
    throw new Error(data?.error || "Request failed. Please try again.");
  }
  return data;
}

async function apiFetch(path, init) {
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, init);
  } catch {
    throw new Error(
      "Could not reach the API server. Run npm run dev and wait for both the client and server to finish starting, then try again.",
    );
  }
  return parseJsonResponse(response);
}

export async function extractFiles(files) {
  const formData = new FormData();
  Array.from(files).forEach((file) => formData.append("files", file));
  return apiFetch("/api/extract", {
    method: "POST",
    headers: await authHeaders(),
    body: formData,
  });
}

export async function fetchUrlText(url) {
  const data = await apiFetch("/api/fetch-url", {
    method: "POST",
    headers: await authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ url }),
  });
  return data.text;
}

export async function generateResume({ contentFiles, jobPosting }) {
  return apiFetch("/api/generate", {
    method: "POST",
    headers: await authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ contentFiles, jobPosting }),
  });
}

export function downloadBase64Docx(base64, filename) {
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
