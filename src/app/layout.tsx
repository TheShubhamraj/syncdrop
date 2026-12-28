import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "SyncDrop — Share in sync",
  description: "Temporary collaborative rooms for text, code, images and PDFs.",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
