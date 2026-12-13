import { Prose } from "@/components/home/Prose";

export const metadata = { title: "Privacy" };

export default function Privacy() {
  return (
    <Prose title="Privacy">
      <p>Rota stores your name, email, a password hash and the sessions that keep you signed in. If you sign in with GitHub or Google, it stores the account link those providers return.</p>
      <h2>What else is stored</h2>
      <ul>
        <li>Your library: folder names, saved runs, stars and when you last opened an item.</li>
        <li>A daily count of copilot questions, and per-address counters used to slow down abuse.</li>
      </ul>
      <h2>What is not collected</h2>
      <p>There are no analytics, trackers or advertising cookies. The demo account is shared and reset every night, so do not put anything personal in it.</p>
      <h2>Deleting your data</h2>
      <p>Open an issue on the GitHub repository or email the owner listed there, and your account and library will be deleted.</p>
    </Prose>
  );
}
