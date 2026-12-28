# SyncDrop

A temporary, link-based workspace for sharing text, source code, screenshots and PDFs. Built with Next.js App Router, React, TypeScript, Tailwind CSS, Lucide, Monaco Editor and optional Supabase PostgreSQL/Realtime/Storage.

## Start here (Windows PowerShell)

1. Extract this ZIP and open the **syncdrop** folder in VS Code.
2. Install Node.js 22.18+ (Node 24 LTS recommended).
3. Open the VS Code terminal:

```powershell
npm ci
npm run dev
```

4. Open http://localhost:3000. Generate a random room or type a name such as `study-group`.
5. Open the same URL in another browser or Incognito window. Type text in one room, use **Win + Shift + S** to capture a screenshot, then press **Ctrl + V** in the workspace. Upload a PDF using Browse files or drag-and-drop.

**No Supabase account is required for local development.** Local mode uses a single server's filesystem in `.syncdrop/` and polls once per second. It is not designed for public hosting, multiple server processes or private data. Local user IDs are random browser IDs, not signed credentials. The editor has a plain-text fallback in case the Monaco CDN cannot load.

## Features

- URL-based rooms, random UUID room links and anonymous access
- Shared text and syntax-highlighted editor (Monaco), copy and share links
- Debounced updates, persistent content and revision conflict alerts
- PNG, JPEG, WebP and PDF uploads (maximum **5 MiB**, i.e. 5,242,880 bytes)
- Paste screenshots, drag/drop or browse files; PDF clipboard support depends on the browser
- Image/PDF preview, downloads, uploader-only deletion
- 10 files / 25 MiB per room, 100,000 editor characters
- Online user count using session heartbeats; 24-hour inactivity expiry
- Responsive workspace and light/dark toggle

## Enable cloud mode (Supabase)

Cloud mode replaces the local filesystem with Supabase PostgreSQL and a private Storage bucket. It uses anonymous Auth sessions, member-based row-level security and authenticated server routes. Database change subscriptions trigger refreshes; polling also handles reconnects and presence.

1. Create a **new** Supabase project at https://supabase.com.
2. In Authentication, enable anonymous sign-ins.
3. In SQL Editor, run the entire `supabase/schema.sql` **once**. It creates the tables, row-level policies, server RPCs, realtime publication entries and private `room-files` bucket. If using an existing project, inspect conflicting table/policy names first.
4. Copy `.env.example` to `.env.local`:

```powershell
Copy-Item .env.example .env.local
```

5. Fill these values from your project settings:

```env
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
SUPABASE_SERVICE_ROLE_KEY=YOUR_SERVER_ONLY_SERVICE_ROLE_KEY
CRON_SECRET=YOUR_LONG_RANDOM_SECRET
```

Never put the service-role key in a NEXT_PUBLIC variable, screenshot, source code or Git commit. Restart the dev server after editing environment variables.

6. Before public deployment, configure CAPTCHA for anonymous sign-in. Configure Cloudflare Turnstile in Supabase Authentication's CAPTCHA protection using your secret, then set `NEXT_PUBLIC_TURNSTILE_SITE_KEY` to the corresponding public site key. Configure allowed domains. The included client renders Turnstile when the site key is set.
7. Repeat the two-browser test. Inspect the Supabase tables and private bucket. Test isolation, uploads, deletions, Realtime, expiry and RLS with separate users before deploying.

## Deploy with Vercel

1. Create a Git repository and push this folder to GitHub (excluding `.env.local`, `node_modules`, `.next`, and local data; the included .gitignore handles these).
2. Import the repository in Vercel and add the same environment variables.
3. Deploy using the detected Next.js framework. Do not deploy the local filesystem mode to Vercel.
4. The included `vercel.json` schedules the authorized cleanup route daily. Confirm that scheduled jobs are available on your chosen plan and that the job sends `Authorization: Bearer <CRON_SECRET>`. You can also schedule the endpoint with another trusted cron service. Do not expose this secret.
5. Smoke-test on the deployed HTTPS URL with two separate browser sessions.

