# What a real deployment still needs

As shipped, Homing has no server. Everything it keeps stays in the browser. That is right for a demo and for one person, and wrong for a control room. This page lists what is wired already, what would replace it, and where it plugs in.

## Where things live now

| Data | Kept in | Code | Swap in |
|---|---|---|---|
| Cases | IndexedDB, `homing-cases` | `deviceDisk()` in `src/state/cases.jsx` | An object with the same `all`, `put` and `drop` that calls your server |
| Settings, your own "near", own landmarks | localStorage, `homing.*` | `src/state/settings.jsx`, `store.jsx` | Leave settings local. Share landmarks through the server |
| Opened real towns | IndexedDB | `src/online/places.jsx` | Same, filled from your own map server |
| The case on screen | The address bar | `src/state/link.jsx` | Nothing. Links keep working |
| The open line | Memory only | `src/online/line.jsx` | Your own relay |

Only `deviceDisk()` has to change to share cases. The list, the search, the instant updates, the rollback and the undo all sit above it.

```js
export const serverDisk = (base, token) => {
  const call = async (path, init = {}) => {
    const r = await fetch(base + path, { ...init, headers: { authorization: `Bearer ${token()}`, "content-type": "application/json" } });
    if (r.status === 409) throw new Error("Someone else changed this case");
    if (!r.ok) throw new Error(`The server said ${r.status}`);
    return r.status === 204 ? null : r.json();
  };
  return { all: () => call("/cases"), put: (c) => call(`/cases/${c.id}`, { method: "PUT", body: JSON.stringify(c) }), drop: (id) => call(`/cases/${id}`, { method: "DELETE" }) };
};
```

Whatever comes back is still checked by the schemas in `src/schema`, so a bad row is counted and set aside, not drawn.

## Database

[`server/schema.sql`](server/schema.sql) is PostgreSQL with PostGIS. It has been run, and its rules tested: one team can't see or write another team's rows, only a lead can delete, and a stale edit is refused.

- **Row level security** on every table. The user id comes from the signed token and is set once per request. The API should connect as a role that doesn't own the tables, or the policies won't apply to it.
- **Conflicts.** `save_case` only writes if the revision matches. An empty reply becomes a 409, the page rolls back, and the person is told.
- **Indexes.** One for the list, one partial index for open cases, one for word search that works in every language, one spatial index for "landmarks within 700 m", one for the nightly delete.
- **Case numbers** are handed out on the device today. With several dispatchers, give them out on the server.

## Services

| Today | Limit | For production |
|---|---|---|
| Public Overpass servers, tried in turn, twice | Shared and often busy | Your own Overpass, or a nightly OpenStreetMap extract cut into tiles. `MIRRORS` in `places.jsx` is the only line to change |
| Nominatim, then Photon | One search a second, light use only | Your own copy of either |
| Public MQTT relays | No promises at all | Your own broker with sign-in. Messages are already sealed end to end, so the broker never sees the words |
| Open-Meteo wind | Free for non-commercial use | A paid plan |

## Privacy

A case is somebody's emergency and roughly where they live.

- Thirty days is the default life of a row (`purge_after`). Set it to what your law asks for and run `delete from cases where purge_after < now()` every night.
- Keep the words out of logs and error reports. Log the case number.
- "Copy a link" puts the sentence after the `#`, which browsers don't send to servers. It is still readable by anyone holding the link.
- A shared location is saved inside a kept case (`input.spot`). It is a person's position. Treat it like the rest, or drop it when the case is closed.
- The key for an open line is in the link too. Hanging up ends the line. A new one gets a new key.

## Before anyone relies on it

1. Test with recordings of real calls and with the people who take them. Every caller in the evaluation is simulated.
2. Measure what "near", "behind" and "five minutes" mean in the place it will be used.
3. Have native speakers write the next test set. Seventy-five sentences is a start, not a verdict.
4. Watch two numbers in service: how often the person really was inside the 90% line, and how far the pin was off. Each finished case already has a place for both (`outcome`).
