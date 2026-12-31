/** Text for innerHTML. Names above all: a friend's comes from their phone. */
export const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
