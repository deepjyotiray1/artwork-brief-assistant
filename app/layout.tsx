import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Artwork Brief Assistant",
  description:
    "AI packaging revision assistant turning granola pack artwork and product team emails into an agency-ready brief.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col font-sans">{children}</body>
    </html>
  );
}