Expiry is enforced when reading/writing rooms; physical cloud-object cleanup occurs when the scheduled job runs. Stale incomplete uploads are cleaned after the signed upload token's validity window. Local files are purged on the next request after expiry. Daily cleanup is not instantaneous. Monitor storage, database, realtime, bandwidth and authentication usage; free tiers are subject to providers' quotas and terms.

## Project structure

```text
src/
  app/
    page.tsx                    Landing page
    [room]/page.tsx             Dynamic room route
    api/rooms/[room]/route.ts    Join, read, save and attachment actions
    api/rooms/[room]/files/[id]/route.ts  File access / local upload
    api/cleanup/route.ts         Authorized expiration maintenance
    globals.css                 Responsive visual design
  components/Workspace.tsx      Editor, realtime, uploads, previews
  components/Brand.tsx          Brand navigation
  lib/shared.ts                 Types, limits, signature validation
  lib/browser.ts                Auth and client requests
  lib/server.ts                 Local and cloud backend operations
supabase/schema.sql              Cloud schema, policies and RPCs
tests/                           Unit and local HTTP integration tests
```

## Tests

```powershell
npm run test
npm run lint
npm run typecheck
npm run build
# Stop your dev server before this command:
npm run test:integration
```

The integration runner creates disposable local data, starts Next.js, and tests two independent users, conflict detection, file limits, file download bytes, unauthorized access and deletion. Unit tests cover slug and file validation. Cloud execution requires your Supabase credentials and is not covered by local automated tests.

## API

All room routes take an Authorization Bearer token (anonymous Supabase JWT in cloud mode). The local development mode uses a random per-browser ID.

| Route | Method | Body / purpose |
| --- | --- | --- |
| /api/rooms/:room | POST | action=join |
| /api/rooms/:room | GET | Snapshot + heartbeat |
| /api/rooms/:room | POST | action=save, content, language, revision |
| /api/rooms/:room | POST | action=reserve, name, type, size |
| /api/rooms/:room | POST | action=complete, id |
| /api/rooms/:room | POST | action=delete, id |
| /api/rooms/:room/files/:id | GET | Signed URL or local bytes; ?download=1 |
| /api/rooms/:room/files/:id | PUT | Local multipart file upload |
| /api/cleanup | GET/POST | Scheduled cleanup using CRON_SECRET |

## Security / limitations

- A room link is a shared capability; anyone who guesses or receives its slug can join. Random UUID links reduce guessability but are not password protection or end-to-end encryption. Never use this MVP for secrets or sensitive personal data.
- File size, MIME allowlist and basic file signatures are verified; this is **not** antivirus scanning or full PDF/image parsing. Use moderation, malware scanning, origin/IP-level throttling and stronger abuse controls before a broad public rollout.
- Authenticated per-user rate limits and room quotas are included. Anonymous sessions can be recreated, so deployment-level protections and CAPTCHA matter.
- The editor uses optimistic revision checking rather than CRDT/OT. If two users edit at once, the UI preserves the conflicting local draft and offers a choice; it does not automatically merge simultaneous keystrokes.
- Signed URLs are short-lived bearer links. Already issued URLs can remain usable until expiry; deleting a file cannot revoke copies downloaded by other users.
- Presence counts distinct identities active in the past 60 seconds, not exact websocket connections.
- The project is a standalone codebase with custom Tailwind/CSS components; it does not require running shadcn init or copying files into an existing shadcn project.
- This is an MVP, not a security-audited production system. No cloud account or deployment is bundled.

## Resume bullet (after testing your deployed version)

Built a link-based real-time multimedia sharing workspace using Next.js, TypeScript and Supabase; implemented anonymous sessions, WebSocket-backed database change notifications, revision-aware editing and private object-storage uploads with signed URLs, file validation and temporary room cleanup.
