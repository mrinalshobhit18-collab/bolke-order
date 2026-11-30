# Bolke Order

A voice-first order notebook for kirana shop counters. The idea is in
[docs/IDEA.md](docs/IDEA.md) and the full specification in [SPEC.md](SPEC.md).

> **Current state:** the Counter List screen works with spoken or typed orders:
> cards, owner confirmation, a running total, up to four parchis, WhatsApp, print,
> saved customers and 11 screen languages. Spoken edits and replies are not built,
> and open parchis are lost on reload.

## For evaluators: run with Docker

You need Git and Docker with Compose (Docker Desktop includes both parts of
Docker), with Docker running. Node is not needed.

**1. Get the code**

```sh
git clone https://github.com/mrinalshobhit18-collab/bolke-order.git
cd bolke-order
```

**2. Create the key file.** Compose needs `.env` to exist, even with no keys.

```sh
cp .env.example .env            # macOS, Linux, Git Bash
Copy-Item .env.example .env     # Windows PowerShell
```

Then fill in your own keys in `.env`. No keys are included in this repository or
in the image.

| To try | Keys needed |
|---|---|
| Landing page, app screen, language pickers, parchi tabs | None |
| Typed orders | `GROQ_API_KEY` |
| Spoken orders | `GROQ_API_KEY` and `SARVAM_API_KEY` |

**3. Build and start**

```sh
docker compose up --build
```

The first build downloads Node and the packages, so it needs the internet. When
the log shows `Listening on`, open:

| Address | What it is |
|---|---|
| <http://localhost:8080> | Landing page |
| <http://localhost:8080/app> | The ordering app |
| <http://localhost:8080/api/health> | Server check: `{"status":"ok"}` |

**4. Try an order** (needs the Groq key). In the app, type this and press
**Add items**:

> Ek kilo cheeni, do packet Maggi aur do litre Saffola.

Sugar and Maggi should be added, and Saffola should wait with a question,
because two Saffola oils match. Choose one, and answer any quantity question. Then
press **Send parchi** to see the WhatsApp and print options. The model's reading
can vary, and the prices are samples. Say "Saffola", not "Saffola oil":
with "oil", the line can come back as not in the list.

For the mic, use `localhost` (browsers block the mic on plain `http://` network
addresses). Tap it, speak, and tap again.

**5. Stop:** press Ctrl+C, then run `docker compose down`.

| If you see | Cause |
|---|---|
| `.env` not found | Step 2 was skipped |
| "The server is not set up yet." | `GROQ_API_KEY` is empty |
| "Speech is not set up on the server." | `SARVAM_API_KEY` is empty |
| "Too many requests. Wait ... seconds." | The provider's rate limit. Wait, then press **Retry** |
| "...not set up correctly..." | The provider rejected the key or the model setting |
| Port 8080 is already in use | In `docker-compose.yml`, change `127.0.0.1:8080:8080` to `127.0.0.1:8081:8080`, and open port 8081 |

After changing `.env`, run `docker compose up` again.

## Pages

| Path | What it is |
|---|---|
| `/` | The landing page, in English. Its text is in `src/i18n/landing/en.json` |
| `/app` | The ordering app |

Each page is a separate chunk, and moving between them is a full page load, so
the styles of one never reach the other. A static host must serve `index.html`
for `/app`: [vercel.json](vercel.json) does this on Vercel, and the Hono server
and Vite already do.

The images in `public/landing/` are captures of the real app with a sample
order. The model's reply was scripted. Capture them again after a visible change
to the app. The product section of the landing page also runs `/app` in a frame,
which shares its browser storage.

## Languages

There are two separate settings, each with its own picker at the top of the
screen. Both are kept on the device.

| Setting | Default | What it changes |
|---|---|---|
| Screen language | English | Screen text, product names, dates and the parchi. Display only |
| Speech language | Hindi | The language sent to speech-to-text and the parser, and the language learned aliases are saved under |

An owner can therefore read English while speaking Hindi. This differs on purpose
from [SPEC.md](SPEC.md), where screen text follows the shop language. The screen
language never reaches speech or parsing, and a test enforces this
(`tests/settings/guard.test.ts`). The speech picker is locked while the mic is in
use or an order is being read.

**The translations have not been reviewed by native speakers.** This is future
work: see [docs/TRANSLATIONS.md](docs/TRANSLATIONS.md). Speech and parsing
accuracy have not been measured language by language.

