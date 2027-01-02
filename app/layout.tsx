import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

const geistSans = localFont({
  src: "../node_modules/next/dist/next-devtools/server/font/geist-latin.woff2",
  variable: "--font-geist-sans",
});

export const metadata: Metadata = {
  title: "Constellation · Who’s building what at Builder Day",
  description:
    "Add your name and three tags. See everyone in the room as a live constellation, connected by what they build.",
  openGraph: {
    title: "Constellation · Who’s building what at Builder Day",
    description:
      "Add your name and three tags. See everyone in the room as a live constellation, connected by what they build.",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#080912",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      style={{ colorScheme: "dark" }}
      className={`${geistSans.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
