import ipaddr from "ipaddr.js";
import { describe, expect, it } from "vitest";
import { PRIVATE_SUBNETS } from "@/lib/render/policy";

describe("sandbox network policy subnets", () => {
  // Proves: we only send CIDRs Vercel's sandbox API accepts. An IPv6 entry made every fork fail
  // with "Invalid CIDR" on production (AI-MISTAKES #35), silently turning browser rendering off.
  it("lists only valid IPv4 CIDRs", () => {
    const notIpv4 = PRIVATE_SUBNETS.filter((cidr) => {
      try {
        return ipaddr.parseCIDR(cidr)[0].kind() !== "ipv4";
      } catch {
        return true;
      }
    });
    expect(notIpv4).toEqual([]);
  });

  // Proves: the deny list still covers the addresses an SSRF attempt would aim at
  // (cloud metadata, loopback, and each private range), and doesn't cover a public address.
  it("denies private addresses and allows public ones", () => {
    const denied = (ip: string) => PRIVATE_SUBNETS.some((cidr) => ipaddr.parse(ip).match(ipaddr.parseCIDR(cidr)));
    const probes = ["169.254.169.254", "127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "100.64.0.1", "0.0.0.0", "8.8.8.8", "76.76.21.21"];
    expect(probes.filter(denied)).toEqual(["169.254.169.254", "127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "100.64.0.1", "0.0.0.0"]);
  });
});
