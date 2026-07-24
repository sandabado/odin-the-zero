import type { Metadata } from "next";
import "./design-system.css";
import "./observer-source.css";
import "./observer.css";

export const metadata: Metadata = {
  title: "ØDIN Observer OS",
  description: "Enter your birth coordinates and see your Whole Body.",
};

export default function ObserverLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="observer-shell">
      <div className="observer-portal-content">{children}</div>
    </div>
  );
}
