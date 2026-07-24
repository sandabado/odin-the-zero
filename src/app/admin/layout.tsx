import type { Metadata } from "next";
import { requireAuth } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Root Admin · ØDIN",
  description: "Private Whole Body system administration.",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function ObserverAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireAuth();
  return children;
}
