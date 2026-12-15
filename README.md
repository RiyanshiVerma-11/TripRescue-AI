# TripRescue AI

**Autonomous flight disruption recovery concierge** built with Python 3.13, [Graftcode Gateway](https://github.com/grft-dev/graftcode-gateway), Model Context Protocol (MCP), and a React + TypeScript web interface.

When an Indian domestic flight is delayed or cancelled, a single Hinglish or English prompt checks live disruption status, confirms the earliest protected-waiver alternate flight, updates the linked hotel reservation to late check-in (`+45 min` transfer buffer with fee waiver), and submits a priority DGCA compensation claim — all with zero REST controllers or custom API boilerplate.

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
  - **Left Sidebar:** Quick-launch disrupted trips (`DEL882`, `BOM314`, `HYD501`), `sessionStorage`-persisted rescue history, and query format tips
  - **Center Chatbot Workspace:** Conversational Hinglish/English assistant, real-time step execution indicator, structured **Synchronized Trip Recovery Receipt** with one-click copy for new PNRs / hotel codes / DGCA claim IDs, full itinerary clipboard export, expandable alternate flight options comparison table, and retry/health-check controls
  - **Right Telemetry Drawer:** Collapsible **Live Method Chain** inspector displaying per-step execution status, millisecond latency, argument previews, human-readable summaries, and raw JSON payloads
- **Dual Transport Switcher:** Toggle live between **Graftcode WebSocket** (`ws://localhost/ws` via `@graft/pypi-trip-rescue-service`) and **Streamable HTTP MCP** (`POST http://localhost:80/mcp`), plus one-click access to **Graftcode Vision** (`http://localhost:80/GV`).

---

## Backend Service Contract (`TripRescueService`)

Defined as a stateless static-method facade in [`trip-rescue-backend/trip_rescue.py`](trip-rescue-backend/trip_rescue.py) and exposed automatically by Graftcode Gateway (`gg`):

| Step | Method | Purpose |
| :--- | :--- | :--- |
| `01` | `check_flight_status(flight_query)` | Matches Hinglish/English queries, PNRs, or flight codes to live disruption status and linked hotel reservation |
| `02` | `find_alternate_flights(origin_code, destination_code, original_flight, auto_book)` | Evaluates alternate carrier options, prioritizes protected-waiver `INR 0` fare difference seats, and returns a new PNR |
| `03` | `update_hotel_checkin(hotel_booking_id, new_checkin_time, reason)` | Shifts the hotel check-in window to arrival `+45 min` and issues a late-fee waiver confirmation code (`LCI-*`) |
| `04` | `file_delay_claim(pnr, disrupted_flight, claim_type, reason)` | Files a priority DGCA cancellation (`INR 7,500`) or delay (`INR 4,000`) compensation + meal voucher claim (`CLM-TR-*`) |

---

## Built-In Test Scenarios

Try any of these queries in Hinglish, English, by PNR, or by flight number:

| Corridor | Disrupted Flight | PNR | Status | Auto-Rebooking | Linked Hotel | DGCA Claim |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `DEL → BLR` | Air India `AI-505` | `DEL882` | `CANCELLED` | `AI-807` (`20:45`, `INR 0` diff) | The Chancery Pavilion (`HTL-BLR-4920`) | `INR 7,500` |
| `BOM → GOI` | IndiGo `6E-419` | `BOM314` | `DELAYED 210m` | `AI-663` (`18:10`, `INR 0` diff) | Taj Resort & Convention Centre (`HTL-GOI-7715`) | `INR 4,000` |
| `HYD → CCU` | Air India Express `UK-877` | `HYD501` | `CANCELLED` | `6E-609` (`21:20`, `INR 0` diff) | ITC Royal Bengal (`HTL-CCU-3309`) | `INR 7,500` |

Example prompts:
- `"Meri Delhi se Bangalore wali flight cancel ho gayi, sab manage kar do"`
- `"Mumbai se Goa wali flight delay ho gayi, hotel aur claim manage karo"`
- `"Hyderabad se Kolkata flight cancel — rebook + hotel + claim"`
- `"DEL882"` or `"6E-419"`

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
│   │   ├── graft/client.ts       # Graft WS + Streamable HTTP MCP orchestration client
│   │   ├── App.tsx               # Client-side router (/ <-> /app)
│   │   └── index.css
│   ├── scripts/smoke.mjs         # Node smoke script verifying the 4-step Graft WS chain
│   ├── .env.example
│   ├── package.json
│   └── vite.config.ts
├── js-ai-backend/                # Sample Node.js EnergyPriceCalculator Graftcode service
├── .cursor/mcp.json              # Cursor MCP server config (http://localhost:80/mcp)
├── claude_desktop_config.json    # Claude Desktop MCP bridge config (mcp-remote)
└── README.md
```

---

## Quick Start

### 1. Start the Backend Gateway (`:80`)

**Option A — Docker (recommended)**
```bash
cd trip-rescue-backend
docker build -t trip-rescue-backend .
docker run -d --name trip_rescue_demo -p 80:80 trip-rescue-backend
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

### 2. Start the Frontend (`trip-rescue-ui`)

```bash
cd trip-rescue-ui
npm install
npm run dev
```
*(On Windows, use `npm run dev:clean` if port `5173` is already occupied.)*

Open:
- **Landing Page:** `http://localhost:5173/`
- **Recovery Desk Chatbot App:** `http://localhost:5173/app`

Optional environment overrides (copy `trip-rescue-ui/.env.example` to `.env` if hosting the gateway on a custom host/port):
```env
VITE_GRAFT_WS_URL=ws://localhost/ws
VITE_GRAFT_MCP_URL=http://localhost:80/mcp
```

### 3. Build & Smoke Check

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

## Tech Stack

- **Backend:** Python 3.13, Graftcode Gateway (`gg`), Streamable HTTP MCP, WebSocket RPC
- **Frontend:** React 19, TypeScript 5.8, Vite 6, Framer Motion, Lucide Icons, `@graft/pypi-trip-rescue-service`
