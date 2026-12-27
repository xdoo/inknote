export const tagKey = (name) => typeof name === 'string' ? name.trim().normalize('NFC').toLowerCase() : '';

// Devices can independently create or migrate a tag with the same name.
export async function tagIdForName(key) {
  const bytes = new TextEncoder().encode(key);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return 'tag-' + Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export const availableTags = (tags) => tags.filter((tag) => !tag.deleted)
  .sort((a, b) => a.name.localeCompare(b.name, 'de'));
