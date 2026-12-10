/**
 * Server settings, read from environment variables. Accepts both our names and the
 * names Vercel's Supabase integration creates, so either setup works.
 * Only setting NAMES are ever reported; values never leave the server.
 */
type Env = Record<string, string | undefined>;

export type SettingProblem = { name: string; problem: "missing" | "wrong-key-type" };

export function supabaseSettings(env: Env): { url: string | undefined; key: string | undefined } {
  return {
    url: env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL,
    key: env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY,
  };
}

/** True for keys that are meant to be public (publishable / anon) and must not be used as the server key. */
export function isPublicKey(key: string): boolean {
  if (key.startsWith("sb_publishable_")) return true;
  const payload = key.split(".")[1];
  if (!payload) return false;
  try {
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8")).role === "anon";
  } catch {
    return false;
  }
}

/** Which required settings are missing or wrong on Vercel. Empty list = configured. */
export function settingProblems(env: Env): SettingProblem[] {
  const problems: SettingProblem[] = [];
  const { url, key } = supabaseSettings(env);
  if (!url) problems.push({ name: "SUPABASE_URL", problem: "missing" });
  if (!key) problems.push({ name: "SUPABASE_SECRET_KEY", problem: "missing" });
  else if (isPublicKey(key)) problems.push({ name: "SUPABASE_SECRET_KEY", problem: "wrong-key-type" });
  if (!env.RATE_LIMIT_SALT) problems.push({ name: "RATE_LIMIT_SALT", problem: "missing" });
  return problems;
}

export function describeProblems(problems: SettingProblem[]): string {
  return problems
    .map((p) => (p.problem === "missing" ? `${p.name} is not set` : `${p.name} holds a publishable/anon key instead of the secret key`))
    .join("; ");
}
