# Resume 4D

Resume 4D is a full-stack app for creating targeted resume DOCX files from a saved personal content pool and a job posting. It uses Claude to tailor source-backed content into a one-page resume styled from the house template.

## Features

- Email/password accounts via Supabase auth, with a forgot/reset password flow.
- First-run onboarding to build a personal content pool; manage it later in Settings.
- Dedicated pages for the workflow: Create (new resume), Resumes (archive), and Settings.
- Add a job posting by paste, URL, or file upload.
- Claude extracts hard and soft keywords and tailors content into a one-page DOCX.
- House style (fonts, margins, sizes) is extracted at runtime from [`assets/Resume Templatev1.docx`](assets/Resume%20Templatev1.docx).
- Per-user history: revisit past results and re-download the stored DOCX without re-calling Claude.
- Production guards: authenticated API, rate limiting, SSRF protection, and file/resume limits.

## Stack

- Client: React, Vite, TailwindCSS v4, React Router.
- Server: Node, Express (helmet, express-rate-limit).
- Auth + database: Supabase (Postgres with Row Level Security + per-user row caps).
- File extraction: `pdf-parse`, `mammoth`. AI: `@anthropic-ai/sdk`. DOCX output: `docx`, `jszip` (template style extraction).

## Pages / routes

| Route | Description |
| --- | --- |
| `/login`, `/signup` | Authentication |
| `/forgot-password`, `/reset-password` | Password recovery |
| `/onboarding` | First-run content upload (shown only when no content exists) |
| `/create` | Generate a tailored resume (default landing page) |
| `/resumes`, `/resumes/:id` | Past resumes and detail/download |
| `/settings` | Manage content pool and change password |

## Limits

- 8 MB per uploaded file.
- 10 content files per user (enforced in DB trigger + server + client).
- 50 saved resumes per user (enforced in DB trigger + server + client).
- ~1 MB of job posting text per generation.

## Setup

```bash
npm install
cp .env.example .env
cp client/.env.example client/.env
```

Add your Claude API key and server Supabase values to the root `.env`:

```bash
ANTHROPIC_API_KEY=your_api_key_here
PORT=3001
# Used to verify the access token sent by the client on every API call:
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=your_supabase_anon_key
# Comma-separated list of allowed browser origins (CORS). Set in production:
CLIENT_ORIGIN=http://localhost:5173
```

### Supabase

1. Create a Supabase project and enable Email auth (Authentication -> Providers -> Email). For instant dev logins, turn off "Confirm email"; otherwise the signup screen shows a "check your email" state.
2. In the SQL editor, run [`supabase/schema.sql`](supabase/schema.sql) to create the `content_files` and `jobs` tables, their RLS policies, and the per-user row-cap triggers.
3. Copy the project URL and anon key (Project Settings -> API) into `client/.env`:

```bash
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
```

The anon key is public by design; access is restricted by RLS so users only read and write their own rows. The server uses the same URL/anon key to validate each request's access token.

4. Add the password reset redirect URL to Supabase (Authentication -> URL Configuration -> Redirect URLs):

```
http://localhost:5173/reset-password
https://your-production-domain/reset-password
```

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

Set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `CLIENT_ORIGIN` in the server environment, and serve the built client (`client/dist`) from your host/CDN with `VITE_API_BASE_URL` pointing at the API origin if it differs.

## Notes

- Raw files are not stored; only extracted text is persisted.
- `docx_base64` is stored per job for instant re-download.
- DOCX output uses styles extracted from `assets/Resume Templatev1.docx` (fonts, margins, sizes). Claude chooses which sections to include and may consolidate for a one-page fit.
- `/api/fetch-url` blocks private/loopback hosts and does not follow redirects, to prevent SSRF.
