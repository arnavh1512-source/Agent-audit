import { describe, expect, it } from "vitest";
import { classifyIp, isLoopback } from "@/lib/security/ip";

describe("classifyIp", () => {
  // Proves: every dangerous kind of address is blocked, including disguised IPv6 forms.
  it.each([
    ["127.0.0.1", "loopback"],
    ["127.255.255.254", "loopback"],
    ["::1", "loopback"],
    ["::ffff:127.0.0.1", "loopback"], // IPv4-mapped IPv6 disguise
    ["10.0.0.1", "private"],
    ["172.16.5.4", "private"],
    ["192.168.1.1", "private"],
    ["169.254.169.254", "linkLocal"], // cloud metadata service
    ["100.64.0.1", "carrierGradeNat"],
    ["0.0.0.0", "unspecified"],
    ["255.255.255.255", "broadcast"],
    ["224.0.0.1", "multicast"],
    ["192.0.2.1", "reserved"],
    ["fc00::1", "uniqueLocal"],
    ["fe80::1", "linkLocal"],
    ["64:ff9b::7f00:1", "rfc6052"], // NAT64 wrapping 127.0.0.1
    ["2002:7f00:1::", "6to4"], // 6to4 wrapping 127.0.0.1
    ["2001::1", "teredo"],
  ])("blocks %s (%s)", (address, range) => {
    expect(classifyIp(address)).toEqual({ ok: false, range });
  });

  // Proves: the "patient test". Ordinary public addresses are allowed, so the
  // classifier is choosing, not just blocking everything.
  it.each(["8.8.8.8", "1.1.1.1", "93.184.215.14", "2606:4700:4700::1111"])("allows public %s", (address) => {
    expect(classifyIp(address)).toEqual({ ok: true, range: "unicast" });
  });

  // Proves: garbage input is treated as unsafe instead of crashing or passing.
  it("rejects invalid input", () => {
    expect(classifyIp("not-an-ip")).toEqual({ ok: false, range: "invalid" });
  });

  // Proves: the test-only loopback helper matches loopback and nothing wider.
  it("isLoopback is loopback only", () => {
    expect(isLoopback("127.0.0.1")).toBe(true);
    expect(isLoopback("::1")).toBe(true);
    expect(isLoopback("10.0.0.1")).toBe(false);
    expect(isLoopback("169.254.169.254")).toBe(false);
  });
});
