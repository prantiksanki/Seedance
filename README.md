# BhaktiMotion AI

AI devotional animation studio. It plans a story into short scenes, generates each clip with **Seedance via OpenRouter**, narrates with **Sarvam AI**, and assembles the final MP4 (subtitles, audio mixing, real aspect-ratio encoding) with **FFmpeg**. Rename or rebrand in [lib/brand.ts](lib/brand.ts) and the tokens in [app/globals.css](app/globals.css).

Stack: Next.js 16 (App Router) · TypeScript strict · Tailwind 4 · Prisma 7 + PostgreSQL · Redis + BullMQ worker · S3-compatible or local storage · FFmpeg.

## Quick start (local)

```bash
cp .env.example .env            # fill URL_SIGNING_SECRET; add provider keys when you have them
docker compose up -d            # PostgreSQL (host port 55432) + Redis
npm install
npx prisma migrate deploy
npm run dev                     # web  -> http://localhost:3000
npm run worker                  # in a second terminal: runs generation + render jobs
```

Open `/setup` for live diagnostics. Without provider keys the app runs in **setup mode**: you can create projects, write scripts, plan and edit scenes, but generation is disabled with an explanatory message. Nothing is mocked as a real generation, and no placeholder videos exist.

Optional demo data: `SEED_DEMO_PASSWORD=... npm run db:seed` creates `[DEMO]` projects (scripts and scene plans only).

## Environment variables

See [.env.example](.env.example). Secrets are read only on the server and are never returned by any API, logged, or placed in `NEXT_PUBLIC_*`.

| Variable | Purpose |
|---|---|
| `DATABASE_URL`, `REDIS_URL` | Postgres and Redis |
| `OPENROUTER_API_KEY` | Video generation. Default model `DEFAULT_VIDEO_MODEL=bytedance/seedance-2.5` (used only if the provider currently lists it; durations, resolutions and aspect ratios are always read live from `GET /videos/models`) |
| `SARVAM_API_KEY`, `SARVAM_MODEL` | Narration (default `bulbul:v3`) |
| `TEXT_MODEL` | Optional OpenRouter chat model for AI story planning; empty means manual stories |
| `STORAGE_DRIVER` + `STORAGE_*` | `local` (dev) or `s3` |
| `URL_SIGNING_SECRET` | Signs short-lived local file URLs |
| `SCENE_CONCURRENCY` | Parallel clip generations per job (default 2) |
| `MAX_PROJECT_DURATION_SEC`, `MAX_SCENES_PER_PROJECT`, `MAX_CONCURRENT_JOBS_PER_USER`, `MAX_UPLOAD_MB`, `MAX_CLIP_STRETCH` | Quotas and cost controls |
| `VIDEO_POLL_MS` | Provider polling interval (backs off to 30s) |
| `FFMPEG_PATH`, `FFPROBE_PATH` | Binary locations if not on PATH |

## How a video is made

1. **Plan**: the target duration is split into clips using only durations the selected model supports (`lib/planning/duration-planner.ts`). If the exact target is impossible, the plan says so and requires approval; clips are never stretched past `MAX_CLIP_STRETCH` (the last frame is held instead).
2. **Review**: edit narration, prompts, durations, transitions, characters; approve the plan.
3. **Confirm**: an estimate is shown (video cost only when the provider returns usable per-second pricing, otherwise "unknown") and must be confirmed.
4. **Generate** (worker): narration per scene (Sarvam, text chunked under API limits and concatenated in order), then clips. The provider job id is saved the moment it is issued; restarts and retries **resume polling and never resubmit**, so no duplicate charges. Completed scenes are skipped on resume; a single scene can be regenerated alone.
5. **Render** (worker): normalize each clip to the requested aspect/resolution/fps, cross-fade, place narration at scene starts, duck music/ambient audio under speech, loudness-normalize, burn subtitles generated from the approved script, encode H.264/AAC MP4, extract a thumbnail, write an SRT.

Audio policy: with Sarvam or uploaded narration, Seedance audio is not requested unless "keep ambient" is enabled, and then it is mixed at low volume. No claim is made that model audio syncs with narration.

Job states: `draft → queued → generating_audio → generating_scenes → completed | failed | cancelled` and `queued → rendering → completed | failed`. Progress shown is finished clips ÷ total clips only. OpenRouter documents no cancel endpoint, so cancelling stops local work; already-submitted clips may still be billed.

## Deployment

Run the **web** and **worker** as separate services from the same image ([Dockerfile](Dockerfile)): web `npm start` (after `prisma migrate deploy`), worker `npm run worker`. The worker needs FFmpeg and long-lived execution, so do not host it on a serverless platform. Both services need the same `DATABASE_URL`, `REDIS_URL` and storage config; with `STORAGE_DRIVER=local` they must share a volume, so use `s3` in production. Health: `GET /api/health` (503 if DB or Redis is down). Logs are structured JSON (pino) with secret redaction. Full local stack in containers: `docker compose --profile app up --build`.

## Tests and checks

```bash
npm run lint && npm run typecheck && npm test && npm run build
```

Tests mock OpenRouter and Sarvam (no paid calls) but use the real database and real FFmpeg (including a 9:16 render check). The DB tests need the compose Postgres running.

### Manual real-API integration check (needs your keys)

1. Set `OPENROUTER_API_KEY`, `SARVAM_API_KEY`; open `/setup` and confirm both are green (OpenRouter lists models).
2. Studio → pick a template, choose **480p**, **15 seconds**, Sarvam narration → "Preview voice" must play audio.
3. Build plan → approve → confirm the cost prompt → watch one short job complete; open the clip; render; download MP4/SRT.
4. Kill the worker mid-generation and restart it: the job must resume without a second charge on the OpenRouter dashboard.

## Provider notes (verified against current docs when written)

- OpenRouter video: `POST /videos` (async, returns id), `GET /videos/{id}`, `GET /videos/{id}/content`, models/capabilities at `GET /videos/models`.
- Sarvam TTS: `POST https://api.sarvam.ai/text-to-speech`, header `api-subscription-key`, 2,500 chars max for v3, speaker must match model; Sarvam documents no voices-list endpoint, so voices are a server-maintained list.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Studio says model not listed | Your account/provider does not currently expose that slug; pick one from the dropdown or change `DEFAULT_VIDEO_MODEL` |
| Jobs stay "queued" | Worker is not running or cannot reach Redis (`npm run worker`) |
| Port 5432/5433 in use | The compose file maps Postgres to 55432 |
| Subtitles show boxes for Devanagari | Install a font with Devanagari glyphs (Noto Sans Devanagari) on the worker host |
| `spawn ffmpeg ENOENT` | Set `FFMPEG_PATH` / `FFPROBE_PATH` |
| 402 from OpenRouter | Top up credits |

## Limitations

- Character consistency is best-effort; generative video can drift between scenes.
- Sarvam voice list and the cost estimators are conservative; unknown prices are shown as unknown.
- Auth is email + password with server-side sessions; there are no payments, plans or credits yet (the schema keeps `UsageRecord` for that).
- Rate limiting is in-process; use a shared store if you run several web instances.
- Real OpenRouter and Sarvam calls have **not** been exercised by the automated build (they require your keys); see the manual check above.

## Content and rights

Preset character descriptions are editable artistic starting points, not canonical claims. Review all scripts; invented dialogue should not be presented as scripture. Upload only references you have permission to use. Do not clone a real person's voice without authorization. AI output may not qualify for monetization on every platform.
