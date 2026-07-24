import type { Metadata } from "next";
import { PortalLayout } from "@/components/shared/PortalLayout";
import "./design-system.css";
import "./observer-source.css";
import "./observer.css";

export const metadata: Metadata = {
  title: "ØDIN Observer OS",
  description: "Enter your birth coordinates and see your Whole Body.",
};

export default function ObserverLayout({ children }: { children: React.ReactNode }) {
  return <PortalLayout>{children}</PortalLayout>;
}
