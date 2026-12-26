/** "Day 2" before "Day 10": compares the numbers inside names as numbers, ignoring capitals. */
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

export const compareNames = (a: string, b: string) => collator.compare(a, b);

/** A copy of `items` in name order. */
export const inNameOrder = <T>(items: T[], name: (item: T) => string) => [...items].sort((a, b) => compareNames(name(a), name(b)));
