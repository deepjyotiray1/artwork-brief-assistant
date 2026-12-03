"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { DEMO_ACTIVITIES, DEMO_PROJECTS } from "@/lib/demo-data";
import type {
  ActivityEntry,
  CreateProjectInput,
  RevisionProject,
} from "@/lib/projects";

const STORAGE_KEY_PROJECTS = "packchange_ai_projects_v1";
const STORAGE_KEY_ACTIVITIES = "packchange_ai_activities_v1";

interface PersistedSnapshot {
  projects: RevisionProject[];
  activities: ActivityEntry[];
  isHydrated: boolean;
}

const SERVER_SNAPSHOT: PersistedSnapshot = {
  projects: DEMO_PROJECTS,
  activities: DEMO_ACTIVITIES,
  isHydrated: false,
};

let clientSnapshot: PersistedSnapshot | null = null;
const listeners = new Set<() => void>();

function readFromStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed as T;
    }
  } catch {
    // Ignore corrupt or restricted localStorage and fall back to demo data.
  }
  return fallback;
}

function getClientSnapshot(): PersistedSnapshot {
  if (!clientSnapshot) {
    clientSnapshot = {
      projects: readFromStorage<RevisionProject[]>(
        STORAGE_KEY_PROJECTS,
        DEMO_PROJECTS,
      ),
      activities: readFromStorage<ActivityEntry[]>(
        STORAGE_KEY_ACTIVITIES,
        DEMO_ACTIVITIES,
      ),
      isHydrated: true,
    };
  }
  return clientSnapshot;
}

function getServerSnapshot(): PersistedSnapshot {
  return SERVER_SNAPSHOT;
}

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

function subscribeToStore(listener: () => void): () => void {
  listeners.add(listener);
  const handleStorage = (event: StorageEvent) => {
    if (
      event.key === STORAGE_KEY_PROJECTS ||
      event.key === STORAGE_KEY_ACTIVITIES ||
      event.key === null
    ) {
      clientSnapshot = null;
      emitChange();
    }
  };
  window.addEventListener("storage", handleStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", handleStorage);
  };
}

function writeSnapshot(
  projects: RevisionProject[],
  activities: ActivityEntry[],
) {
  clientSnapshot = { projects, activities, isHydrated: true };
  try {
    window.localStorage.setItem(STORAGE_KEY_PROJECTS, JSON.stringify(projects));
    window.localStorage.setItem(
      STORAGE_KEY_ACTIVITIES,
      JSON.stringify(activities),
    );
  } catch {
    // Ignore storage quota errors in ephemeral demo mode.
  }
  emitChange();
}

interface ProjectsContextValue {
  projects: RevisionProject[];
  activities: ActivityEntry[];
  isHydrated: boolean;
  isCreateModalOpen: boolean;
  openCreateModal: () => void;
  closeCreateModal: () => void;
  createProject: (input: CreateProjectInput) => RevisionProject;
  getProjectById: (id: string) => RevisionProject | undefined;
  setProjectCompletedStageCount: (id: string, count: number) => void;
  resetDemoData: () => void;
}

const ProjectsContext = createContext<ProjectsContextValue | null>(null);

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
}

function buildProjectId(name: string, sku: string): string {
  const base = slugify(sku || name) || "revision";
  const suffix = Math.random().toString(36).slice(2, 6);
  return `proj-${base}-${suffix}`;
}

export function ProjectsProvider({ children }: { children: ReactNode }) {
  const snapshot = useSyncExternalStore(
    subscribeToStore,
    getClientSnapshot,
    getServerSnapshot,
  );
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  const createProject = useCallback(
    (input: CreateProjectInput): RevisionProject => {
      const current = getClientSnapshot();
      const nowIso = new Date().toISOString();
      const newProject: RevisionProject = {
        id: buildProjectId(input.name, input.sku),
        name: input.name.trim(),
        productName: input.productName.trim(),
        sku: input.sku.trim().toUpperCase(),
        category: input.category.trim(),
        targetMarket: input.targetMarket.trim(),
        description: input.description.trim(),
        currentVersion: "v1.0",
        status: "Draft",
        createdAt: nowIso,
        lastUpdated: "Just now",
        completedStageCount: 1,
        isDemo: false,
      };

      const newActivity: ActivityEntry = {
        id: `act-${Date.now()}`,
        title: "New project created",
        detail: `${newProject.productName} (${newProject.sku}) initialized for ${newProject.targetMarket}`,
        timestamp: "Just now",
        type: "created",
        projectId: newProject.id,
      };

      writeSnapshot(
        [newProject, ...current.projects],
        [newActivity, ...current.activities].slice(0, 8),
      );

      return newProject;
    },
    [],
  );

  const getProjectById = useCallback(
    (id: string) =>
      snapshot.projects.find((project) => project.id === id),
    [snapshot.projects],
  );

  const setProjectCompletedStageCount = useCallback(
    (id: string, count: number) => {
      const current = getClientSnapshot();
      const target = current.projects.find((p) => p.id === id);
      if (!target || target.completedStageCount === count) return;
      const updated = current.projects.map((p) =>
        p.id === id ? { ...p, completedStageCount: count } : p,
      );
      writeSnapshot(updated, current.activities);
    },
    [],
  );

  const resetDemoData = useCallback(() => {
    clientSnapshot = {
      projects: DEMO_PROJECTS,
      activities: DEMO_ACTIVITIES,
      isHydrated: true,
    };
    try {
      window.localStorage.removeItem(STORAGE_KEY_PROJECTS);
      window.localStorage.removeItem(STORAGE_KEY_ACTIVITIES);
    } catch {
      // Ignore storage access errors.
    }
    emitChange();
  }, []);

  const openCreateModal = useCallback(() => setIsCreateModalOpen(true), []);
  const closeCreateModal = useCallback(() => setIsCreateModalOpen(false), []);

  const value = useMemo<ProjectsContextValue>(
    () => ({
      projects: snapshot.projects,
      activities: snapshot.activities,
      isHydrated: snapshot.isHydrated,
      isCreateModalOpen,
      openCreateModal,
      closeCreateModal,
      createProject,
      getProjectById,
      setProjectCompletedStageCount,
      resetDemoData,
    }),
    [
      snapshot.projects,
      snapshot.activities,
      snapshot.isHydrated,
      isCreateModalOpen,
      openCreateModal,
      closeCreateModal,
      createProject,
      getProjectById,
      setProjectCompletedStageCount,
      resetDemoData,
    ],
  );

  return (
    <ProjectsContext.Provider value={value}>
      {children}
    </ProjectsContext.Provider>
  );
}

export function useProjects(): ProjectsContextValue {
  const ctx = useContext(ProjectsContext);
  if (!ctx) {
    throw new Error("useProjects must be used inside a ProjectsProvider.");
  }
  return ctx;
}
