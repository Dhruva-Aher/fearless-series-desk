import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans, Syne } from "next/font/google";
import "./globals.css";

const syne = Syne({
  subsets: ["latin"],
  variable: "--font-syne",
  weight: ["500", "600", "700", "800"],
});

const ibmPlex = IBM_Plex_Sans({
  subsets: ["latin"],
  variable: "--font-ibm-plex",
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "Fearless Series Desk | Cloud9 Prep",
  description:
    "Modular Fearless draft organizer with opponent tendencies, C9 pool stress, and series one-pagers for Cloud9 LoL coaching.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // Font variables must sit on <html>: globals.css reads them at :root.
    <html lang="en" className={`${syne.variable} ${ibmPlex.variable}`}>
      <body className="antialiased">
        <a className="skip-link no-print" href="#main-content">
          Skip to main content
        </a>
        {children}
      </body>
    </html>
  );
}
