import type { EditableAiEditOperation } from "@/lib/editable-artwork-schemas";
import type {
  EditableArtworkDocument,
  EditableTextElement,
} from "@/lib/editable-artwork-types";
import { applyTextReplacementWithPreservation } from "@/lib/editable-artwork/design-preservation";
import type { StoredRevisionBrief } from "@/lib/revision-brief-types";

export interface PlannedEditableAiExecution {
  operations: EditableAiEditOperation[];
  modelUsed: string | null;
  usedFallbackMatcher: boolean;
}

export interface AppliedEditableAiSummary {
  updatedDoc: EditableArtworkDocument;
  appliedCount: number;
  confirmationRequiredOps: EditableAiEditOperation[];
  warnings: string[];
}

function buildDeterministicFallbackOps(
  doc: EditableArtworkDocument,
  brief: StoredRevisionBrief,
): EditableAiEditOperation[] {
  const approved = brief.instructions.filter(
    (i) => i.item_status === "approved" && !i.is_blocked_or_unresolved,
  );
  const allElements = doc.pages.flatMap((p) => p.elements);

  return approved.map((inst) => {
    const matchByM3 = inst.element_id
      ? allElements.find(
          (e) =>
            e.sourceRef?.module3ElementId === inst.element_id ||
            e.id === inst.element_id,
        )
      : undefined;

    const matchByText =
      !matchByM3 && inst.current_content.trim()
        ? allElements.find(
            (e) =>
              e.type === "text" &&
              e.content
                .toLowerCase()
                .includes(inst.current_content.trim().toLowerCase().slice(0, 24)),
          )
        : undefined;

    const target = matchByM3 ?? matchByText;
    if (!target) {
      return {
        instructionId: inst.id,
        targetElementId: null,
        operation: "require_user_confirmation",
        newContent: inst.proposed_content,
        preserveOriginalStyle: true,
        confidence: 0.4,
        rationale:
          "No exact matching editable element ID found automatically; select target layer manually.",
        requiresConfirmation: true,
      };
    }

    if (target.type !== "text") {
      return {
        instructionId: inst.id,
        targetElementId: target.id,
        operation: "replace_image",
        newContent: inst.proposed_content,
        preserveOriginalStyle: true,
        confidence: 0.8,
        rationale: `Matched non-text element "${target.name}".`,
        requiresConfirmation: true,
      };
    }

    return {
      instructionId: inst.id,
      targetElementId: target.id,
      operation: "replace_text",
      newContent: inst.proposed_content,
      preserveOriginalStyle: true,
      confidence: 0.88,
      rationale: `Matched element "${target.name}" via Module 3 reference/content.`,
      requiresConfirmation: false,
    };
  });
}

export async function generateEditableArtworkAiPlan(params: {
  doc: EditableArtworkDocument;
  brief: StoredRevisionBrief;
  signal?: AbortSignal;
}): Promise<PlannedEditableAiExecution> {
  const { doc, brief, signal } = params;
  const approvedInstructions = brief.instructions.filter(
    (i) => i.item_status === "approved" && !i.is_blocked_or_unresolved,
  );

  if (approvedInstructions.length === 0) {
    return {
      operations: [],
      modelUsed: null,
      usedFallbackMatcher: false,
    };
  }

  const flatElements = doc.pages.flatMap((page) =>
    page.elements
      .filter((el) => el.type !== "background")
      .map((el) => ({
        id: el.id,
        name: el.name,
        type: el.type,
        pageNumber: page.pageNumber,
        content: el.type === "text" ? el.content : undefined,
        fontFamily: el.type === "text" ? el.fontFamily : undefined,
        fontSizePt: el.type === "text" ? el.fontSizePt : undefined,
        textColor: el.type === "text" ? el.textColor : undefined,
        module3Category: el.sourceRef?.category,
        module3PanelName: el.sourceRef?.panelName,
        x: el.x,
        y: el.y,
        width: el.width,
        height: el.height,
        locked: el.locked,
      })),
  );

  try {
    const resp = await fetch("/api/artwork-editing/editable-plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body: JSON.stringify({
        projectId: doc.projectId,
        sku: doc.sku,
        revisionVersionLabel: brief.versionLabel,
        artworkElements: flatElements,
        approvedInstructions: approvedInstructions.map((i) => ({
          instructionId: i.id,
          elementId: i.element_id,
          elementName: i.element_name,
          artworkPanel: i.artwork_panel,
          currentContent: i.current_content,
          proposedContent: i.proposed_content,
          exactAction: i.exact_action,
          changeCategory: i.change_category,
        })),
      }),
    });

    if (resp.ok) {
      const json = (await resp.json()) as {
        ok: boolean;
        data?: { operations: EditableAiEditOperation[]; modelUsed: string };
      };
      if (json.ok && json.data) {
        return {
          operations: json.data.operations,
          modelUsed: json.data.modelUsed,
          usedFallbackMatcher: false,
        };
      }
    }
  } catch (err) {
    if ((err as { name?: string })?.name === "AbortError") throw err;
  }

  return {
    operations: buildDeterministicFallbackOps(doc, brief),
    modelUsed: null,
    usedFallbackMatcher: true,
  };
}

