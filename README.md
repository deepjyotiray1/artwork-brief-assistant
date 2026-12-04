# PackChange AI — AI-Powered Packaging Artwork Change Management Platform

> **Esko AIForge Hackathon Project** — An enterprise packaging operations platform that transforms informal product-team change requests, product specification spreadsheets/PDFs, and original packaging artwork PDFs into structured, human-approved Revision Briefs, automated `pdf-lib` PDF revisions, and pixel-verified QA sign-offs.

---

## Table of Contents

- [1. Project Overview](#1-project-overview)
  - [Problem Statement](#problem-statement)
  - [How PackChange AI Solves It](#how-packchange-ai-solves-it)
  - [Intended Users](#intended-users)
  - [User Journey & Architecture](#user-journey--architecture)
  - [Key Design Decisions](#key-design-decisions)
- [2. Feature Implementation Status](#2-feature-implementation-status)
  - [Implemented Modules (Modules 1–7, 8, 9 & Prototype)](#implemented-modules-modules-17-8-9--prototype)
  - [Planned / Locked Features](#planned--locked-features)
- [3. Technology Stack](#3-technology-stack)
- [4. Installation and Local Setup (Step by Step)](#4-installation-and-local-setup-step-by-step)
  - [Prerequisites](#prerequisites)
  - [Clone from GitHub](#clone-from-github)
  - [Install Dependencies](#install-dependencies)
  - [Environment Configuration](#environment-configuration)
  - [Browser Database Setup (IndexedDB & localStorage)](#browser-database-setup-indexeddb--localstorage)
  - [Run Locally (Development)](#run-locally-development)
  - [Build & Run in Production Mode](#build--run-in-production-mode)
- [5. Complete Folder and File Structure](#5-complete-folder-and-file-structure)
- [6. Module-by-Module Technical Reference](#6-module-by-module-technical-reference)
- [7. API Documentation](#7-api-documentation)
- [8. Database & Persistence Architecture](#8-database--persistence-architecture)
- [9. Authentication, Security & Safety Guardrails](#9-authentication-security--safety-guardrails)
- [10. Testing & Verification](#10-testing--verification)
- [11. Deployment Guide](#11-deployment-guide)
- [12. Troubleshooting](#12-troubleshooting)
- [13. Future Improvements](#13-future-improvements)

---

## 1. Project Overview

### Problem Statement

When a CPG product changes pack size, ingredients, claims, or barcodes (for example, downsizing or upsizing a *Berry Crunch Granola* pouch and swapping honey for date syrup), brand and regulatory teams send informal emails alongside product specification sheets. Converting those requests into prepress artwork changes routinely fails in four ways:

1. **Missed ripple effects**: A net weight change impacts front weight copy, servings per container, nutrition calculations, claims, and GTIN barcodes.
2. **Hidden contradictions**: Emails often conflict with the master artwork PDF or specification file.
3. **Missing compliance data**: Designers cannot guess recalculated Nutrition Facts or unassigned GS1 barcodes.
4. **Accidental artwork corruption**: Without bounding-box locks and independent QA checks, unrelated brand copy, dielines, or regulatory marks risk unintended edits.

### How PackChange AI Solves It

**PackChange AI** organizes packaging revisions into an auditable, human-in-the-loop pipeline:

- **Zero black-box mutations**: Every AI step returns strict **Zod-validated JSON** grounded in verbatim text, PDF bounding-box coordinates, OCR blocks, and spreadsheet rows.
- **Safety gates everywhere**: Final Revision Brief approval and Automated PDF Editing remain locked until critical clarifications, high conflicts, and human item approvals are completed.
- **Deterministic PDF execution**: PDF inspection and editing rely on `pdfjs-dist` and `pdf-lib` rather than letting an LLM generate fake binaries or invent regulatory data.
- **Independent Quality Verification**: Original and revised PDFs are compared side-by-side and pixel-by-pixel, checking text layers, dimensions, font substitutions, overflow, and manual interventions before QA sign-off.

### Intended Users

- **Brand & Packaging Managers**: Create projects, upload specs/emails, answer clarifications, and approve Revision Briefs.
- **Packaging Designers & Prepress Operators**: Inspect bounding boxes in full-screen focus mode, execute automated `pdf-lib` text replacements, handle flagged manual artwork updates, and download PDF change reports.
- **Regulatory & QA Reviewers**: Validate ingredients/nutrition consistency, run pixel-diff quality verification, document exceptions, and issue final QA sign-off.

### User Journey & Architecture

```mermaid
flowchart TD
    S1["Stage 1: Project Setup (/projects/new)"] --> S2["Stage 2: File Ingestion (/projects/[id])<br/>Artwork PDF + Spec Excel/PDF + Email"]
    S2 --> S3["Stage 3: AI Artwork Intelligence (/projects/[id]/artwork)<br/>pdfjs-dist + Tesseract OCR + Gemini Vision"]
    S3 --> S4["Stage 4: Change Impact Engine (/projects/[id]/change-impact)<br/>2-Stage Gemini Analysis + Graph + Conflicts"]
    S4 --> C1["Clarifications Resolution (/projects/[id]/clarifications)<br/>AI Validation + GS1 Checks + Dependency Graph"]
    C1 --> S5["Stage 5: AI Revision Brief & Approval (/projects/[id]/revision-brief)<br/>Item Review + Blocker Enforcement + Brief PDF"]
    S5 -->|"Requires Explicit Brief Approval"| S6["Stage 6: Automated PDF Editing (/projects/[id]/artwork-editing)<br/>Gemini Planner + Color Sampler + pdf-lib Editor"]
    S6 -->|"Requires Revised PDF Binary"| S7["Stage 7: Visual Comparison & QA (/projects/[id]/verification)<br/>Pixel Diff Heatmap + 10 QA Checks + QA Report PDF"]
    S7 -->|"Locked Future Stage"| S8["Stage 8: Final Prepress Export (Planned)"]
```

### Key Design Decisions

1. **Client-Side Binary Persistence (IndexedDB)**: Uploaded PDFs, rendered high-DPI PNG pages, revised PDFs, pixel heatmaps, editable artwork documents, and authorized brand fonts are stored locally in browser **IndexedDB** (`8` isolated databases) so large artwork files remain client-side without external cloud storage setup during local evaluation.
2. **Server-Side AI Proxy (`/api/*`)**: All Google Gemini SDK calls execute exclusively inside Next.js App Router API routes (`lib/gemini.ts`) so `GEMINI_API_KEY` is never exposed to the browser bundle.
3. **Immutable History & Source Fingerprinting**: Upstream changes (replacing an artwork PDF, editing a spec, updating clarification answers) compute source fingerprints and automatically flag downstream analyses/briefs/edits/QA reports as `Outdated`, while keeping finalized `Approved` snapshots immutable.
4. **Full-Screen Focus Without Remounting**: Module 3 (Artwork Canvas Inspector), Module 6 (Before/After Comparison Viewer), and the Internal Editable Artwork Editor (`fixed inset-0 z-[100]`) use a shared focus hook (`lib/use-fullscreen-focus.ts`), hiding surrounding chrome while preserving zoom, pan, active page, overlays, and selection state cleanly.
5. **Structured Editable Artwork Model (JSON + SVG + PDF)**: Original immutable PDFs convert into Zod-validated `EditableArtworkDocument` records with per-page `pt` coordinates, 7 element types (`text`, `image`, `shape`, `path`, `group`, `background`, `imported_pdf`), and unified exports to SVG, print-ready PDF, and JSON from the same saved state.

---

## 2. Feature Implementation Status

### Implemented Modules (Modules 1–7, 8, 9 & Prototype)

| Workflow Stage / Area | Status | Route(s) | Core Capabilities |
|---|---|---|---|
| **Stage 1: Project Setup & Dashboard** | Implemented | `/`, `/projects`, `/projects/new`, `/settings` | Enterprise dashboard KPIs, project creation modal/page, search/filtering, demo reset (`localStorage` + seed demo SKUs). |
| **Stage 2: File Upload & Ingestion** | Implemented | `/projects/[id]` | Magic-byte + extension validation (`PDF` up to 25 MB, `XLSX/XLS/PDF` up to 10 MB, `EML/TXT` up to 5 MB), persistent IndexedDB storage, inline previews. |
| **Stage 3: AI Artwork Intelligence** | Implemented | `/projects/[id]/artwork`, `/intelligence/artwork-analysis` | `pdfjs-dist` geometry/text extraction, `tesseract.js` OCR fallback, Gemini Vision classification, interactive canvas zoom/pan, category overlays, **Full-Screen Focus Mode**, one-click **Edit Element** jump to Internal Studio. |
| **Stage 4: AI Change Impact Analysis** | Implemented | `/projects/[id]/change-impact`, `/intelligence/change-impact` | Spreadsheet/PDF spec parsing (`xlsx` + `pdfjs-dist`), 2-stage Gemini parser + impact reasoning, direct vs implied dependencies, interactive SVG graph, conflict & missing info triage. |
| **Clarification Resolution Engine** | Implemented | `/projects/[id]/clarifications`, `/intelligence/clarifications` | Dependency-ordered clarification queue, AI + deterministic GS1 Mod-10 validation, `Mark Unavailable`, opt-in **Test Mode**, and **Accept Anyway** override controls. |
| **Stage 5: AI Revision Brief & Approval** | Implemented | `/projects/[id]/revision-brief`, `/intelligence/revision-briefs`, `/quality/revision-history` | Multi-source Revision Brief synthesis, Original vs Proposed diff editing (`change_history`), per-item approval, critical blocker gating, immutable versions, 10-section Brief PDF (`jspdf`). |
| **Stage 6: Automated PDF Artwork Editing** | Implemented | `/projects/[id]/artwork-editing`, `/intelligence/artwork-editing` | Gemini edit-intent planner + deterministic `pdf-lib` editor, sampled background color patches, font matching, overflow protection, authorized PNG/JPG visual embed, side-by-side & Full-Screen viewer, versioned outputs (`v1.1`, `v1.2`), Change Report PDF. |
| **Internal Editable Artwork Editor & Design Preservation** | Implemented | `/projects/[id]/artwork-editing?tab=editor` | PDF-to-editable JSON+SVG converter (`fully_editable`, `partially_editable`, `manual_reconstruction_required`), Figma-like 4-panel studio (Toolbar, Layers Panel, SVG Canvas, Properties Inspector), `originalStyleSnapshot` preservation, brand fonts, Undo/Redo, **Full-Screen Studio**, **AI Apply Brief** (`/api/artwork-editing/editable-plan`), SVG/PDF/JSON export & Module 9 sync. |
| **Stage 7: Visual Comparison & QA Verification** | Implemented | `/projects/[id]/verification`, `/quality/verification` | Independent revised PDF text extraction, pixel-difference heatmap (`16x16` grid classification), 10 packaging quality checks, Module 8 warning/manual triage, Gemini QA findings, critical blocker score cap, Human QA sign-off, 10-section QA Report PDF. |
| **Standalone 4-Stage AI Brief Prototype** | Preserved | `/brief-assistant` | Original standalone granola image + email 4-step Gemini wizard (`/api/extract-artwork`, `/api/extract-changes`, `/api/analyze`, `/api/finalize`, `/api/sample`). |

### Planned / Locked Features

| Feature | Current State in Code |
|---|---|
| **Stage 8: Final Prepress Export Package** (`WORKFLOW_STAGES` in `lib/projects.ts`) | Shown as locked in the Stage 1–8 progress bar on `/projects/[id]`; no automated prepress export bundle route exists yet. |
| **Multi-User Authentication & Cloud Backend** | Not implemented (`Brand Ops` avatar in `AppTopbar.tsx` is static UI; `/settings` explicitly states no external database is connected). |
| **Direct Native Illustrator / Brand OpenType Font Subsetting** | When custom brand fonts or non-WinAnsi scripts are encountered, `pdf-lib` either substitutes StandardFonts with a QA warning or routes the item to `manual_required`. |

---

## 3. Technology Stack

| Layer | Technology | Version | Purpose |
|---|---|---|---|
| **Frontend Framework** | Next.js (App Router) + React + TypeScript | `next 16.4.6`, `react 19.3.0`, `typescript ^5` | Client/server routing, Turbopack dev/build (`cacheComponents` & `partialPrefetching` enabled), strict TS UI workspaces. |
| **Styling & UI** | Tailwind CSS v4 (`@tailwindcss/turbopack`) | `4.3.3` | Responsive SaaS enterprise styling, custom inline SVG icons (`components/icons.tsx`), print styles (`globals.css`). |
| **Backend / API** | Next.js Route Handlers (`app/api/*`) | Next.js `16.4.6` | REST endpoints proxying Gemini requests, schema validation, and deterministic response normalization. |
| **Validation & Contracts** | Zod | `^4.6.7` | Runtime validation of API payloads and LLM JSON outputs via `z.toJSONSchema()`. |
| **AI / LLM Integration** | Google Gemini API (`@google/genai`) | `^3.6.1` | Multimodal artwork inspection, impact reasoning, clarification generation/validation, brief synthesis, edit planning, and QA analysis. |
| **Client Database** | Browser IndexedDB + `localStorage` | Web Standard | Project-isolated binary/structured storage (`8` IndexedDB databases) + project metadata/UI preferences cache (`localStorage`). |
| **PDF & Document Processing** | `pdfjs-dist`, `pdf-lib`, `jspdf`, `jspdf-autotable` | `6.5.438`, `1.17.1`, `4.2.1`, `5.0.9` | Native PDF text/geometry extraction & PNG rendering (`pdfjs-dist`), non-destructive PDF editing (`pdf-lib`), Brief/Edit/QA report generation (`jspdf` + `jspdf-autotable`). |
| **OCR & Spreadsheets** | `tesseract.js`, `xlsx` (SheetJS) | `^7.0.0`, `^0.18.5` | Client-side OCR fallback for scanned/outlined packaging PDFs; Excel `.xlsx`/`.xls` specification parsing. |
| **Authentication** | None (Static Demo Profile) | N/A | Placeholder workspace header identity (`BM / Brand Ops`) and reviewer name text inputs; no auth provider or session tokens. |
| **Testing & Quality** | TypeScript (`tsc`), ESLint 9, `eslint-config-next`, Node CLI scripts | `eslint ^9`, `Node 22` | Static type checks, linting, production Next build verification, and CLI API smoke test (`scripts/test-extract-artwork.mjs`). |

---

## 4. Installation and Local Setup (Step by Step)

### Prerequisites

- **Node.js**: `v20.x` or `v22.x` LTS recommended (developed/verified on `v22.20.0`).
- **npm**: `v10+` (verified on `v11.6.4`).
- **Git**: Any modern Git CLI.
- **Modern Browser**: Chromium, Edge, Firefox, or Safari with **IndexedDB** and **Web Workers** enabled (for `pdf.worker.min.mjs` and Tesseract OCR).
- **Google Gemini API Key**: Obtain from [Google AI Studio](https://aistudio.google.com/).

### Clone from GitHub

```bash
git clone https://github.com/deepjyotiray1/artwork-brief-assistant.git
cd artwork-brief-assistant
```

### Install Dependencies

```bash
npm install
```

> **Note:** `public/pdf.worker.min.mjs` is already bundled in the repository for `pdfjs-dist`. No extra system PDF binaries (`poppler`, `ghostscript`) or external database servers are required.

### Environment Configuration

There is no committed `.env.example` file in the repository (`.gitignore` excludes `.env*` while keeping `!.env.example` rules). Create a `.env.local` file in the project root:

```bash
# macOS / Linux
touch .env.local

# Windows PowerShell
New-Item -Path ".env.local" -ItemType File -Force
```

Add the following environment variables to `.env.local`:

```env
# Required: Your Google AI Studio Gemini API Key
GEMINI_API_KEY=your_gemini_api_key_here

# Required: Primary Gemini model used by all /api/* routes
GEMINI_MODEL=gemini-2.5-flash

# Optional: Automatic fallback model used if primary model exhausts transient 429/503 retries
GEMINI_FALLBACK_MODEL=gemini-2.0-flash
```

#### Environment Variable Reference

| Variable | Required | Exposure | Description & Where to Obtain |
|---|---|---|---|
| `GEMINI_API_KEY` | **Yes** | Server-only (`lib/gemini.ts`) | Google Gemini API key from Google AI Studio. Throws `MissingGeminiConfigError` (`HTTP 500`) if missing. **Never prefix with `NEXT_PUBLIC_`.** |
| `GEMINI_MODEL` | **Yes** | Server-only (`lib/gemini.ts`) | Primary model identifier passed to `@google/genai` (e.g., `gemini-2.5-flash` or `gemini-3.5-flash-lite`). Checked alongside `GEMINI_API_KEY`. |
| `GEMINI_FALLBACK_MODEL` | No | Server-only (`lib/gemini.ts`) | Optional secondary model used on the final retry attempt when `GEMINI_MODEL` returns `429` or `503` transient errors. |
| `BASE_URL` | No | CLI script only | Optional base URL override (default `http://localhost:3000`) used by `scripts/test-extract-artwork.mjs`. |

### Browser Database Setup (IndexedDB & localStorage)

No PostgreSQL, MongoDB, Prisma, or SQL migrations are needed:

- On first page load, `ProjectsProvider` (`lib/projects-store.tsx`) initializes `packchange_ai_projects_v1` and `packchange_ai_activities_v1` in `localStorage` with 4 pre-configured demo projects (`DEMO_PROJECTS` in `lib/demo-data.ts`, including `proj-berry-crunch-q2`).
- Each pipeline stage lazily creates its own **IndexedDB** database when accessed.
- You can reset projects back to clean demo seed state anytime via **Settings** (`/settings`) → **Reset Demo Projects**.

### Run Locally (Development)

```bash
npm run dev
```

Open **[http://localhost:3000](http://localhost:3000)** in your browser.

To run on a custom port (for example `3005`):

```bash
npx next dev -p 3005
```

### Build & Run in Production Mode

Verify TypeScript types, ESLint rules, and the Turbopack production build before starting in production mode:

```bash
npx tsc --noEmit
npm run lint
npm run build
npm run start
```

Production mode serves the built application on **[http://localhost:3000](http://localhost:3000)** (or `-p <port>`).

---

## 5. Complete Folder and File Structure

```text
artwork-brief-assistant/
├── app/
│   ├── layout.tsx                              # Root Next.js layout + ProjectsProvider + AppShell
│   ├── globals.css                             # Tailwind CSS v4 + @media print rules
│   ├── page.tsx                                # Main dashboard overview route (/)
│   ├── brief-assistant/page.tsx                # Preserved standalone 4-step Brief Assistant prototype
│   ├── projects/
│   │   ├── page.tsx                            # All Projects list & search (/projects)
│   │   ├── new/page.tsx                        # Create new revision project (/projects/new)
│   │   └── [id]/
│   │       ├── page.tsx                        # Project Workspace & Stage 2 File Ingestion
│   │       ├── artwork/page.tsx                # Module 3: AI Artwork Intelligence inspector
│   │       ├── change-impact/page.tsx          # Module 4: AI Change Impact dashboard
│   │       ├── clarifications/page.tsx         # Clarification & Missing Info resolution
│   │       ├── revision-brief/page.tsx         # Module 7: Revision Brief & approval gate
│   │       ├── artwork-editing/page.tsx        # Module 8: Automated PDF editing & Internal Studio (?tab=editor)
│   │       └── verification/page.tsx           # Module 9: Visual diff & quality verification
│   ├── intelligence/                           # Cross-project switcher views for Intelligence modules
│   │   ├── artwork-analysis/page.tsx
│   │   ├── change-impact/page.tsx
│   │   ├── clarifications/page.tsx
│   │   ├── revision-briefs/page.tsx
│   │   └── artwork-editing/page.tsx
│   ├── quality/
│   │   ├── verification/page.tsx               # Global Quality Verification switcher
│   │   └── revision-history/page.tsx           # Cross-project immutable Revision Brief archive
│   ├── settings/page.tsx                       # Local persistence & Gemini status page
│   └── api/
│       ├── artwork-intelligence/route.ts       # Module 3 multimodal PDF/OCR + Gemini analysis
│       ├── change-impact/route.ts              # Module 4 2-stage impact + conflict detection
│       ├── clarifications/
│       │   ├── generate/route.ts               # Synthesize dependency-ordered clarification questions
│       │   └── validate/route.ts               # Validate user answers + Test Mode support
│       ├── revision-brief/route.ts             # Module 7 structured Revision Brief generator
│       ├── artwork-editing/
│       │   ├── plan/route.ts                   # Module 8 Gemini edit-intent classifier
│       │   └── editable-plan/route.ts          # Gemini editable-element ID edit plan generator
│       ├── verification/analyze/route.ts       # Module 9 Gemini contextual QA auditor
│       ├── extract-artwork/route.ts            # Legacy brief-assistant step 1
│       ├── extract-changes/route.ts            # Legacy brief-assistant step 2
│       ├── analyze/route.ts                    # Legacy brief-assistant step 3
│       ├── finalize/route.ts                   # Legacy brief-assistant step 4
│       └── sample/route.ts                     # Serves bundled samples/* assets for /brief-assistant
├── components/
│   ├── AppShell.tsx, AppSidebar.tsx, AppTopbar.tsx, icons.tsx
│   ├── DashboardOverview.tsx, AllProjectsView.tsx, ProjectWorkspace.tsx
│   ├── CreateProjectForm.tsx, CreateProjectModal.tsx, ProjectsTable.tsx, ProjectStatusBadge.tsx
│   ├── uploads/                                # Stage 2 Artwork/Spec/Email uploaders & FilePreviewModal
│   ├── artwork/                                # Module 3 Inspector + Full-Screen canvas + Overlays
│   ├── change-impact/                          # Module 4 ImpactTable, DependencyGraph, EvidencePanel
│   ├── clarifications/                         # ClarificationCard + Test Mode + Validation reports
│   ├── revision-brief/                         # Module 7 ComparisonTable, DetailPanel, PdfPreview, History
│   ├── artwork-editing/                        # Module 8 BeforeAfterComparisonViewer + Full-Screen + Modal
│   ├── artwork-editor/                         # Figma-like Internal Artwork Editor (Toolbar, Layers, Canvas, Properties)
│   ├── verification/                           # Module 9 VisualDiffComparisonViewer + QA Workspace
│   └── ArtworkBriefApp.tsx & Step*.tsx         # Preserved /brief-assistant wizard components
├── lib/
│   ├── gemini.ts                               # @google/genai wrapper, Zod schema mode, retry/fallback logic
│   ├── use-blob-url.ts                         # Memory-safe ObjectURL lifecycle hook
│   ├── use-fullscreen-focus.ts                 # Shared Escape-to-exit + body scroll lock hook
│   ├── projects.ts, projects-store.tsx, demo-data.ts
│   ├── asset-types.ts, asset-storage.ts, file-validation.ts, spec-parser.ts
│   ├── pdf-processor.ts, ocr-engine.ts         # pdfjs-dist extraction/render & tesseract.js OCR
│   ├── artwork-intelligence-*.ts               # Module 3 types, schemas, prompts, normalizer, runner, storage
│   ├── analysis-storage.ts, artwork-overlay-styles.ts
│   ├── change-impact-*.ts & lib/change-impact/ # Module 4 types, schemas, prompts, normalizer, runner, storage
│   ├── clarifications-*.ts & lib/clarifications/# Clarification engine types, schemas, validator, storage
│   ├── revision-brief-*.ts & lib/revision-brief/# Module 7 storage, approval rules, jsPDF brief generator
│   ├── artwork-editing-*.ts, lib/pdf-editor.ts & lib/artwork-editing/ # Module 8 pdf-lib editor & report PDF
│   ├── editable-artwork-*.ts, lib/pdf-to-editable.ts & lib/editable-artwork/ # Structured JSON/SVG model, PDF converter, preservation, AI executor & SVG/PDF export
│   ├── verification-*.ts & lib/verification/   # Module 9 pixel-diff, deterministic QA, storage, QA PDF
│   └── schemas.ts, types.ts, prompts.ts, export-brief.ts, api-helpers.ts # Legacy /brief-assistant libs
├── public/
│   └── pdf.worker.min.mjs                      # pdfjs-dist Web Worker script
├── samples/
│   ├── email.txt                               # Bundled granola revision email sample
│   └── granola-pack-sample.png                 # Bundled packaging artwork PNG sample
├── scripts/
│   ├── test-extract-artwork.mjs                # Live API test script for /api/extract-artwork
│   ├── test-editable-artwork.ts                # 7-group unit/integration suite for Editable Artwork Engine
│   └── ts-alias-loader.mjs, ts-alias-register.mjs # Node 22 ESM @/* alias resolver for test runner
├── next.config.ts, tsconfig.json, eslint.config.mjs, package.json, AGENTS.md
└── README.md
```

---

## 6. Module-by-Module Technical Reference

### Modules 1 & 2 — Project Management & File Ingestion
- **Files**: `lib/projects.ts`, `lib/projects-store.tsx`, `lib/asset-storage.ts`, `lib/file-validation.ts`, `components/ProjectWorkspace.tsx`, `components/uploads/*`
- **How it works**: Projects live in `localStorage`; binary assets (`artwork_pdf`, `specification_file`, `change_request_file`) and pasted change-request text live in `packchange_ai_assets_db`.
- **File safety**: `lib/file-validation.ts` validates extension AND binary headers (`%PDF-` for PDFs, `PK` ZIP signature for `.xlsx`, OLE2 magic bytes for `.xls`, RFC email headers for `.eml`). Upstream file edits mark downstream Stages 3–7 outdated.

### Module 3 — AI Artwork Intelligence & Visual Detection
- **Files**: `lib/pdf-processor.ts`, `lib/ocr-engine.ts`, `lib/artwork-intelligence-runner.ts`, `lib/artwork-intelligence-normalizer.ts`, `components/artwork/*`
- **Data flow**:
  1. `processPdfArtwork()` loads the PDF with `pdfjs-dist`, extracts normalized top-left coordinates `(0..1)` for native text spans, groups adjacent spans cleanly, counts vector/image operators, and renders pages up to `1800px` PNG blobs.
  2. Pages with sparse text (`< 3` native blocks or `< 40` chars) automatically invoke `tesseract.js` OCR (`lib/ocr-engine.ts`).
  3. Rendered page PNGs + extracted blocks are submitted to `POST /api/artwork-intelligence` where Gemini Vision classifies elements (`text | visual | panel`) across 9 categories.
  4. `ArtworkCanvasInspector` overlays color-coded boxes, supports **Full-Screen Focus Mode** (`Maximize2Icon` / `Minimize2Icon` / `Escape`), and links detected elements directly into the Internal Artwork Studio via **Edit Element** (`?tab=editor&elementId=...`).

### Module 4 — AI Change Impact Analysis
- **Files**: `lib/spec-parser.ts`, `lib/change-impact-runner.ts`, `lib/change-impact/normalizer.ts`, `components/change-impact/*`
- **Data flow**: Parses Excel/PDF specs client-side (`xlsx` / `pdfjs-dist`), then calls `POST /api/change-impact`, which runs Stage A (`ParsedChangeRequestListSchema`) → Stage B (`GeminiChangeImpactResponseSchema`) → Stage C deterministic coordinate/element linking + deduplication. Outputs direct changes, implied downstream ripples, conflicts (`CONF-xxx`), and missing info (`MISS-xxx`).

### Clarification & Missing Info Resolution Engine
- **Files**: `lib/clarifications-runner.ts`, `lib/clarifications-storage.ts`, `lib/clarifications/validator-helpers.ts`, `components/clarifications/*`
- **How it works**: Converts conflicts, gaps, and verification findings into dependency-ordered questions (`CLR-xxx`). Supports:
  - Production validation (`POST /api/clarifications/validate`) checking against spec/request/confirmed answers + GS1 Mod-10 check-digit math.
  - **Test Mode** toggle (`testMode: true`) clearly tagged `TEST DATA - NOT FOR PRODUCTION`.
  - **Accept Anyway (Test / Override)** on non-empty `needs_review` answers; **`Mark Unavailable`** stays intentionally unresolved (`needs_review`).

### Module 7 (Stage 5) — AI Revision Brief & Approval Engine
- **Files**: `lib/revision-brief/approval-rules.ts`, `lib/revision-brief/normalizer.ts`, `lib/revision-brief-storage.ts`, `lib/revision-brief-runner.ts`, `lib/revision-brief-pdf.ts`, `components/revision-brief/*`
- **Safety rules**:
  - Excludes findings explicitly rejected by humans; never auto-approves AI instructions (`item_status: "pending"`).
  - Preserves immutable `original_ai_proposed_content` alongside human edits and `change_history`.
  - `canApproveBrief` blocks final brief approval while any critical clarification, high conflict, `pending`/`modification_requested` item, blocked approved instruction, or critical brief blocker remains unresolved.
  - Approved revisions (`overallStatus: "Approved"`) cannot be overwritten; exports a 10-section PDF via `jspdf` + `jspdf-autotable`.

### Module 8 (Stage 6) — AI Automatic PDF Artwork Revision & Editing Engine
- **Files**: `lib/pdf-editor.ts`, `lib/artwork-editing/color-sampler.ts`, `lib/artwork-editing-storage.ts`, `lib/artwork-editing-runner.ts`, `lib/artwork-editing/report-pdf.ts`, `components/artwork-editing/*`
- **How it works**:
  1. Verifies explicit Module 7 `Approved` status and zero critical clarification/conflict blockers.
  2. Calls `POST /api/artwork-editing/plan` to classify approved instructions (`text_replace | text_clear | visual_replace | complex_manual`).
  3. `sampleRegionColorsFromBlob` samples perimeter background and contrasting ink colors around each bounding box.
  4. `applyRevisionBriefToPdf` (`pdf-lib`) preserves original pages/boxes/dielines, draws matched-color vector patches + wrapped WinAnsi text (scaling font size down to 65% max, blocking overflow as `manual_required`), embeds authorized user-uploaded PNG/JPEG visual replacements, increments versions (`v1.0 → v1.1 → v1.2`), renders comparison PNGs, and supports **Full-Screen Focus Mode**.

### Internal Editable Artwork Editor & Design Preservation Engine (`/projects/[id]/artwork-editing?tab=editor`)
- **Files**: `lib/editable-artwork-types.ts`, `lib/editable-artwork-schemas.ts`, `lib/editable-artwork-storage.ts`, `lib/pdf-to-editable.ts`, `lib/editable-artwork/pdf-extractor-ops.ts`, `lib/editable-artwork/editor-operations.ts`, `lib/editable-artwork/design-preservation.ts`, `lib/editable-artwork/ai-edit-executor.ts`, `lib/editable-artwork/export-engine.ts`, `components/artwork-editor/*`
- **How it works**:
  1. **PDF-to-Editable Conversion**: Extracts native text spans, font styles, sampled colors, vector paths/dielines, and embedded image regions from the immutable original PDF using `pdfjs-dist` (`buildEditableArtworkDocument` / `convertOriginalPdfToEditableArtwork`), reusing Module 3 analysis/rendered pages where present without re-calling Gemini. Assigns explicit conversion states: `fully_editable`, `partially_editable`, or `manual_reconstruction_required` (scanned PDFs preserve locked high-DPI raster backgrounds with clearly flagged OCR overlay regions).
  2. **4-Panel Figma-Like Studio**: Includes `EditorToolbar` (tools `V`/`H`/`T`/`R`/`I`, Undo/Redo, Align, Group/Ungroup, Duplicate/Delete, Grid/Snap, Fit/`100%` zoom, Save Version, AI Apply Brief, Export menu, **Full-Screen Studio**), `EditorLayersPanel` (search, inline rename, visibility, lock/unlock, stacking reorder, auto-scroll sync, original-element delete confirmation), SVG `EditorCanvas` (Shift multi-select, drag-to-move with magnetic sibling/page alignment guides, 8 resize handles with image aspect lock, vector path scaling, double-click inline text editing, `Space`+drag pan, context menu, hybrid ghost-text masking), and `EditorPropertiesPanel`.
  3. **Original Design Preservation**: Captures `originalStyleSnapshot` on extracted text elements, locks typography/color/alignment on replacements, wraps/scales down to `72%` minimum only when needed, checks neighbor bounding-box overlaps, supports authorized `.ttf`/`.otf`/`.woff`/`.woff2` Brand Font uploads (`@font-face`), and flags font substitutions or scanned overlays transparently.
  4. **Gemini + Export Sync**: Calls `POST /api/artwork-editing/editable-plan` (`applyEditableAiOperations`) to map approved Revision Brief instructions onto exact `EditableArtworkElement.id`s with confirmation gating for ambiguous targets, and exports **Editable SVG**, **Print-Ready PDF** (`pdf-lib`, syncing into `artworkEditStorage` for Module 9 QA), and **Structured JSON** from the same saved document state.

### Module 9 (Stage 7) — Visual Comparison & Intelligent Quality Verification
- **Files**: `lib/verification/deterministic-qa.ts`, `lib/verification/pixel-diff.ts`, `lib/verification/qa-rules.ts`, `lib/verification-storage.ts`, `lib/verification-runner.ts`, `lib/verification-pdf.ts`, `components/verification/*`
- **How it works**:
  1. Unlocks once a non-outdated Module 8 revised PDF binary is saved.
  2. Independently extracts text blocks from the revised PDF via `pdfjs-dist` and compares Original vs Revised PNGs via `computePagePixelDiff` (generating transparent heatmap PNGs and detecting diffs outside approved boxes).
  3. Runs deterministic PDF dimension/integrity checks + per-instruction copy match checks + **10 Packaging Quality Checks** (including traceable `EditableArtworkDocument` preservation, font substitution, overflow, and dieline path checks when exported from the Internal Studio), and imports all Module 8 manual interventions and warnings (`Pending Manual Review`).
  4. Calls `POST /api/verification/analyze` for structured Gemini QA findings (`Critical | High | Medium | Low`). Unresolved critical blockers cap `overallQualityScore` at `64%` and block Stage 7 sign-off until resolved as `Verified` or `Accepted with Documented Exception`.

---

## 7. API Documentation

All API routes run under Next.js App Router (`app/api/*`). Authentication is currently `None` (local single-tenant workspace). Every `POST` endpoint validates inputs and AI responses with **Zod** (`INVALID_REQUEST -> 400`, `MISSING_CONFIG -> 500`, `RATE_LIMIT -> 429`, `GEMINI_UNAVAILABLE -> 503`, `LLM_VALIDATION_ERROR / GEMINI_API_ERROR -> 502`).

| Method | Endpoint | Purpose | Request Format |
|---|---|---|---|
| `POST` | `/api/artwork-intelligence` | Module 3 visual & text artwork element detection | `multipart/form-data` (`payload` JSON + `page_1`..`page_N` PNG/JPEG/WebP, max 12 pages, 20 MB/page) |
| `POST` | `/api/change-impact` | Module 4 2-stage email parser + impact/conflict analysis | JSON (`ChangeImpactRequestSchema`) |
| `POST` | `/api/clarifications/generate` | Synthesize dependency-ordered clarification questions | JSON (`GenerateClarificationsRequestSchema`) |
| `POST` | `/api/clarifications/validate` | Validate submitted answer against spec/request/GS1/Test Mode | JSON (`ValidateClarificationAnswerRequestSchema`) |
| `POST` | `/api/revision-brief` | Module 7 generate structured Packaging Revision Brief | JSON (`GenerateRevisionBriefRequestSchema`) |
| `POST` | `/api/artwork-editing/plan` | Module 8 classify approved instructions into safe PDF intents | JSON (`GenerateEditPlanRequestSchema`) |
| `POST` | `/api/artwork-editing/editable-plan` | Internal Studio map approved brief instructions to exact `EditableArtworkElement` IDs | JSON (`EditableAiPlanRequestSchema`) |
| `POST` | `/api/verification/analyze` | Module 9 contextual Gemini QA finding synthesis | JSON (`GenerateQaAnalysisRequestSchema`) |
| `POST` | `/api/extract-artwork` | Legacy `/brief-assistant` Step 1 multimodal image extraction | `multipart/form-data` (`image` file + optional `packContext`) |
| `POST` | `/api/extract-changes` | Legacy `/brief-assistant` Step 2 email request parser | JSON (`emailText`, `artworkElements`) |
| `POST` | `/api/analyze` | Legacy `/brief-assistant` Step 3 impact + `DoNotChange` analysis | JSON |
| `POST` | `/api/finalize` | Legacy `/brief-assistant` Step 4 brief synthesis with user answers | JSON |
| `GET` | `/api/sample` | Serves bundled `samples/granola-pack-sample.png` & `samples/email.txt` | None |

### Common Envelope & Error Responses

- **Required Role / Auth**: `None` (no session auth is currently enforced).
- **Success Envelope** (new platform routes): `{ "ok": true, "data": { ... } }`
- **Error Envelope**: `{ "ok": false, "error": { "code": "...", "message": "...", "details?": ... } }`
  - `400 INVALID_REQUEST` — Malformed JSON/`multipart/form-data`, unsupported image MIME/magic bytes, >12 pages, >20 MB/page, or Zod validation failure (`details` contains flattened Zod errors).
  - `500 MISSING_CONFIG` — `GEMINI_API_KEY` or `GEMINI_MODEL` not set in server environment.
  - `429 RATE_LIMIT` / `503 GEMINI_UNAVAILABLE` — Upstream Gemini quota or transient overload after automatic retries/fallback.
  - `502 LLM_VALIDATION_ERROR` / `GEMINI_API_ERROR` — Gemini JSON output failed Zod schema validation (`maxRetries: 1`) or upstream API error.

### Core Pipeline Endpoint Contracts

- **`POST /api/artwork-intelligence`** (Module 3)
  - **Request** (`multipart/form-data`): `payload` JSON string (`{ projectId, productName?, sku?, targetMarket?, pages: AnalyzedPageMetadata[], nativeTextBlocks: ExtractedTextBlock[], ocrBlocks: ExtractedTextBlock[] }`) + image parts `page_1`..`page_N` (`image/png | image/jpeg | image/webp`, max `12` pages, `20 MB`/page).
  - **Response (`200`)**: `{ ok: true, data: { elements, panels, summary, modelUsed } }`.
- **`POST /api/change-impact`** (Module 4)
  - **Request** (`application/json`): `{ projectId, productName?, sku?, targetMarket?, changeRequestText, artworkElements, specification }`.
  - **Response (`200`)**: `{ ok: true, data: { parsedRequests, findings, conflicts, missingInfo, summary, modelUsed } }`.
- **`POST /api/clarifications/validate`** (Clarification Engine)
  - **Request** (`application/json`): `{ projectId, question: { id, category, question_title, question_text, related_element_id, related_element_name, related_finding_ids, current_known_value, supporting_instruction }, submittedAnswer, answerUnavailable, testMode?, changeRequestText, specification, confirmedOtherAnswers, relatedFindings }`.
  - **Response (`200`)**: `{ ok: true, data: { validation: { validated_at, is_consistent, recommended_status ("answered" | "needs_review"), spec_comparison, request_comparison, contradictions, regulatory_flags, format_checks, summary }, suggested_finding_updates } }`. When `answerUnavailable: true`, returns `needs_review` without calling Gemini; when `testMode: true` on non-empty answers, returns `answered` tagged `TEST DATA - NOT FOR PRODUCTION`.
- **`POST /api/revision-brief`** (Module 7 / Stage 5)
  - **Request** (`application/json`): `{ projectId, projectName, productName, sku, targetMarket, currentVersion, changeRequestText, artworkElements, specification, findings, conflicts, missingInfo, clarifications }`.
  - **Response (`200`)**: `{ ok: true, data: { proposed_version, revision_summary, reason_for_revision, executive_summary, instructions, panel_groups, downstream_dependencies, unresolved_items, checklist, modelUsed } }`.
- **`POST /api/artwork-editing/plan`** (Module 8 / Stage 6)
  - **Request** (`application/json`): `{ projectId, sku, revisionVersionLabel, pages: EditPlanPageMeta[], approvedInstructions: EditPlanInstructionInput[] }`.
  - **Response (`200`)**: `{ ok: true, data: { plans: [{ instructionId, intent ("text_replace" | "text_clear" | "visual_replace" | "complex_manual"), preferred_alignment, multiline_wrap, safety_notes }], modelUsed } }`.
- **`POST /api/artwork-editing/editable-plan`** (Internal Editable Artwork Studio)
  - **Request** (`application/json`): `{ projectId, sku, revisionVersionLabel, artworkElements, approvedInstructions }`.
  - **Response (`200`)**: `{ ok: true, data: { operations: [{ instructionId, targetElementId, operation ("replace_text" | "clear_text" | "replace_image" | "update_style" | "require_user_confirmation" | "manual_design_required"), newContent, preserveOriginalStyle, confidence, rationale, requiresConfirmation }], modelUsed } }`.
- **`POST /api/verification/analyze`** (Module 9 / Stage 7)
  - **Request** (`application/json`): `{ projectId, productName, sku, targetMarket, originalVersionLabel, revisedVersionLabel, instructionVerifications, packagingChecks, manualInterventionItems, unintendedDiffCount }`.
  - **Response (`200`)**: `{ ok: true, data: { executive_assessment, findings, modelUsed } }`.

---

## 8. Database & Persistence Architecture

PackChange AI stores application data locally in the browser using **`localStorage`** (lightweight project metadata & editor UI preferences) and **8 project-isolated IndexedDB databases**:

```mermaid
erDiagram
    LOCALSTORAGE_PROJECTS ||--o{ ASSET_ASSETS : "projectId"
    LOCALSTORAGE_PROJECTS ||--o{ ARTWORK_ANALYSES : "projectId"
    ARTWORK_ANALYSES ||--o{ ARTWORK_PAGES : "analysisId"
    ARTWORK_ANALYSES ||--o{ CHANGE_IMPACTS : "sourceFingerprint"
    CHANGE_IMPACTS ||--o{ CLARIFICATIONS : "sourceImpactId"
    CLARIFICATIONS ||--o{ BRIEF_REVISIONS : "sourceFingerprint"
    BRIEF_REVISIONS ||--o{ EDIT_VERSIONS : "revisionId"
    ARTWORK_ANALYSES ||--o{ EDITABLE_DOCUMENTS : "module3AnalysisId"
    EDITABLE_DOCUMENTS ||--o{ EDIT_VERSIONS : "linkedEditedPdfId"
    EDIT_VERSIONS ||--o{ VERIFICATIONS : "editId"
    VERIFICATIONS ||--o{ HEATMAP_PAGES : "verificationId"
```

| Storage Mechanism | Identifier | Object Stores / Keys | Contents |
|---|---|---|---|
| `localStorage` | `packchange_ai_projects_v1`, `packchange_ai_activities_v1`, `packchange_editor_ui_prefs_v1` | Key/value JSON | Project metadata (`RevisionProject[]`), completed stage counts, activity feed, and lightweight editor grid/snap preferences. |
| **IndexedDB** | `packchange_ai_assets_db` (v1) | `project_assets`, `project_change_requests` | Uploaded original PDF/Excel/EML Blobs (read-only originals) & pasted text. |
| **IndexedDB** | `packchange_ai_analysis_db` (v1) | `artwork_analyses`, `artwork_rendered_pages` (`by_projectId`) | Detected elements, coordinates, OCR blocks, rendered page PNG Blobs. |
| **IndexedDB** | `packchange_ai_change_impact_db` (v1) | `change_impact_analyses` | Direct/implied findings, conflicts (`CONF-*`), missing info (`MISS-*`), review decisions. |
| **IndexedDB** | `packchange_ai_clarifications_db` (v1) | `project_clarifications` | Questions (`CLR-*`), dependency links, answers, validation reports, history. |
| **IndexedDB** | `packchange_ai_revision_briefs_db` (v1) | `brief_revisions` (`by_project`), `active_project_brief` | Immutable approved snapshots + mutable draft briefs & item `change_history`. |
| **IndexedDB** | `packchange_ai_artwork_edits_db` (v1) | `edit_versions` (`by_project`), `active_project_edit`, `revised_pdf_blobs`, `revised_rendered_pages` (`by_edit`), `replacement_assets` (`by_project`) | Versioned revised PDF binaries (`v1.1`, `v1.2`), rendered comparison PNGs, user PNG/JPG visual replacements, audit trail. |
| **IndexedDB** | `packchange_ai_editable_artwork_db` (v1) | `editable_documents` (`by_project`), `active_project_document`, `artwork_assets` (`by_project`), `editing_sessions`, `export_snapshots` (`by_project`) | Versioned structured `EditableArtworkDocument` JSONs, raster backdrop/image/brand-font Blobs, session restore state (page/zoom/pan/selection), SVG/PDF/JSON export snapshots. |
| **IndexedDB** | `packchange_ai_verification_db` (v1) | `verifications` (`by_project`), `active_project_verification`, `heatmap_pages` (`by_verification`) | QA checks, instruction verification, findings, manual QA reviews, pixel diff heatmap PNGs, sign-off log. |

---

## 9. Authentication, Security & Safety Guardrails

### Authentication & Authorization (Current State)
- **No authentication or RBAC is implemented**: Anyone running the local instance can access all routes, view IndexedDB data in that browser profile, and sign off briefs/edits/QA using free-text reviewer name fields. The topbar user chip (`Brand Ops`) is static placeholder UI.

### Security & Safety Protections Implemented
- **Server-Side API Secrets**: `GEMINI_API_KEY` is read strictly server-side inside `lib/gemini.ts`.
- **Upload Magic-Byte & Size Validation**:
  - Client ingestion (`lib/file-validation.ts`): checks file extensions, caps PDFs at `25 MB`, specs at `10 MB`, emails at `5 MB`, and inspects file headers (`%PDF-`, `PK\x03\x04`, OLE2).
  - Server API image uploads (`app/api/artwork-intelligence/route.ts` & `extract-artwork/route.ts`): verifies PNG/JPEG/WebP magic bytes and enforces `20 MB`/image (`MAX_PAGES = 12`).
- **Strict Zod Schema Enforcement**: Every API request and Gemini JSON response is parsed against Zod schemas with validation-feedback retries.
- **Safety Gates Against Unapproved / Invented Revisions**:
  - `pdf-editor.ts` rejects any brief whose `overallStatus !== "Approved"`, rejects `isOutdated` briefs, skips all non-approved instructions, blocks `[PENDING...]` placeholders, and never overwrites source PDFs.

---

## 10. Testing & Verification

### Built-in Commands

```bash
# 1. Static TypeScript check
npx tsc --noEmit

# 2. ESLint (Next.js Core Web Vitals + TypeScript rules)
npm run lint

# 3. Production Next.js build (validates Server/Client boundaries & Cache Components)
npm run build

# 4. Editable Artwork conversion, studio ops, preservation, SVG/PDF export & Module 8/9 suite
npm run test:editable-artwork

# 5. Legacy /api/extract-artwork live endpoint smoke test
# Run `npm run dev` in one terminal, then in another terminal:
npm run test:extract-artwork
```

### Verified Build & Check Scope
- `npm run test:editable-artwork` passes (`7/7` test groups: PDF conversion, multi-page/scanned/unsupported regions, editor operations/undo/redo/lock, image replacement, AI planning & versioning, SVG/PDF/JSON exports, and Module 8/9 immutability & QA integration).
- `npx tsc --noEmit` passes (`exit code 0`).
- `npm run lint` passes (`exit code 0`).
- `npm run build` passes (`exit code 0`, generating all `35/35` App Router routes across Static `○`, Partial Prerender `◐`, and Dynamic `ƒ`).
- Production server HTTP checks verified `200 OK` on `/`, `/projects/proj-berry-crunch-q2`, `/projects/proj-berry-crunch-q2/artwork`, `/projects/proj-berry-crunch-q2/artwork-editing?tab=editor`, `/projects/proj-berry-crunch-q2/verification`, and `/api/sample`.
- **Note**: Live Gemini API integration tests (`npm run test:extract-artwork`) require a running dev/prod server and valid `GEMINI_API_KEY`. Full end-to-end automated Playwright browser UI suites (`@playwright/test`) are not installed in `package.json`; interactive browser IndexedDB, PDF rendering/editing, and canvas drag/zoom flows are tested manually in Chrome.

---

## 11. Deployment Guide

*No `Dockerfile`, GitHub Actions workflow, or `vercel.json` is currently configured in the repository. Below is the recommended deployment setup for this Next.js App Router codebase:*

1. **Recommended Hosting — Vercel or Any Node.js 20/22 Container**:
   - **Build Command**: `npm run build`
   - **Start Command**: `npm run start`
   - **Install Command**: `npm install`
2. **Required Environment Variables in Host Dashboard**:
   - `GEMINI_API_KEY` (Secret)
   - `GEMINI_MODEL` (e.g., `gemini-2.5-flash`)
   - `GEMINI_FALLBACK_MODEL` (Optional, e.g., `gemini-2.0-flash`)
3. **Important Production Considerations**:
   - Because uploaded files, analyses, and revised PDFs live in **browser IndexedDB**, data stays per-user, per-browser-profile and is **not synced across team members' devices**. Moving to multi-user enterprise deployment requires replacing the `lib/*-storage.ts` IndexedDB layer with a backend database and object store.
   - Increase serverless function execution timeouts (e.g., `60s`) for multimodal routes (`/api/artwork-intelligence`, `/api/change-impact`, `/api/revision-brief`) when hosting on serverless platforms.

---

## 12. Troubleshooting

| Issue | Likely Cause | Fix |
|---|---|---|
| `Missing required environment variable: GEMINI_API_KEY` or `GEMINI_MODEL` | Missing `.env.local` or server wasn't restarted after creating it. | Create `.env.local` with both `GEMINI_API_KEY` and `GEMINI_MODEL`, then restart `npm run dev`. |
| `HTTP 503` / `UNAVAILABLE` or `429 RATE_LIMIT` from Gemini | Upstream Google Gemini demand spike or free-tier quota limit. | `lib/gemini.ts` automatically retries 3 times with backoff. Add `GEMINI_FALLBACK_MODEL` in `.env.local` for automatic fallback. |
| Port `3000` already in use | Another Next/Node server is running on port 3000. | Run `npx next dev -p 3001` or stop the conflicting Node process. |
| PDF pages fail to render or extract text | Browser blocked `public/pdf.worker.min.mjs` or uploaded file is corrupt/encrypted. | Verify `public/pdf.worker.min.mjs` exists and upload an unencrypted `%PDF-` file under 25 MB. |
| `Clarifications` stays `Needs Review` on test answers | Strict production auditor rejects `"test data"`, `"pending R&D sign-off"`, or mixed letters+digits in barcode questions. | Toggle **Test Mode: ON (Demo)** in `/clarifications`, or click **Accept Anyway (Test / Override)** on saved non-empty answers. |
| `Revision Brief` approval blocked by stale `REV-CHG-*` item | Linked Change Impact finding still marked `Needs Clarification` or `UNR-*` blocker remains open. | Open `/change-impact` to resolve findings/conflicts, then use **Mark Resolved** under **Dependencies & Unresolved** or click **Generate New Brief Version**. |
| Next.js build error about `useParams` / `useSearchParams` prerendering | `next.config.ts` enables `cacheComponents: true` & `partialPrefetching: true`. | Wrap any new Client Component using URL hooks in a React `<Suspense>` boundary in its `page.tsx`. |

---

## 13. Future Improvements

- **Stage 8 — Final Prepress Export Package**: Generate bundled production ZIP exports containing the QA-approved PDF, Revision Brief PDF, Change Report PDF, QA Verification Report PDF, and machine-readable Esko/XML audit manifest.
- **Backend Database & Cloud Storage**: Replace browser IndexedDB / `localStorage` with PostgreSQL + S3/GCS so multiple brand managers, designers, and QA reviewers collaborate on shared revisions across devices.
- **Authentication & Role-Based Access Control (RBAC)**: Enforce distinct permissions so only authorized Regulatory/QA roles can approve Stage 5 briefs and Stage 7 QA sign-offs.
- **Full-Fidelity Typography & Spot-Color Content Stream Editing**: Subsetting/reusing embedded OpenType/CID fonts and CMYK/Pantone spot separations inside vector artwork objects.
- **Automated E2E Browser Test Suite**: Add Playwright tests covering IndexedDB persistence, full-screen canvas interactions, and Module 1–9 state transitions.
