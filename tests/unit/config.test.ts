import { describe, expect, it } from "vitest";
import { describeProblems, isPublicKey, settingProblems, supabaseSettings } from "@/lib/config";
import { getStore, setStoreForTests, StorageNotConfiguredError } from "@/lib/db/store";

const jwt = (role: string) => `x.${Buffer.from(JSON.stringify({ role })).toString("base64url")}.y`;

describe("server settings", () => {
  // Proves: both naming schemes work (ours and Vercel's Supabase integration).
  it("accepts our names and the integration's names", () => {
    expect(supabaseSettings({ SUPABASE_URL: "u", SUPABASE_SECRET_KEY: "k" })).toEqual({ url: "u", key: "k" });
    expect(supabaseSettings({ NEXT_PUBLIC_SUPABASE_URL: "u", SUPABASE_SERVICE_ROLE_KEY: "k" })).toEqual({ url: "u", key: "k" });
  });

  // Proves: the exact missing settings are named, so the owner can fix them from the error alone.
  it("names exactly what is missing", () => {
    expect(settingProblems({})).toEqual([
      { name: "SUPABASE_URL", problem: "missing" },
      { name: "SUPABASE_SECRET_KEY", problem: "missing" },
      { name: "RATE_LIMIT_SALT", problem: "missing" },
    ]);
    expect(settingProblems({ SUPABASE_URL: "u", SUPABASE_SECRET_KEY: "sb_secret_x", RATE_LIMIT_SALT: "s" })).toEqual([]);
    expect(describeProblems(settingProblems({ SUPABASE_URL: "u", SUPABASE_SECRET_KEY: "sb_secret_x" }))).toBe("RATE_LIMIT_SALT is not set");
  });

  // Proves: a public (publishable or anon) key put in the secret slot is caught, instead of
  // failing later with a confusing database permission error.
  it("rejects publishable and anon keys as the server key", () => {
    expect(isPublicKey("sb_publishable_abc")).toBe(true);
    expect(isPublicKey(jwt("anon"))).toBe(true);
    expect(isPublicKey(jwt("service_role"))).toBe(false);
    expect(isPublicKey("sb_secret_abc")).toBe(false);
    expect(settingProblems({ SUPABASE_URL: "u", SUPABASE_SECRET_KEY: "sb_publishable_abc", RATE_LIMIT_SALT: "s" })).toEqual([
      { name: "SUPABASE_SECRET_KEY", problem: "wrong-key-type" },
    ]);
  });

  // Proves: the store refuses a publishable key even outside Vercel, with the reason in the error.
  it("store refuses a wrong key type with a clear error", () => {
    setStoreForTests(null);
    expect(() => getStore({ SUPABASE_URL: "https://p.supabase.co", SUPABASE_SECRET_KEY: "sb_publishable_abc" })).toThrow(
      new StorageNotConfiguredError([{ name: "SUPABASE_SECRET_KEY", problem: "wrong-key-type" }]),
    );
    setStoreForTests(null);
  });

  // Proves: values never appear in messages, only names.
  it("never includes values in descriptions", () => {
    const msg = describeProblems(settingProblems({ SUPABASE_URL: "https://secret-project.supabase.co", SUPABASE_SECRET_KEY: "sb_publishable_TOPSECRET" }));
    expect(msg).not.toContain("TOPSECRET");
    expect(msg).not.toContain("secret-project");
  });
});
