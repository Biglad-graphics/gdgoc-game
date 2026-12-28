import type { Metadata } from "next";
import "./globals.css";
import Nav from "@/components/Nav";

export const metadata: Metadata = {
  title: "Logo Clash — GDG on Campus FUNAAB",
  description:
    "Weekly multiplayer logo-guessing game for GDG on Campus FUNAAB. Everyone sees the blurred logo, everyone picks, fastest correct answer scores most. Last player standing wins; monthly leaderboard crowns a champion.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Nav />
        <main className="wrap">{children}</main>
      </body>
    </html>
  );
}
