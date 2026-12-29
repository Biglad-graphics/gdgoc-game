import type { Metadata } from "next";
import "./globals.css";
import Nav from "@/components/Nav";

export const metadata: Metadata = {
  title: "GDGoC Weekly Game — GDG on Campus FUNAAB",
  description:
    "Weekly multiplayer game for GDG on Campus FUNAAB: Logo Clash, Tech Trivia, 3 Images 1 Tech Word and Royal Rumble. Everyone gets the same question, fastest correct answer scores most, monthly leaderboard crowns a champion.",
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
