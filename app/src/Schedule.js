import { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { BrandMark, Button, Section, styles, usePalette } from "./ui.js";

const when = (shift) => `${shift.start.slice(0, 16).replace("T", " ")} to ${shift.end.slice(11, 16)} UTC`;
const STATE_TEXT = { pending: "Waiting for the server", open: "Open", accepted: "Accepted",
  declined: "Declined", withdrawn: "Withdrawn", rejected: "Refused by the server" };

function roleColor(palette, role) {
  if (role === "barista") return palette.barista;
  if (role === "cashier") return palette.cashier;
  if (role === "opener") return palette.opener;
  return palette.accent;
}

function ShiftRow({ shift, note, tone, children }) {
  const palette = usePalette();
  const border = tone === "bad" ? palette.bad : tone === "wait" ? palette.wait : palette.line;
  return (
    <View style={[styles.row, { backgroundColor: palette.surface, borderColor: border }]} accessible={!children}>
      <View style={styles.titleRow}>
        <View style={[styles.roleDot, { backgroundColor: roleColor(palette, shift.role) }]} />
        <Text style={[styles.title, { color: palette.ink }]}>{shift.role} · {when(shift)}</Text>
      </View>
      {note ? <Text style={[styles.muted, { color: tone === "bad" ? palette.bad : palette.muted }]}>{note}</Text> : null}
      {children ? <View style={styles.actions}>{children}</View> : null}
    </View>
  );
}

function SwapRow({ swap, shifts, people, children }) {
  const shift = shifts[swap.shiftId];
  const other = people.find((person) => person.id === (swap.incoming ? swap.fromPersonId : swap.toPersonId));
  const reason = swap.reason ? ` (${swap.reason.replaceAll("_", " ")})` : "";
  const tone = swap.state === "rejected" ? "bad" : swap.state === "pending" ? "wait" : undefined;
  return (
    <ShiftRow shift={shift ?? { role: "shift", start: "", end: "" }} tone={tone}
      note={`${swap.incoming ? "From" : "To"} ${other?.name ?? "unknown"} · ${STATE_TEXT[swap.state]}${reason}`}>
      {children}
    </ShiftRow>
  );
}

export function Schedule({ view, companion, people, shifts, act, status }) {
  const palette = usePalette();
  const [offering, setOffering] = useState(null);
  const coworkers = people.filter((person) => person.id !== companion.person.id && person.kind === "staff");
  const incoming = view.swaps.incoming.map((swap) => ({ ...swap, incoming: true }));
  const offline = status.toLowerCase().includes("offline");
  return (
    <ScrollView contentContainerStyle={styles.body}>
      <View style={[styles.heroBanner, { backgroundColor: palette.surface2, borderColor: palette.line }]}>
        <BrandMark />
        <View style={[styles.statusPill, {
          backgroundColor: offline ? palette.waitSoft : palette.okSoft,
          borderColor: offline ? palette.wait : palette.ok,
        }]}>
          <Text accessibilityLiveRegion="polite" style={[styles.status, { color: offline ? palette.wait : palette.ok }]}>
            {status}
          </Text>
        </View>
        <Button label="Sync now" hint="Sends waiting changes and fetches the schedule" onPress={() => act(null)} />
      </View>
      <Section title="My shifts" empty="No upcoming shifts.">
        {view.confirmed.map((shift) => (
          <ShiftRow key={shift.id} shift={shift}>
            <Button label={offering === shift.id ? "Cancel offer" : "Offer swap"} tone="ghost"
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
              <Button key="d" label="Decline" tone="ghost" onPress={() => act(() => companion.declineSwap(swap.id))} />,
            ] : null}
          </SwapRow>
        ))}
      </Section>
      <Section title="My swap offers" empty="No swap offers.">
        {view.swaps.outgoing.map((swap) => <SwapRow key={swap.id} swap={swap} shifts={shifts} people={people} />)}
      </Section>
      <Section title="Waiting for the server" empty="Nothing waiting.">
        {view.pending.map((shift) => <ShiftRow key={shift.clientSeq} shift={shift} tone="wait" note="Claim sent when online" />)}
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
          <ShiftRow key={shift.clientSeq} shift={shift} tone="bad" note={shift.reason.replaceAll("_", " ")} />
        ))}
      </Section>
    </ScrollView>
  );
}
