# Resume Tailor

Resume Tailor is a full-stack MVP for creating targeted resume DOCX files from a saved personal content pool and a job posting.

## Features

- Email/password accounts via Supabase auth; all app routes are protected.
- Upload one or more source resume/content files, persisted per user in Supabase.
- Add a job posting by paste, URL, or file upload.
- Use Claude to extract hard and soft keywords and tailor source-backed resume content into a fixed one-page house style.
- Download the generated resume as a DOCX file.
- Job history per user: revisit past results and re-download the stored DOCX without re-calling Claude.

## Stack

- Client: React, Vite, TailwindCSS, React Router.
- Server: Node, Express.
- Auth + database: Supabase (Postgres with Row Level Security).
- File extraction: `pdf-parse`, `mammoth`.
- AI: `@anthropic-ai/sdk`.
- DOCX output: `docx`.

## Setup

```bash
npm install
cp .env.example .env
cp client/.env.example client/.env
```

Add your Claude API key to the root `.env` (used by the server):

```bash
ANTHROPIC_API_KEY=your_api_key_here
```

### Supabase

1. Create a Supabase project and enable Email auth (Authentication -> Providers -> Email). For instant dev logins, turn off "Confirm email"; otherwise the signup screen shows a "check your email" state.
2. In the SQL editor, run [`supabase/schema.sql`](supabase/schema.sql) to create the `content_files` and `jobs` tables and their Row Level Security policies.
3. Copy the project URL and anon key (Project Settings -> API) into `client/.env`:

```bash
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
```

The anon key is public by design; access is restricted by RLS so users only read and write their own rows.

## Development

```bash
npm run dev
```

The client runs on `http://localhost:5173` and proxies API calls to the server on `http://localhost:3001`.

## Production Build

```bash
npm run build
npm start
```

## Manual test path (auth + persistence)

1. Visit `http://localhost:5173/` while logged out; you are redirected to `/login`.
2. Go to `/signup`, create an account, and (if email confirmation is on) confirm via email, then sign in.
3. Upload content files; they appear in the list and are saved to Supabase.
4. Generate a resume from a job posting; it is added to History and shown in Result with a working Download DOCX button.
5. Refresh the page (and re-login if needed): content files and history are restored from Supabase.
6. Open a past job from History and re-download its DOCX without re-calling Claude.
7. Click Sign out; you are returned to `/login`, and visiting `/` again redirects to `/login`.

## MVP Notes

- Raw files are not stored; only extracted text is persisted.
- `docx_base64` is stored per job for instant re-download (heavier rows, acceptable for the MVP).
- Existing browser `localStorage` data from earlier versions is not migrated.
- DOCX output uses a fixed one-page house style; Claude chooses which sections to include based on your content and the posting.