/**
 * Deterministically executes approved AI operations onto the EditableArtworkDocument
 * using the Original Design Preservation Engine. Operations requiring confirmation
 * or missing a confident target element ID are returned separately for user review.
 */
export function applyEditableAiOperations(params: {
  doc: EditableArtworkDocument;
  operations: EditableAiEditOperation[];
  forceIncludeIds?: Set<string>;
}): AppliedEditableAiSummary {
  const { doc, operations, forceIncludeIds } = params;
  let nextDoc = doc;
  let appliedCount = 0;
  const confirmationRequiredOps: EditableAiEditOperation[] = [];
  const warnings: string[] = [];
  const touchedIds: string[] = [];

  for (const op of operations) {
    const shouldForce = forceIncludeIds?.has(op.instructionId) ?? false;
    if (
      !shouldForce &&
      (op.requiresConfirmation ||
        !op.targetElementId ||
        op.operation === "require_user_confirmation" ||
        op.operation === "manual_design_required")
    ) {
      confirmationRequiredOps.push(op);
      continue;
    }

    if (!op.targetElementId) {
      confirmationRequiredOps.push(op);
      continue;
    }

    let foundOnPage = false;
    nextDoc = {
      ...nextDoc,
      updatedAt: new Date().toISOString(),
      pages: nextDoc.pages.map((page) => {
        const target = page.elements.find((e) => e.id === op.targetElementId);
        if (!target) return page;
        foundOnPage = true;

        if (target.locked) {
          warnings.push(
            `Skipped "${target.name}" (${target.id}) for ${op.instructionId}: element is locked.`,
          );
          confirmationRequiredOps.push({
            ...op,
            requiresConfirmation: true,
          });
          return page;
        }

        if (
          target.type === "text" &&
          (op.operation === "replace_text" || op.operation === "clear_text")
        ) {
          const nextText =
            op.operation === "clear_text" ? "" : (op.newContent ?? target.content);
          const preserved = applyTextReplacementWithPreservation({
            element: target as EditableTextElement,
            newContent: nextText,
            page,
            brandFonts: nextDoc.brandFonts,
            preserveOriginalStyle: op.preserveOriginalStyle,
            linkedInstructionId: op.instructionId,
            modifiedByAi: true,
          });
          appliedCount += 1;
          touchedIds.push(target.id);
          warnings.push(...preserved.warnings);
          return {
            ...page,
            elements: page.elements.map((e) =>
              e.id === target.id ? preserved.updatedElement : e,
            ),
          };
        }

        confirmationRequiredOps.push({
          ...op,
          requiresConfirmation: true,
        });
        return page;
      }),
    };

    if (!foundOnPage) {
      confirmationRequiredOps.push(op);
    }
  }

  if (appliedCount > 0) {
    nextDoc = {
      ...nextDoc,
      revisionHistory: [
        {
          timestamp: new Date().toISOString(),
          actor: "Gemini AI + Design Preservation Engine",
          action: "ai_revision_applied",
          summary: `Applied ${appliedCount} approved revision instruction(s) while preserving original styles.`,
          affectedElementIds: touchedIds,
        },
        ...nextDoc.revisionHistory,
      ],
    };
  }

  return {
    updatedDoc: nextDoc,
    appliedCount,
    confirmationRequiredOps,
    warnings: Array.from(new Set(warnings)),
  };
}
