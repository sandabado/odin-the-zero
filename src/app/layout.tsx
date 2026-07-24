import type { Metadata } from "next";
import { Cinzel, DM_Mono, Inter } from "next/font/google";
import { WalletProvider } from "@/components/providers/WalletProvider";
import "./globals.css";
import "./design-system.css";
import "./observer-source.css";
import "./odin.css";

const cinzel = Cinzel({
  subsets: ["latin"],
  variable: "--font-cinzel",
});

const dmMono = DM_Mono({
  subsets: ["latin"],
  variable: "--font-dm-mono",
  weight: ["400", "500"],
});

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://odin.wholebody.earth"),
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml", sizes: "any" }],
    shortcut: ["/icon.svg"],
  },
  title: {
    default: "ØDIN — The Zero",
    template: "%s · ØDIN",
  },
  description:
    "Enter the Zero. Offer your birth coordinates. Receive your Whole Body.",
  keywords: [
    "ØDIN",
    "The Zero",
    "Dodecanic reading",
    "Quincunx",
    "Whole Body",
  ],
  alternates: { canonical: "/" },
  openGraph: {
    title: "ØDIN — The Zero",
    description:
      "Enter the Zero. Offer your birth coordinates. Receive your Whole Body.",
    url: "https://odin.wholebody.earth",
    siteName: "ØDIN",
    type: "website",
  },
  twitter: {
    card: "summary",
    title: "ØDIN — The Zero",
    description:
      "Enter the Zero. Offer your birth coordinates. Receive your Whole Body.",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${cinzel.variable} ${dmMono.variable} ${inter.variable}`}
    >
      <body><WalletProvider>{children}</WalletProvider></body>
    </html>
  );
}
