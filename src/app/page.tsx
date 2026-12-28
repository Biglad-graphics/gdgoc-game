import Link from "next/link";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import SetupNotice from "@/components/SetupNotice";

export default function Home() {
  return (
    <>
      <section className="card hero">
        <span className="pill blue">GDGoC FUNAAB Weekly Game</span>
        <h1>
          Guess the logo.
          <br />
          Beat the clock.
          <br />
          Survive.
        </h1>
        <p>
          One blurred logo drops for everybody at the same time. Pick the right brand from
          four options — faster correct answers score more. Wrong pick or no answer and
          you are eliminated. Last player standing wins the match, and every point feeds
          the monthly leaderboard.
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
          <li>The host creates a room and shares the 6-letter join code. Everyone joins the lobby (minimum 2 players).</li>
          <li>Each round, a <strong>blurred logo is shown to all alive players at once</strong>. It sharpens as the timer runs, and a text hint appears halfway.</li>
          <li><strong>Choose from 4 options</strong> before time runs out. Correct = <strong>500 points + up to 500 speed bonus</strong> (faster = more).</li>
          <li><strong>Wrong choice or no answer = eliminated.</strong> Correct players survive to the next round.</li>
          <li>The timer tightens as rounds pass, with 10-second sudden death when 4 or fewer players remain. Maximum 15 rounds.</li>
          <li><strong>Last player standing wins.</strong> If everyone is eliminated in the same round, the winner is the best of that round by points, then correct answers, then fastest answer. If several survive to the round cap, highest points wins.</li>
          <li>Every match result is saved. Points accumulate on the <strong>monthly leaderboard</strong> (Africa/Lagos month), and the top player of each completed month is crowned monthly winner.</li>
        </ol>
      </section>
    </>
  );
}
