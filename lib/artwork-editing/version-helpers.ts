import type { ArtworkEditSourceFingerprint } from "@/lib/artwork-editing-types";
import type { RevisionBriefSourceFingerprint } from "@/lib/revision-brief-types";

export function computeNextArtworkVersionLabel(
  baseVersionLabel: string | undefined,
  existingRevisionCount: number,
): string {
  const clean = (baseVersionLabel ?? "v1.0").trim();
  const match = clean.match(/^v?(\d+)\.(\d+)$/i);
  if (match) {
    const major = Number.parseInt(match[1], 10);
    const minor = Number.parseInt(match[2], 10);
    return `v${major}.${minor + existingRevisionCount + 1}`;
  }
  return `v1.${existingRevisionCount + 1}`;
}

export function editFingerprintsMatch(
  a: ArtworkEditSourceFingerprint | null | undefined,
  b: ArtworkEditSourceFingerprint | null | undefined,
): boolean {
  if (!a || !b) return false;
  return (
    a.artworkAssetId === b.artworkAssetId &&
    a.artworkUploadedAt === b.artworkUploadedAt &&
    a.revisionId === b.revisionId &&
    a.revisionVersionLabel === b.revisionVersionLabel &&
    a.approvedAt === b.approvedAt &&
    a.artworkAnalysisId === b.artworkAnalysisId
  );
}

export function buildRevisionBriefFingerprintForWorkspace(params: {
  artworkAnalysisId: string;
  changeImpactId: string;
  changeImpactAnalyzedAt: string;
  clarificationsId: string | null;
  clarificationAnsweredCount: number;
  clarificationUnresolvedCount: number;
}): RevisionBriefSourceFingerprint {
  return {
    artworkAnalysisId: params.artworkAnalysisId,
    changeImpactId: params.changeImpactId,
    changeImpactAnalyzedAt: params.changeImpactAnalyzedAt,
    clarificationsId: params.clarificationsId,
    clarificationAnsweredCount: params.clarificationAnsweredCount,
    clarificationUnresolvedCount: params.clarificationUnresolvedCount,
  };
}
