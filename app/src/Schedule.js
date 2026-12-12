import { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { Button, Section, styles } from "./ui.js";

const when = (shift) => `${shift.start.slice(0, 16).replace("T", " ")} to ${shift.end.slice(11, 16)} UTC`;
const STATE_TEXT = { pending: "Waiting for the server", open: "Open", accepted: "Accepted",
  declined: "Declined", withdrawn: "Withdrawn", rejected: "Refused by the server" };

function ShiftRow({ shift, note, children }) {
  return (
    <View style={styles.row} accessible={!children}>
      <Text style={styles.title}>{shift.role} · {when(shift)}</Text>
      {note ? <Text style={styles.muted}>{note}</Text> : null}
      {children ? <View style={styles.actions}>{children}</View> : null}
    </View>
  );
}

function SwapRow({ swap, shifts, people, children }) {
  const shift = shifts[swap.shiftId];
  const other = people.find((person) => person.id === (swap.incoming ? swap.fromPersonId : swap.toPersonId));
  const reason = swap.reason ? ` (${swap.reason.replaceAll("_", " ")})` : "";
  return (
    <ShiftRow shift={shift ?? { role: "shift", start: "", end: "" }}
      note={`${swap.incoming ? "From" : "To"} ${other?.name ?? "unknown"} · ${STATE_TEXT[swap.state]}${reason}`}>
      {children}
    </ShiftRow>
  );
}

export function Schedule({ view, companion, people, shifts, act, status }) {
  const [offering, setOffering] = useState(null);
  const coworkers = people.filter((person) => person.id !== companion.person.id && person.kind === "staff");
  const incoming = view.swaps.incoming.map((swap) => ({ ...swap, incoming: true }));
  return (
    <ScrollView contentContainerStyle={styles.body}>
      <Text accessibilityLiveRegion="polite" style={styles.status}>{status}</Text>
      <Button label="Sync now" hint="Sends waiting changes and fetches the schedule" onPress={() => act(null)} />
      <Section title="My shifts" empty="No upcoming shifts.">
        {view.confirmed.map((shift) => (
          <ShiftRow key={shift.id} shift={shift}>
            <Button label={offering === shift.id ? "Cancel offer" : "Offer swap"}
              onPress={() => setOffering(offering === shift.id ? null : shift.id)} />
            {offering === shift.id ? coworkers.map((person) => (
              <Button key={person.id} label={`Give to ${person.name}`}
                onPress={() => { setOffering(null); act(() => companion.proposeSwap(shift.id, person.id, null)); }} />
            )) : null}
          </ShiftRow>
        ))}
      </Section>
      <Section title="Swap requests for me" empty="No swap requests.">
        {incoming.map((swap) => (
          <SwapRow key={swap.id} swap={swap} shifts={shifts} people={people}>
            {["open", "rejected"].includes(swap.state) ? [
              <Button key="a" label="Accept" onPress={() => act(() => companion.acceptSwap(swap.id))} />,
              <Button key="d" label="Decline" onPress={() => act(() => companion.declineSwap(swap.id))} />,
            ] : null}
          </SwapRow>
        ))}
      </Section>
      <Section title="My swap offers" empty="No swap offers.">
        {view.swaps.outgoing.map((swap) => <SwapRow key={swap.id} swap={swap} shifts={shifts} people={people} />)}
      </Section>
      <Section title="Waiting for the server" empty="Nothing waiting.">
        {view.pending.map((shift) => <ShiftRow key={shift.clientSeq} shift={shift} note="Claim sent when online" />)}
      </Section>
      <Section title="Open shifts" empty="No open shifts for your roles.">
        {view.open.map((shift) => (
          <ShiftRow key={shift.id} shift={shift}>
            <Button label="Claim" onPress={() => act(() => companion.claim(shift.id))} />
          </ShiftRow>
        ))}
      </Section>
      <Section title="Refused by the server" empty="Nothing refused.">
        {view.rejected.map((shift) => (
          <ShiftRow key={shift.clientSeq} shift={shift} note={shift.reason.replaceAll("_", " ")} />
        ))}
      </Section>
    </ScrollView>
  );
}
