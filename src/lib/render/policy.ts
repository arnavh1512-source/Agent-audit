/**
 * Private, loopback, link-local, shared and reserved IPv4 ranges. The sandbox network
 * policy denies these even if a DNS answer for the audited host points there.
 *
 * IPv4 only: Vercel's sandbox API rejects IPv6 CIDRs ("Invalid CIDR \"fc00::/7\"", seen on
 * production, AI-MISTAKES #35). IPv6 is still covered by the policy's host allow list and by
 * the in-browser block on every request that isn't to the audited origin (SECURITY.md row 22).
 */
export const PRIVATE_SUBNETS = ["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "127.0.0.0/8", "169.254.0.0/16", "100.64.0.0/10", "0.0.0.0/8"];
