"use client";

import { Suspense, useState, type ReactNode } from "react";
import { AppSidebar } from "@/components/AppSidebar";
import { AppTopbar } from "@/components/AppTopbar";
import { CreateProjectModal } from "@/components/CreateProjectModal";

function SidebarFallback() {
  return (
    <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white lg:block print:hidden">
      <div className="h-16 border-b border-slate-200 px-5" />
    </aside>
  );
}

function TopbarFallback() {
  return (
    <header className="sticky top-0 z-20 h-16 shrink-0 border-b border-slate-200 bg-white/95 px-4 sm:px-6 print:hidden" />
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 print:block print:bg-white">
      <Suspense fallback={<SidebarFallback />}>
        <AppSidebar
          isMobileOpen={isMobileMenuOpen}
          onCloseMobile={() => setIsMobileMenuOpen(false)}
        />
      </Suspense>

      <div className="flex min-w-0 flex-1 flex-col">
        <Suspense fallback={<TopbarFallback />}>
          <AppTopbar onOpenMobileMenu={() => setIsMobileMenuOpen(true)} />
        </Suspense>
        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 print:p-0">
          <div className="mx-auto max-w-7xl print:max-w-none">{children}</div>
        </main>
      </div>

      <CreateProjectModal />
    </div>
  );
}
