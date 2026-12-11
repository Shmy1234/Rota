export function findPerson(org, personId) {
  return org.people.find((person) => person.id === personId);
}

export function isManager(org, personId) {
  return findPerson(org, personId)?.kind === "manager";
}

export function mayActFor(org, actorId, personId) {
  return actorId === personId || isManager(org, actorId);
}
