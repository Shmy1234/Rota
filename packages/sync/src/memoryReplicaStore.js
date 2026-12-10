export function memoryReplicaStore() {
  let saved;
  return Object.freeze({
    load: async () => (saved === undefined ? undefined : structuredClone(saved)),
    save: async (data) => {
      saved = structuredClone(data);
    },
  });
}
