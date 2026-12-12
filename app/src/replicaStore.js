const SCHEMA = "CREATE TABLE IF NOT EXISTS replicas (key TEXT PRIMARY KEY NOT NULL, data TEXT NOT NULL)";
const LOAD = "SELECT data FROM replicas WHERE key = ?";
const SAVE = "INSERT INTO replicas (key, data) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET data = excluded.data";

export async function replicaStore(database, baseUrl, personId) {
  await database.execAsync(SCHEMA);
  const key = baseUrl + "#" + personId;
  return Object.freeze({
    load: async () => {
      const row = await database.getFirstAsync(LOAD, key);
      return row ? JSON.parse(row.data) : undefined;
    },
    save: async (data) => {
      await database.runAsync(SAVE, key, JSON.stringify(data));
    },
  });
}
