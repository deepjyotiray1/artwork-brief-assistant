import type { Metadata } from "next";
import { AppShell } from "@/components/AppShell";
import { ProjectsProvider } from "@/lib/projects-store";
import "./globals.css";

export const metadata: Metadata = {
  title: "PackChange AI — Packaging Revision Intelligence",
  description:
    "Enterprise packaging artwork revision platform transforming product change requests into verified, production-ready artwork updates.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full bg-slate-50 font-sans text-slate-900">
        <ProjectsProvider>
          <AppShell>{children}</AppShell>
        </ProjectsProvider>
      </body>
    </html>
  );
}
