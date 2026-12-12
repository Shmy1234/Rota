import { fireEvent, render, screen } from "@testing-library/react-native";
import { Schedule } from "../src/Schedule.js";
import { SignIn } from "../src/SignIn.js";

const shift = (id, extra = {}) => ({ id, role: "barista", start: "2030-01-08T19:00:00Z", end: "2030-01-08T22:00:00Z", ...extra });
const people = [
  { id: "p1", name: "Cal", kind: "staff" },
  { id: "p2", name: "Dee", kind: "staff" },
  { id: "m1", name: "Maya", kind: "manager" },
];
const emptyView = { open: [], pending: [], confirmed: [], rejected: [], swaps: { incoming: [], outgoing: [] } };

async function renderSchedule(view, companion = {}) {
  const act = jest.fn(async (work) => work?.());
  const full = { person: { id: "p1" }, proposeSwap: jest.fn(), acceptSwap: jest.fn(), declineSwap: jest.fn(),
    claim: jest.fn(), ...companion };
  await render(<Schedule view={{ ...emptyView, ...view }} companion={full} people={people}
    shifts={{ last: shift("last"), early: shift("early") }} act={act} status="Offline. 1 change(s) wait on this phone." />);
  return { act, companion: full };
}

test("an empty schedule shows every empty state and the offline status", async () => {
  await renderSchedule({});
  for (const text of ["No upcoming shifts.", "No swap requests.", "No swap offers.", "Nothing waiting.",
    "No open shifts for your roles.", "Nothing refused.", "Offline. 1 change(s) wait on this phone."]) {
    expect(screen.getByText(text)).toBeTruthy();
  }
  expect(screen.getAllByRole("header")).toHaveLength(6);
});

test("an open incoming swap can be accepted and a pending one shows no actions", async () => {
  const { act, companion } = await renderSchedule({ swaps: { outgoing: [], incoming: [
    { id: "w1", shiftId: "last", fromPersonId: "p2", toPersonId: "p1", state: "open" },
    { id: "w2", shiftId: "early", fromPersonId: "p2", toPersonId: "p1", state: "pending" },
  ] } });
  expect(screen.getByText("From Dee · Waiting for the server")).toBeTruthy();
  expect(screen.getAllByRole("button", { name: "Accept" })).toHaveLength(1);
  await fireEvent.press(screen.getByRole("button", { name: "Accept" }));
  expect(act).toHaveBeenCalledTimes(1);
  await act.mock.results[0].value;
  expect(companion.acceptSwap).toHaveBeenCalledWith("w1");
});

test("a refused swap shows the server reason and can be retried or declined", async () => {
  await renderSchedule({ swaps: { outgoing: [], incoming: [
    { id: "w1", shiftId: "last", fromPersonId: "p2", toPersonId: "p1", state: "rejected", reason: "not_assigned" },
  ] } });
  expect(screen.getByText("From Dee · Refused by the server (not assigned)")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Decline" })).toBeTruthy();
});

test("offering a confirmed shift lists staff coworkers only and proposes the swap", async () => {
  const { act, companion } = await renderSchedule({ confirmed: [shift("last")] });
  await fireEvent.press(screen.getByRole("button", { name: "Offer swap" }));
  expect(screen.queryByRole("button", { name: "Give to Maya" })).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Give to Dee" }));
  await act.mock.results[0].value;
  expect(companion.proposeSwap).toHaveBeenCalledWith("last", "p2", null);
  expect(screen.queryByRole("button", { name: "Give to Dee" })).toBeNull();
});

test("sign in shows the error as an alert, disables while busy and submits the form", async () => {
  const onSubmit = jest.fn();
  const { rerender } = await render(<SignIn onSubmit={onSubmit} error="Wrong username or password." busy={false} baseUrl="http://h:1" />);
  expect(screen.getByRole("alert")).toHaveTextContent("Wrong username or password.");
  await fireEvent.changeText(screen.getByLabelText("Username"), "cal");
  await fireEvent.changeText(screen.getByLabelText("Password"), "pw");
  await fireEvent.press(screen.getByRole("button", { name: "Sign in" }));
  expect(onSubmit).toHaveBeenCalledWith({ baseUrl: "http://h:1", username: "cal", password: "pw" });
  await rerender(<SignIn onSubmit={onSubmit} error="" busy baseUrl="http://h:1" />);
  expect(screen.getByRole("button", { name: "Signing in" })).toBeDisabled();
});
