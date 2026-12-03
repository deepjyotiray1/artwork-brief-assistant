"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  BellIcon,
  ChevronRightIcon,
  MenuIcon,
  PlusIcon,
  SearchIcon,
} from "@/components/icons";
import { useProjects } from "@/lib/projects-store";

interface RouteMeta {
  title: string;
  breadcrumbs: { label: string; href?: string }[];
}

function getRouteMeta(
  pathname: string,
  projectName?: string,
): RouteMeta {
  if (pathname === "/") {
    return {
      title: "Overview",
      breadcrumbs: [{ label: "Workspace" }, { label: "Overview" }],
    };
  }
  if (pathname === "/projects") {
    return {
      title: "All Projects",
      breadcrumbs: [
        { label: "Workspace", href: "/" },
        { label: "All Projects" },
      ],
    };
  }
  if (pathname === "/projects/new") {
    return {
      title: "New Revision",
      breadcrumbs: [
        { label: "Workspace", href: "/" },
        { label: "Projects", href: "/projects" },
        { label: "New Revision" },
      ],
    };
  }
  if (
    pathname.startsWith("/projects/") &&
    pathname.endsWith("/verification")
  ) {
    const projectId = pathname.split("/")[2];
    return {
      title: "Quality Verification",
      breadcrumbs: [
        { label: "Workspace", href: "/" },
        { label: "All Projects", href: "/projects" },
        {
          label: projectName ?? "Project Workspace",
          href: projectId ? `/projects/${projectId}` : "/projects",
        },
        { label: "Quality Verification" },
      ],
    };
  }
  if (
    pathname.startsWith("/projects/") &&
    pathname.endsWith("/artwork-editing")
  ) {
    const projectId = pathname.split("/")[2];
    return {
      title: "Artwork Editing",
      breadcrumbs: [
        { label: "Workspace", href: "/" },
        { label: "All Projects", href: "/projects" },
        {
          label: projectName ?? "Project Workspace",
          href: projectId ? `/projects/${projectId}` : "/projects",
        },
        { label: "Artwork Editing" },
      ],
    };
  }
  if (
    pathname.startsWith("/projects/") &&
    pathname.endsWith("/revision-brief")
  ) {
    const projectId = pathname.split("/")[2];
    return {
      title: "Revision Brief",
      breadcrumbs: [
        { label: "Workspace", href: "/" },
        { label: "All Projects", href: "/projects" },
        {
          label: projectName ?? "Project Workspace",
          href: projectId ? `/projects/${projectId}` : "/projects",
        },
        { label: "Revision Brief" },
      ],
    };
  }
  if (pathname.startsWith("/projects/") && pathname.endsWith("/clarifications")) {
    const projectId = pathname.split("/")[2];
    return {
      title: "Clarifications",
      breadcrumbs: [
        { label: "Workspace", href: "/" },
        { label: "All Projects", href: "/projects" },
        {
          label: projectName ?? "Project Workspace",
          href: projectId ? `/projects/${projectId}` : "/projects",
        },
        { label: "Clarifications" },
      ],
    };
  }
  if (pathname.startsWith("/projects/") && pathname.endsWith("/change-impact")) {
    const projectId = pathname.split("/")[2];
    return {
      title: "Change Impact Analysis",
      breadcrumbs: [
        { label: "Workspace", href: "/" },
        { label: "All Projects", href: "/projects" },
        {
          label: projectName ?? "Project Workspace",
          href: projectId ? `/projects/${projectId}` : "/projects",
        },
        { label: "Change Impact" },
      ],
    };
  }
  if (pathname.startsWith("/projects/") && pathname.endsWith("/artwork")) {
    const projectId = pathname.split("/")[2];
    return {
      title: "Artwork Inspection",
      breadcrumbs: [
        { label: "Workspace", href: "/" },
        { label: "All Projects", href: "/projects" },
        {
          label: projectName ?? "Project Workspace",
          href: projectId ? `/projects/${projectId}` : "/projects",
        },
        { label: "Artwork Inspection" },
      ],
    };
  }
  if (pathname.startsWith("/projects/")) {
    return {
      title: projectName ?? "Project Workspace",
      breadcrumbs: [
        { label: "Workspace", href: "/" },
        { label: "All Projects", href: "/projects" },
        { label: projectName ?? "Project Workspace" },
      ],
    };
  }
  if (pathname === "/intelligence/artwork-analysis") {
    return {
      title: "Artwork Analysis",
      breadcrumbs: [
        { label: "Intelligence" },
        { label: "Artwork Analysis" },
      ],
    };
  }
  if (pathname === "/intelligence/change-impact") {
    return {
      title: "Change Impact",
      breadcrumbs: [{ label: "Intelligence" }, { label: "Change Impact" }],
    };
  }
  if (pathname === "/intelligence/clarifications") {
    return {
      title: "Clarifications",
      breadcrumbs: [{ label: "Intelligence" }, { label: "Clarifications" }],
    };
  }
  if (pathname === "/intelligence/revision-briefs") {
    return {
      title: "Revision Briefs",
      breadcrumbs: [{ label: "Intelligence" }, { label: "Revision Briefs" }],
    };
  }
  if (pathname === "/intelligence/artwork-editing") {
    return {
      title: "Artwork Editing",
      breadcrumbs: [{ label: "Intelligence" }, { label: "Artwork Editing" }],
    };
  }
  if (pathname === "/quality/verification") {
    return {
      title: "Verification",
      breadcrumbs: [{ label: "Quality" }, { label: "Verification" }],
    };
  }
  if (pathname === "/quality/revision-history") {
    return {
      title: "Revision History",
      breadcrumbs: [{ label: "Quality" }, { label: "Revision History" }],
    };
  }
  if (pathname === "/settings") {
    return {
      title: "Settings",
      breadcrumbs: [{ label: "Settings" }],
    };
  }
  if (pathname === "/brief-assistant") {
    return {
      title: "AI Brief Prototype",
      breadcrumbs: [
        { label: "Intelligence", href: "/intelligence/revision-briefs" },
        { label: "AI Brief Prototype" },
      ],
    };
  }
  return {
    title: "PackChange AI",
    breadcrumbs: [{ label: "Workspace", href: "/" }],
  };
}

