import Link from "next/link";

export default function Nav() {
  return (
    <header className="top">
      <Link href="/" className="brand">
        <span className="brackets" aria-hidden>
          <span className="b1">&lt;</span>
          <span className="b2">&lt;</span>
          <span className="b3">&gt;</span><span className="b4">&gt;</span>
        </span>
        <span>
          Logo Clash
          <small>GDG on Campus FUNAAB</small>
        </span>
      </Link>
      <nav className="topnav">
        <Link href="/leaderboard">Leaderboard</Link>
        <Link href="/dashboard">Play</Link>
      </nav>
    </header>
  );
}
