export type ProjectStatus =
  | "In Progress"
  | "Awaiting Approval"
  | "Completed"
  | "Draft";

export type WorkflowStageId =
  | "project-setup"
  | "file-upload"
  | "ai-analysis"
  | "change-impact"
  | "revision-brief"
  | "artwork-editing"
  | "verification"
  | "export";

export interface WorkflowStageDefinition {
  id: WorkflowStageId;
  stepNumber: number;
  label: string;
  description: string;
}

export interface RevisionProject {
  id: string;
  name: string;
  productName: string;
  sku: string;
  category: string;
  targetMarket: string;
  description: string;
  currentVersion: string;
  status: ProjectStatus;
  createdAt: string;
  lastUpdated: string;
  /** Number of completed workflow stages starting from 1 (Project Setup). */
  completedStageCount: number;
  isDemo?: boolean;
}

export interface CreateProjectInput {
  name: string;
  productName: string;
  sku: string;
  category: string;
  targetMarket: string;
  description: string;
}

export interface ActivityEntry {
  id: string;
  title: string;
  detail: string;
  timestamp: string;
  type: "created" | "uploaded" | "analyzed" | "approved";
  projectId?: string;
}

export const WORKFLOW_STAGES: WorkflowStageDefinition[] = [
  {
    id: "project-setup",
    stepNumber: 1,
    label: "Project Setup",
    description: "SKU metadata, market rules, and revision scope",
  },
  {
    id: "file-upload",
    stepNumber: 2,
    label: "File Upload",
    description: "Original PDF artwork, specs, and change request",
  },
  {
    id: "ai-analysis",
    stepNumber: 3,
    label: "AI Analysis",
    description: "Extract pack text, coordinates, and requested edits",
  },
  {
    id: "change-impact",
    stepNumber: 4,
    label: "Change Impact",
    description: "Detect implied ripples, conflicts, and gaps",
  },
  {
    id: "revision-brief",
    stepNumber: 5,
    label: "Revision Brief",
    description: "Human review, sign-off, and Do Not Change locks",
  },
  {
    id: "artwork-editing",
    stepNumber: 6,
    label: "Artwork Editing",
    description: "Automated updates to supported PDF text objects",
  },
  {
    id: "verification",
    stepNumber: 7,
    label: "Verification",
    description: "Visual diff and locked-element integrity check",
  },
  {
    id: "export",
    stepNumber: 8,
    label: "Export",
    description: "Production-ready PDF and revision audit package",
  },
];

export const PRODUCT_CATEGORIES = [
  "Breakfast & Cereal",
  "Snacks & Confectionery",
  "Beverages",
  "Dairy & Plant-Based",
  "Condiments & Sauces",
  "Personal Care",
  "Household & Cleaning",
  "Other CPG",
] as const;

export const TARGET_MARKETS = [
  "United States (US)",
  "European Union (EU)",
  "United Kingdom (UK)",
  "Canada (CA)",
  "Australia & New Zealand (ANZ)",
  "Global / Multi-Market",
] as const;
