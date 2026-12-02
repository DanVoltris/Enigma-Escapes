// A room's initials, for a badge when it has no short name of its own.
export function roomInitials(name: string): string {
  return name
    .split(" ")
    .filter((w) => /^[A-Z0-9]/i.test(w) && !["the", "of", "from", "a", "an"].includes(w.toLowerCase()))
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");
}
