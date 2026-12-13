import { Prose } from "@/components/home/Prose";

export const metadata = { title: "Terms" };

export default function Terms() {
  return (
    <Prose title="Terms">
      <p>Rota is a portfolio project offered as is, without warranty. Schedules, people and sync scenes are simulated from a seeded cafe week and are not real staffing advice.</p>
      <h2>Fair use</h2>
      <p>Do not try to break the service, overload it or get around the daily copilot cap. Accounts that do may be removed.</p>
      <h2>Source</h2>
      <p>The code is released under the license in the GitHub repository.</p>
    </Prose>
  );
}
