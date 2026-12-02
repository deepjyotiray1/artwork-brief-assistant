# Artwork Brief Assistant

An AI assistant for CPG brand managers that turns **(a) a packaging artwork image** and **(b) a product-team revision email** into a reviewable, agency-ready **packaging revision brief** and an explicit **"Do Not Change" list**.

---

## Problem

When a SKU is reformulated or resized (for example, changing a granola pouch from `400g` to `350g` and swapping honey for maple syrup), brand managers receive messy, informal emails from product and regulatory teams and must translate them into a precise brief for a design agency.

In practice, this manual handoff breaks in four ways:
1. **Missed ripple effects**: A pack-weight or ingredient change hits multiple panels (front net weight, back servings-per-pack, ingredient declaration, front claims, and allergen warnings).
2. **Silent contradictions**: Emails sometimes cite outdated values (e.g., calling a `400g` pack `450g`) or request claims (`100% PLANT-BASED`) that conflict with existing artwork (`MAY CONTAIN: MILK`).
3. **Unstated gaps**: Designers still need inputs that cannot be derived from the email (such as recalculated nutrition values for a new recipe).
4. **Accidental edits**: Without an explicit "Do NOT change" list, agencies risk altering locked compliance marks, certifications, or brand assets.

---

## Approach

Instead of a single opaque prompt, **Artwork Brief Assistant** decomposes the workflow into a **4-stage Zod-validated LLM pipeline** paired with a **3-step human-in-the-loop UI**:

1. **Verbatim Multimodal Extraction (`/api/extract-artwork`)**: Inventories every visible text and visual element across all pack panels (`ArtworkElement[]`) without paraphrasing or inventing missing text, lowering `confidence` when copy is small or blurry.
2. **Literal Email Parsing (`/api/extract-changes`)**: Extracts explicit change requests (`RequestedChange[]`) with verbatim `email_quote` evidence and explicit action types (`replace`, `remove`, `leave_blank`, `add`) — without guessing downstream effects yet.
3. **Step-by-Step Impact Analysis (`/api/analyze`)**: Cross-references `ArtworkElement[]` and `RequestedChange[]` to map all affected elements, surface **implied** downstream changes (`source="implied"`), flag **conflicts** (`Conflict[]`), flag **missing info** (`MissingInfo[]`), and lock untouched elements (`DoNotChange[]`).
4. **Interactive Resolution & Finalization (`/api/finalize` + Step 3 Review)**: Lets the brand manager answer conflicts and missing-info questions (re-running `/api/finalize` as `source="user_answer"`), then review every brief row with **Accept / inline Edit / Reject**, **Confidence** + **"needs human check"** flags (`< 0.7`), **"How this was derived"** evidence tooltips, artwork bounding-box hover highlighting, and **CSV / Printable PDF** export.

Every Gemini call requests structured JSON via `z.toJSONSchema()`, validates at runtime with **Zod**, and automatically **retries once** with validation feedback if parsing or schema validation fails.

---

## Architecture Diagram

```mermaid
flowchart TD
    UI["Brand Manager UI (3-Step Wizard)"] -->|"1a. Multipart image"| S1["POST /api/extract-artwork"]
    UI -->|"1b. Product team email"| S2["POST /api/extract-changes"]

    S1 -->|"Gemini Multimodal + Zod (1 retry)"| E1["ArtworkElement[]"]
    S2 -->|"Gemini Text + Zod (1 retry)"| E2["RequestedChange[]"]

    E1 --> S3["POST /api/analyze"]
    E2 --> S3

    S3 -->|"Step-by-step reasoning + Zod (1 retry)"| A1["AnalyzedChange[] + Conflict[] + MissingInfo[] + DoNotChange[]"]
    A1 -->|"Step 2: Questions for you"| Q1["Brand Manager Answers (user_answers)"]

    A1 --> S4["POST /api/finalize"]
    Q1 --> S4
    S4 -->|"Zod BriefSchema"| B1["Brief: rows + do_not_change"]

    B1 -->|"Step 3: Accept / Edit / Reject + BBox Hover"| EXP["Finalize -> Export CSV & Printable PDF"]
```

---

## AI / Tech Used

- **Framework**: Next.js 16 (App Router, TypeScript) & React 19
- **Styling**: Tailwind CSS v4 (with `@media print` rules for landscape PDF export)
- **AI / LLM**: Google Gemini API via `@google/genai`, configured via `GEMINI_API_KEY` and `GEMINI_MODEL`, using `responseMimeType: "application/json"` and `responseJsonSchema`
- **Validation & Contracts**: Zod v4 (`lib/schemas.ts` for runtime validation + `z.toJSONSchema()`; `lib/types.ts` for `z.infer` TypeScript types)
- **Centralized Prompts**: `lib/prompts.ts`
- **Sample Assets**: Bundled multi-panel granola pouch artwork (`samples/granola-pack-sample.png`) and product-team email (`samples/email.txt`)

---

## How to Run

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Configure Gemini environment variables**:
   ```bash
   cp .env.example .env.local
   ```
   Edit `.env.local`:
   ```env
   GEMINI_API_KEY=your_gemini_api_key_here
   GEMINI_MODEL=gemini-2.5-flash
   ```

3. **Start the development server**:
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

4. **Optional checks & CLI test**:
   ```bash
   npx tsc --noEmit
   npm run lint
   npm run build

   # With `npm run dev` running in another terminal:
   npm run test:extract-artwork
   ```

---

## Demo Script (Under 2 Minutes)

1. **0:00–0:20 — Load Sample & Run Pipeline (Step 1)**:
   - Open `http://localhost:3000` and click **Load sample**. Point out the multi-panel Suncrest Oats granola pack (`front`, `side gusset`, `back`) and the product-team email requesting a `350g` downsize, honey-to-maple swap, `100% PLANT-BASED` badge, Non-GMO badge removal, and blank barcode area.
   - Click **Extract & Analyze →** and highlight the live per-step loading cards (`1. Extract Artwork`, `2. Extract Changes`, `3. Analyze Impact`).
2. **0:20–0:55 — Triage Questions & Re-run `/api/finalize` (Step 2)**:
   - Briefly show the verbatim extracted email changes (`replace`, `add`, `remove`, `leave_blank`).
   - Focus on **Questions for you**: point out the detected **Conflict** (email says `450g` vs. artwork showing `400g (14.1 oz)`, plus plant-based vs. milk/allergen check) and **Missing Info** (recalculated nutrition values for the maple reformulation).
   - Pick an option button or type answers, then click **Apply Answers & Re-run /api/finalize** to show answers recorded as `source="user_answer"`. Click **Continue to Review Table →**.
3. **0:55–1:45 — Review Brief, Trust Signals & Export (Step 3)**:
   - Hover a row to highlight its region on the **Artwork Reference** image (when bounding-box coordinates are present).
   - Point out the **Confidence** badge, **"needs human check"** flag on rows `< 0.7`, **Implied** tags, and the **"How this was derived"** tooltip showing the underlying email quote or artwork text.
   - Click **Accept**, **Edit** (inline), or **Reject** across all rows to unlock the **Finalize** button, click **Finalize**, and trigger **Export CSV** and **Print / Save PDF** alongside the **Do NOT change** list.
