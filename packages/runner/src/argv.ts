// A tiny hand-rolled argv parser. No runtime dependency. It splits a token list
// into positionals and `--flag value` / `--flag=value` pairs, with a set of
// known boolean flags that take no value.

export interface ParsedArgs {
  readonly positionals: string[];
  readonly flags: Map<string, string>;
  readonly bools: Set<string>;
}

export function parseArgs(
  tokens: readonly string[],
  booleanFlags: readonly string[] = [],
): ParsedArgs {
  const boolSet = new Set(booleanFlags);
  const positionals: string[] = [];
  const flags = new Map<string, string>();
  const bools = new Set<string>();

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i]!;
    if (tok.startsWith("--")) {
      const body = tok.slice(2);
      const eq = body.indexOf("=");
      if (eq >= 0) {
        flags.set(body.slice(0, eq), body.slice(eq + 1));
        continue;
      }
      if (boolSet.has(body)) {
        bools.add(body);
        continue;
      }
      // Value flag: consume the next token as the value.
      const next = tokens[i + 1];
      if (next === undefined || next.startsWith("--")) {
        // Treat a value flag with no value as a boolean presence; validation
        // upstream decides whether that is an error.
        bools.add(body);
        continue;
      }
      flags.set(body, next);
      i += 1;
    } else {
      positionals.push(tok);
    }
  }
  return { positionals, flags, bools };
}
