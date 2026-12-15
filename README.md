# TripRescue AI

**Live Frontend:** https://trip-rescue-ui.onrender.com/ · **Recovery Desk App:** https://trip-rescue-ui.onrender.com/app · **Live Backend (Graftcode Gateway):** https://trip-rescue-backend.onrender.com (Vision: `/GV`, MCP: `/mcp`, WS: `/ws`)

**Autonomous flight disruption recovery concierge** built with Python 3.13, [Graftcode Gateway](https://github.com/grft-dev/graftcode-gateway), Model Context Protocol (MCP), `@anthropic-ai/sdk` (`claude-opus-5-5`), and a React + TypeScript web interface.

When an Indian domestic flight is delayed or cancelled, a single Hinglish or English prompt checks live disruption status, compares or confirms protected-waiver alternate flights, shifts the linked hotel reservation to late check-in (`+45 min` transfer buffer with fee waiver), and submits a priority DGCA compensation claim — with zero REST controllers or custom API boilerplate.

---

## Architecture & Product Surface

TripRescue AI separates its **public product landing page** from its **dedicated conversational recovery workspace**:

- **Landing Page (`/`)** — Product overview designed for travelers and evaluators:
  - Interactive boarding-pass & flight trajectory preview (`DEL → BLR`, `BOM → GOI`, `HYD → CCU`)
  - Quick-launch prompt bar that routes directly into the Recovery Desk and executes your query
  - Before vs. After manual-recovery comparison table
  - Midnight-navy interactive Scenario Workbench previewing Hinglish prompts, AI replies, and synchronized artifacts
  - Chronological 4-step orchestration breakdown, carrier/DGCA coverage highlights, and FAQ accordion
- **Recovery Desk Chatbot App (`/app`)** — Full-viewport 3-zone agentic workspace:
  - **Dynamic MCP Agent (`Claude Opus 5.5` + Zero-Key Fallback):** Discovers live MCP tool schemas via `tools/list` (`POST http://localhost:80/mcp`). When an Anthropic API key is entered in the top bar (held only in browser `sessionStorage`), **Claude Opus 5.5** (`claude-opus-5-5`) dynamically selects and invokes only the tools needed for each query (`1` tool for status-only checks, `2` tools for option comparison, or all `4` tools for a full rescue). Without an API key, the built-in **Dynamic MCP Planner** handles intent-based tool selection automatically.
  - **Left Sidebar:** Full trip rescues, dynamic tool-selection examples (`Status check only`, `Compare options only`), and `sessionStorage`-persisted rescue history.
  - **Center Chatbot Workspace:** Conversational Hinglish/English assistant, live execution status, structured **Synchronized Trip Recovery Receipt** with one-click copy for PNRs / hotel codes / DGCA claim IDs, summary clipboard export, expandable alternate flight comparison table, and retry/fallback controls.
  - **Right Telemetry Drawer:** Collapsible **Live Method Chain** inspector displaying discovered MCP tools (`tools/list`), per-step latency (`ms`), arguments, summaries, and raw JSON payloads.
- **Dual Transport Switcher:** Toggle live between **Streamable HTTP MCP** (`POST http://localhost:80/mcp`) and **Graftcode WebSocket** (`ws://localhost/ws` via `@graft/pypi-trip-rescue-service`), plus one-click access to **Graftcode Vision** (`http://localhost:80/GV`).

---

## Backend Service Contract (`TripRescueService`)

Defined as a stateless static-method facade in [`trip-rescue-backend/trip_rescue.py`](trip-rescue-backend/trip_rescue.py) and exposed automatically by Graftcode Gateway (`gg`):

| Tool | Method | Purpose |
| :--- | :--- | :--- |
| `01` | `check_flight_status(flight_query)` | Matches Hinglish/English queries, PNRs, or flight codes to live disruption status and linked hotel reservation |
| `02` | `find_alternate_flights(origin_code, destination_code, original_flight, auto_book)` | Evaluates alternate carrier options, prioritizes protected-waiver `INR 0` fare difference seats, and optionally confirms a new PNR |
| `03` | `update_hotel_checkin(hotel_booking_id, new_checkin_time, reason)` | Shifts the hotel check-in window to arrival `+45 min` and issues a late-fee waiver confirmation code (`LCI-*`) |
| `04` | `file_delay_claim(pnr, disrupted_flight, claim_type, reason)` | Files a priority DGCA cancellation (`INR 7,500`) or delay (`INR 4,000`) compensation + meal voucher claim (`CLM-TR-*`) |

---

## Built-In Test Scenarios

Try full-rescue or targeted single/two-tool prompts:

| Corridor | Disrupted Flight | PNR | Status | Auto-Rebooking | Linked Hotel | DGCA Claim |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `DEL → BLR` | Air India `AI-505` | `DEL882` | `CANCELLED` | `AI-807` (`20:45`, `INR 0` diff) | The Chancery Pavilion (`HTL-BLR-4920`) | `INR 7,500` |
| `BOM → GOI` | IndiGo `6E-419` | `BOM314` | `DELAYED 210m` | `AI-663` (`18:10`, `INR 0` diff) | Taj Resort & Convention Centre (`HTL-GOI-7715`) | `INR 4,000` |
| `HYD → CCU` | Air India Express `UK-877` | `HYD501` | `CANCELLED` | `6E-609` (`21:20`, `INR 0` diff) | ITC Royal Bengal (`HTL-CCU-3309`) | `INR 7,500` |

Example prompts:
- **Full rescue (4 tools):** `"Meri Delhi se Bangalore wali flight cancel ho gayi, sab manage kar do"`
- **Status check only (1 tool):** `"Check status of flight AI-505"`
- **Compare options only (2 tools, `auto_book=false`):** `"Compare alternate flight options from DEL to BLR without booking"`
- **Delay rescue (4 tools):** `"Mumbai se Goa wali flight delay ho gayi, hotel aur claim manage karo"`

---

## Repository Structure

```text
.
├── trip-rescue-backend/          # Python 3.13 Graftcode service & Dockerfile
│   ├── trip_rescue.py            # TripRescueService static facade + catalog
│   ├── pyproject.toml
│   └── Dockerfile                # Exposes Graftcode Gateway (WS, MCP, Vision) on :80
├── trip-rescue-ui/               # React 19 + TypeScript + Vite frontend
│   ├── src/
│   │   ├── pages/
│   │   │   ├── LandingPage.tsx   # Public product landing page (/)
│   │   │   └── RecoveryApp.tsx   # Dedicated 3-zone chatbot workspace (/app)
│   │   ├── components/
│   │   │   └── FlightArcVisual.tsx
│   │   ├── data/routes.ts
│   │   ├── graft/
│   │   │   ├── client.ts         # Graft WS + Streamable HTTP MCP client (tools/list + tools/call)
│   │   │   └── agent.ts          # Claude Opus 5.5 MCP loop + zero-key Dynamic MCP Planner fallback
│   │   ├── App.tsx               # Client-side router (/ <-> /app)
│   │   └── index.css
│   ├── scripts/smoke.mjs         # Node smoke script verifying the 4-step Graft WS chain
│   ├── .env.example              # Optional VITE_GRAFT_WS_URL / VITE_GRAFT_MCP_URL overrides
│   ├── package.json
│   └── vite.config.ts
├── .env.example                  # Optional GC_PROJECT_KEY for stable Graftcode GUIDs
├── .cursor/mcp.json              # Cursor MCP server config (http://localhost:80/mcp)
├── claude_desktop_config.json    # Claude Desktop MCP bridge config (mcp-remote)
└── README.md
```

---

## Quick Start

### 1. Optional: Configure `GC_PROJECT_KEY`

To keep stable Graftcode package GUIDs across container restarts, copy the root [`.env.example`](.env.example) to `.env` and paste your key from [portal.graftcode.com](https://portal.graftcode.com):

```env
GC_PROJECT_KEY=your_real_project_key_here
```

*(If `GC_PROJECT_KEY` is omitted or left blank, the container starts cleanly with an ephemeral registry GUID.)*

### 2. Start the Backend Gateway (`:80`)

**Option A — Docker (recommended)**
```bash
cd trip-rescue-backend
docker build -t trip-rescue-backend .

# Without .env (ephemeral GUID)
docker run -d --name trip_rescue_demo -p 80:80 trip-rescue-backend

# Or with root .env containing GC_PROJECT_KEY
docker run -d --name trip_rescue_demo --env-file ../.env -p 80:80 trip-rescue-backend
```

Verify the gateway is ready:
```bash
curl -fsS http://localhost:80/status
```
- **Graftcode Vision UI:** `http://localhost:80/GV`
- **Streamable HTTP MCP:** `http://localhost:80/mcp`
- **WebSocket Graft endpoint:** `ws://localhost/ws`

**Option B — Local `gg` binary (without Docker)**
From `trip-rescue-backend/`, install the local Graftcode Gateway (`iwr grft.dev/get/gg | iex` on Windows PowerShell or `curl -fsSL grft.dev/get/gg | sh` on macOS/Linux) and run:
```bash
gg --modules ./ --corsAllowedOrigins=*
```

> **Note:** If you modify `TripRescueService` method signatures, fetch the updated npm install command from `http://localhost:80/npm` and reinstall `@graft/pypi-trip-rescue-service` inside `trip-rescue-ui/`.

### 3. Start the Frontend (`trip-rescue-ui`)

```bash
cd trip-rescue-ui
npm install
npm run dev
```
*(On Windows, use `npm run dev:clean` if port `5173` is already occupied.)*

Open:
- **Landing Page:** `http://localhost:5173/`
- **Recovery Desk Chatbot App:** `http://localhost:5173/app`

Optional: Click **MCP Planner (Auto)** in the Recovery Desk top bar to paste an Anthropic API key into tab `sessionStorage` and switch to **Claude Opus 5.5** (`claude-opus-5-5`) tool calling, or leave it blank to run the built-in zero-key Dynamic MCP Planner.

### 4. Build & Smoke Check

```bash
# Type-check and build production assets
cd trip-rescue-ui
npm run build

# Optional: verify the 4-method Graft WS chain directly against a running :80 gateway
node scripts/smoke.mjs
```

---

## Using with Cursor or Claude Desktop (MCP)

With the backend gateway running on port `80`:
- **Cursor:** Preconfigured in [`.cursor/mcp.json`](.cursor/mcp.json) pointing directly at `http://localhost:80/mcp`.
- **Claude Desktop:** Preconfigured in [`claude_desktop_config.json`](claude_desktop_config.json) using `npx -y mcp-remote http://localhost:80/mcp`.

---

## Deploying to Render (or Render + Vercel)

### Option 1 — One-Click Render Blueprint (`render.yaml`)
1. Push your fork/repo to GitHub.
2. In the Render dashboard, select **New → Blueprint** and choose this repository ([`render.yaml`](render.yaml)).
3. When prompted for `GC_PROJECT_KEY`, paste your Graftcode project key from `portal.graftcode.com` (or leave blank for an ephemeral key).
4. Render automatically deploys:
   - `trip-rescue-backend` (Docker Web Service listening on Render's `$PORT`, health check `/status`)
   - `trip-rescue-ui` (Static Site with `VITE_GRAFT_HOST` wired automatically to the backend hostname and `/* -> /index.html` rewrite for `/app`)

### Option 2 — Frontend on Vercel + Backend on Render
1. Deploy `trip-rescue-backend` on Render as a Docker Web Service (Root Directory: `trip-rescue-backend`, 1 instance).
2. Import the repository on Vercel (Root Directory: `trip-rescue-ui`, [`vercel.json`](trip-rescue-ui/vercel.json) handles `/app` rewrites) and set:
   ```env
   VITE_GRAFT_HOST=<your-render-service>.onrender.com
   ```

---

## Tech Stack

- **Backend:** Python 3.13, Graftcode Gateway (`gg`), Streamable HTTP MCP, WebSocket RPC
- **AI / Agent Layer:** `@anthropic-ai/sdk` (`claude-opus-5-5` with adaptive thinking & dynamic MCP `tools/list` discovery) + zero-key Dynamic MCP Intent Planner fallback
- **Frontend:** React 19, TypeScript 5.8, Vite 6, Framer Motion, Lucide Icons, `@graft/pypi-trip-rescue-service`
