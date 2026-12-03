/**
 * Checks a built extension folder and returns one line per problem, or an empty list
 * when it passes. Never throws.
 */
export function checkDist(dir: string): string[];

/**
 * The code no bundle may contain: each entry's label names the construct in problem
 * lines and its pattern finds it in bundle text.
 */
export const FORBIDDEN_CODE: readonly { readonly label: string; readonly pattern: RegExp }[];