interface AppTopbarProps {
  onOpenMobileMenu: () => void;
}

export function AppTopbar({ onOpenMobileMenu }: AppTopbarProps) {
  const pathname = usePathname();
  const { getProjectById, openCreateModal } = useProjects();
  const [searchValue, setSearchValue] = useState("");
  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);

  const projectIdMatch = pathname.startsWith("/projects/")
    ? pathname.split("/")[2]
    : undefined;
  const activeProject =
    projectIdMatch && projectIdMatch !== "new"
      ? getProjectById(projectIdMatch)
      : undefined;

  const meta = getRouteMeta(pathname, activeProject?.productName);

  return (
    <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-xs sm:px-6 print:hidden">
      {/* Left: mobile trigger + breadcrumb & title */}
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 hover:text-slate-900 lg:hidden"
        >
          <MenuIcon className="h-4 w-4" />
        </button>

        <div className="min-w-0">
          <nav
            aria-label="Breadcrumb"
            className="hidden items-center gap-1 text-[11px] font-medium text-slate-500 sm:flex"
          >
            {meta.breadcrumbs.map((crumb, index) => (
              <span key={`${crumb.label}-${index}`} className="flex items-center gap-1">
                {index > 0 && (
                  <ChevronRightIcon className="h-3 w-3 text-slate-400" />
                )}
                {crumb.href ? (
                  <Link
                    href={crumb.href}
                    className="transition-colors hover:text-slate-900"
                  >
                    {crumb.label}
                  </Link>
                ) : (
                  <span className="truncate text-slate-600">{crumb.label}</span>
                )}
              </span>
            ))}
          </nav>
          <h1 className="truncate text-base font-semibold tracking-tight text-slate-900 sm:text-lg">
            {meta.title}
          </h1>
        </div>
      </div>

      {/* Right: visual search, notifications, profile, New Revision CTA */}
      <div className="flex items-center gap-2.5 sm:gap-3">
        {/* Visual-only search bar */}
        <div className="relative hidden md:block">
          <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchValue}
            onChange={(e) => setSearchValue(e.target.value)}
            placeholder="Search projects, SKUs..."
            aria-label="Search projects and SKUs (visual preview)"
            className="h-9 w-56 rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-10 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none lg:w-64"
          />
          <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
            ⌘K
          </kbd>
        </div>

        {/* Notifications button */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setShowNotifications((prev) => !prev);
              setShowProfileMenu(false);
            }}
            aria-label="Notifications"
            className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
          >
            <BellIcon className="h-4 w-4" />
            <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-indigo-600" />
          </button>

          {showNotifications && (
            <div className="absolute right-0 mt-2 w-72 rounded-xl border border-slate-200 bg-white p-3 shadow-lg">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <span className="text-xs font-semibold text-slate-900">
                  Notifications
                </span>
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                  Demo
                </span>
              </div>
              <ul className="mt-2 space-y-2 text-xs text-slate-600">
                <li className="rounded-lg bg-slate-50 p-2">
                  <p className="font-medium text-slate-900">
                    Velvet Oat Barista Blend
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Revision brief queued for regulatory sign-off.
                  </p>
                </li>
                <li className="rounded-lg bg-slate-50 p-2">
                  <p className="font-medium text-slate-900">
                    Berry Crunch Granola
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Project workspace ready for asset upload.
                  </p>
                </li>
              </ul>
            </div>
          )}
        </div>

        {/* User Profile Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setShowProfileMenu((prev) => !prev);
              setShowNotifications(false);
            }}
            aria-label="User profile menu"
            className="flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-2 text-left transition hover:bg-slate-50"
          >
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-indigo-600 text-[11px] font-semibold text-white">
              BM
            </span>
            <span className="hidden text-xs font-medium text-slate-700 xl:inline">
              Brand Ops
            </span>
          </button>

          {showProfileMenu && (
            <div className="absolute right-0 mt-2 w-56 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
              <div className="border-b border-slate-100 px-2.5 py-2">
                <p className="text-xs font-semibold text-slate-900">
                  Suncrest Brand Ops
                </p>
                <p className="text-[11px] text-slate-500">
                  Demo Packaging Workspace
                </p>
              </div>
              <div className="mt-1 space-y-0.5">
                <Link
                  href="/projects"
                  onClick={() => setShowProfileMenu(false)}
                  className="block rounded-md px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-50"
                >
                  All Projects
                </Link>
                <Link
                  href="/settings"
                  onClick={() => setShowProfileMenu(false)}
                  className="block rounded-md px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-50"
                >
                  Workspace Settings
                </Link>
              </div>
            </div>
          )}
        </div>

        {/* New Revision button */}
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-slate-800"
        >
          <PlusIcon className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">New Revision</span>
          <span className="sm:hidden">New</span>
        </button>
      </div>
    </header>
  );
}
