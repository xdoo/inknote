// Learning nodes share the folder store and sync format. Subjects hold notes and materials.
export const LEARNING_CHILD = { year: 'subject', subject: 'material' };
export const MATERIAL_CATEGORIES = ['Schulbuch', 'Hefteintrag', 'Übungsaufgabe', 'Schulaufgabe', 'Stegreifaufgabe', 'Sonstiges'];

export function learningTree(entries) {
  const groups = new Map();
  for (const entry of entries) {
    const node = entry.learningArea;
    if (!node?.kind) continue;
    const siblings = groups.get(node.parentId) || [];
    siblings.push(entry);
    groups.set(node.parentId, siblings);
  }
  const children = (parent) => {
    const kind = parent ? LEARNING_CHILD[parent.learningArea.kind] : 'year';
    return (groups.get(parent?.id ?? null) || []).filter((entry) => entry.learningArea.kind === kind);
  };

  const paths = new Map();
  for (const year of children(null)) {
    for (const subject of children(year)) paths.set(subject.id, [year.name]);
  }
  return { children, paths };
}

// Every device derives the same parent IDs from the old text-based hierarchy.
export async function legacyLearningParents({ schoolYear, subject }) {
  const idFor = async (names) => {
    const bytes = new TextEncoder().encode(JSON.stringify(names));
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    return 'learning-' + Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
  };
  return Promise.all([idFor([schoolYear]), idFor([schoolYear, subject])]);
}

export function materialImageIds(entry) {
  const node = entry?.learningArea;
  return node?.kind === 'material' && Array.isArray(node.imageIds) ? node.imageIds : [];
}
