import { Prose } from "@/components/home/Prose";
import { env } from "@/server/env";

export const metadata = { title: "How the copilot works" };

export default function AiPage() {
  return (
    <Prose title="How the copilot works">
      <p>The copilot drafts a fair rota for open slots and explains why claims would be refused. It works on one run at a time and cites every shift it mentions, so you can open the shift and check.</p>
      <h2>What it sees</h2>
      <ul>
        <li>The run you picked: its shifts, who holds them, hours against each cap, the solver verdict and the ledger&apos;s claim checks.</li>
        <li>Your question. It does not see your email, your library or other users.</li>
      </ul>
      <h2>Limits</h2>
      <ul>
        <li>{env.userDailyLimit} questions a day per account, and {env.guestDailyLimit} a day shared by everyone using the demo.</li>
        <li>When no model key is configured, or a model call fails, answers come from a fixed rule over the same run data: the open slot goes to the eligible person with the fewest hours.</li>
        <li>It cannot run the solver or the ledger. Every number comes from pre-computed runs.</li>
      </ul>
      <h2>The data is simulated</h2>
      <p>People, shifts and sync scenes come from a seeded cafe week built by the engine in this repository. None of it describes real staff.</p>
    </Prose>
  );
}
