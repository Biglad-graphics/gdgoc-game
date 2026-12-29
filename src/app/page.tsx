import Link from "next/link";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import SetupNotice from "@/components/SetupNotice";

export default function Home() {
  return (
    <>
      <section className="card hero">
        <span className="pill blue">GDGoC FUNAAB Weekly Game</span>
        <h1>
          One game a week.
          <br />
          Beat the clock.
          <br />
          Top the month.
        </h1>
        <p>
          GDGoC FUNAAB&apos;s weekly multiplayer game. The admin picks the game of the week —
          Logo Clash, Tech Trivia, 3 Images 1 Tech Word, or the Royal Rumble. Everyone gets
          the same question at the same time and picks from four options; faster correct
          answers score more, and every point feeds the monthly leaderboard.
        </p>
        <div className="row center">
          <Link className="btn blue" href="/signup">Create account</Link>
          <Link className="btn" href="/login">Log in</Link>
          <Link className="btn yellow" href="/leaderboard">Monthly leaderboard</Link>
        </div>
        {!isSupabaseConfigured && <SetupNotice />}
      </section>

      <section className="card">
        <h2>How to play</h2>
        <ol className="rules">
          <li><strong>Sign up / log in</strong> so your results are saved to you.</li>
          <li>The host creates a room and shares the 6-letter join code. Everyone joins the lobby (minimum 2 players). New rooms play the <strong>game of the week</strong> chosen by the admin.</li>
          <li><strong>Logo Clash:</strong> one blurred logo for everybody, sharpening as the timer runs, hint halfway.</li>
          <li><strong>Tech Trivia:</strong> GDG and dev knowledge questions for everybody at once.</li>
          <li><strong>3 Images, 1 Tech Word:</strong> three clue logos that together hint at one tech word.</li>
          <li>In those games <strong>nobody is disqualified</strong>: correct = <strong>500 points + up to 500 speed bonus</strong>, wrong pick or no answer = <strong>0 for that round</strong> and you keep playing. Highest total after the final round wins.</li>
          <li><strong>Royal Rumble — Techie Rumble</strong> is the elimination special: fast 10-second mixed logo + trivia rounds, wrong or no answer and you are out. Last player standing wins.</li>
          <li>Every match result is saved with its game and week. Points from all weekly games add up on the <strong>monthly leaderboard</strong> (Africa/Lagos month), the top player of each completed month is crowned monthly winner, and a new month starts a fresh board.</li>
        </ol>
      </section>
    </>
  );
}
