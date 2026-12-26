// UI selection is ephemeral. Keep only identities, never a live tag or a DOM node.
export function tagRefKey(ref) {
  if (ref.scope === 'character') return `c|${ref.characterId}|${ref.kind}|${ref.id}`;
  return ref.scope === 'uc' ? `u|${ref.id}` : `g|${ref.groupKey}|${ref.id}`;
}

export function createTagSelection() {
  const refs = new Map();
  let multi = false;
  function setSelected(items, selected) {
    for (const ref of items) {
      const key = tagRefKey(ref);
      if (selected) refs.set(key, ref);
      else refs.delete(key);
    }
  }
  return {
    get multi() { return multi; },
    get size() { return refs.size; },
    has: ref => refs.has(tagRefKey(ref)),
    keys: () => [...refs.keys()],
    clear: () => refs.clear(),
    setMulti(on) {
      multi = Boolean(on);
      if (!multi) refs.clear();
    },
    toggle(ref, additive = false) {
      const key = tagRefKey(ref);
      if (refs.delete(key)) return;
      if (!multi && !additive) refs.clear();
      refs.set(key, ref);
    },
    setSelected,
    // Undo and drag can relocate a tag. Reconcile once before a command or render.
    entries(lookup, locate) {
      const entries = [];
      for (const [key, ref] of [...refs]) {
        let current = ref, found = lookup(ref);
        if (!found) {
          current = locate(ref.id);
          found = current && lookup(current);
          refs.delete(key);
          if (found) refs.set(tagRefKey(current), current);
        }
        if (found) entries.push({ ref: current, ...found });
      }
      return entries;
    }
  };
}
