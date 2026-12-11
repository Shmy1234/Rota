import fixture from "../../server/fixtures/cafe.json";

export type DemoAccount = { id: string; name: string; kind: string; username: string; password: string };

export const demoAccounts: DemoAccount[] = fixture.people.map(({ id, name, kind, username, password }) => ({
  id, name, kind, username, password,
}));