## Set up the key file

There is **one key file: `.env`** in the project root. Local development, Docker
and the live eval all read it. `.env.local` is not read by any of them.

Copy the template, then fill in `.env`:

```sh
cp .env.example .env            # macOS, Linux, Git Bash
Copy-Item .env.example .env     # Windows PowerShell
```

| Variable | Required? | Meaning |
|---|---|---|
| `GROQ_API_KEY` | Yes, with the default provider | Key for Groq |
| `GEMINI_API_KEY` | Only if `LLM_PROVIDER=gemini` | Key for Gemini |
| `SARVAM_API_KEY` | For the mic | Key for Sarvam speech-to-text. Typed orders work without it |
| `LLM_PROVIDER` | No | `groq` (default) or `gemini` |
| `LLM_MODEL` | Only for Gemini | Overrides the provider's default model |

The Gemini option has not been tried against the live service.

Git ignores `.env`, and it is left out of the Docker image. Never put a key in
`.env.example`, in `src/`, or in a variable starting with `VITE_`. A variable
already set in your shell takes priority over `.env` in development and in the
eval.

## Run with Docker

You need Docker with Compose, and a `.env` file. Compose stops with an error if
the file is missing.

```sh
docker compose up
```

Open <http://localhost:8080/app> (the landing page is at `/`). The first run builds the image.

| Task | Command |
|---|---|
| Rebuild after changing code | `docker compose up --build` |
| Apply changes to `.env` | `docker compose up` (`docker compose restart` does not reload it) |
| Stop and remove the container | `docker compose down` |
| Check that the server is up | open <http://localhost:8080/api/health> |

The health check does not test your key. This request does, and uses a little of
your model quota (in PowerShell, type `curl.exe` and run it from Git Bash if the
quotes cause trouble):

```sh
curl -s http://localhost:8080/api/parse \
  -H 'content-type: application/json' \
  -d '{"text":"do Parle-G","lang":"hi"}'
```

A reply with `"code":"missing_key"` means that the key for the selected provider
is empty.

**Port 8080 is busy:** in `docker-compose.yml`, change the middle number only,
for example `127.0.0.1:8081:8080`, then open <http://localhost:8081>.

**Access from other devices:** the port is published to this computer only,
because `/api/parse` and `/api/transcribe` have no login or rate limit and spend
your model quota and speech credit. The microphone also needs `localhost` or
HTTPS: browsers block it on plain `http://` network addresses. To test on an
Android phone, use Chrome's USB port forwarding and open `localhost` on the
phone.

## Voice input

Tap the mic, speak, then tap again. Recording stops by itself after 28 seconds,
because one speech request is limited to 30. The recording goes to
`/api/transcribe`, which sends it to Sarvam (model and mode are set in
`api/_stt.ts`). The transcript then takes the same path as typed text. The app and
server do not store or log audio or transcripts.

The browser console logs the mic start, speech-to-text, parse and total times.
Speech is not streamed yet, so no words appear while you are speaking.

`docker compose config` and `docker inspect` print your keys. Do not share their
output.

## Local development

Needs Node 22.12 or newer.

```sh
npm ci
npm run dev
```

Open <http://localhost:5173/app>. This starts two processes:

- Vite on port 5173, with hot module replacement.
- The Hono API on `127.0.0.1:8787`, restarted when server code changes. Vite
  proxies `/api` to it. `HOST` and `PORT` in `.env` do not change this address.

`npm run dev:web` and `npm run dev:api` run them separately. Stop and start the
command again after editing `.env`. Without a `.env` file the servers still
start, and parsing returns `missing_key` unless a key is set in your shell.

## Other commands

| Command | What it does |
|---|---|
| `npm test` | Unit tests. They do not read `.env` or call a model |
| `npm run build` | Type-checks, then builds `dist/` and `dist-server/` |
| `npm start` | Serves a finished build on port 8080 (`HOST` and `PORT` change it). It does not read `.env` and, unlike Compose, listens on all network interfaces unless `HOST` is set |
| `npm run lint` | Lint |
| `npm run eval:parser` | Live check against the real model. Reads `.env` and uses your quota |

## Layout

| Path | Contents |
|---|---|
| `src/` | Web app, parser and catalogue. The landing page is in `src/landing/` |
| `api/` | Web-standard server handlers. The only code that reads keys |
| `server/` | Hono server that mounts `api/` and serves the built app |
