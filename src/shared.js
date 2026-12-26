// Shared balances: a couple or family that owes and gets paid back as one. Pure, no React.
// Nothing else changes: each person still pays, counts in splits and has their own cost. Only
// "who owes whom" is worked out per *unit*: a single person, or everyone in a shared balance.

export function joinNames(names) {
  if (names.length <= 3) return names.join(', ').replace(/, ([^,]*)$/, ' & $1');
  return `${names[0]}, ${names[1]} & ${names.length - 2} more`;
}

/**
 * people (active, in trip order, with an optional `group` id) →
 *   units:  one per balance. A single person is their own unit; a shared one is
 *           { id, name: "Asha & Ravi", members: [people] }, where id = the first member's id
 *   unitOf: person id → unit id
 */
export function balanceUnits(people) {
  const groups = {};
  for (const p of people) if (p.group) (groups[p.group] ??= []).push(p);
  const units = [];
  const map = {};
  for (const p of people) {
    const members = groups[p.group];
    if (!(members?.length > 1)) units.push(p); // alone, or the others were removed
    else {
      map[p.id] = members[0].id;
      if (members[0] === p) units.push({ id: p.id, name: joinNames(members.map((m) => m.name)), members });
    }
  }
  return { units, unitOf: (id) => map[id] || id };
}

/** computeBalances() result, added up per unit. */
export function mergeStats(stats, unitOf) {
  const merge = (byPerson) => {
    const out = {};
    for (const [id, v] of Object.entries(byPerson)) out[unitOf(id)] = (out[unitOf(id)] || 0) + v;
    return out;
  };
  return { balances: merge(stats.balances), paid: merge(stats.paid), spent: merge(stats.spent) };
}

/** What to call the person holding the phone: "You", "You & Ravi", "You & 3 others". */
export function selfName(unit, me) {
  const others = (unit?.members || []).filter((m) => m.id !== me);
  if (!others.length) return 'You';
  return `You & ${others.length === 1 ? others[0].name : `${others.length} others`}`;
}
