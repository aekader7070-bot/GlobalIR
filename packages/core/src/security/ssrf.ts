/**
 * SSRF protection for URL import.
 *
 * Two layers are required:
 * 1. Here: reject non-HTTP(S), credentials, unusual ports, local hostnames, and any
 *    hostname that resolves to a non-public address.
 * 2. At fetch time: connect to the exact validated IP (pin the DNS answer) so a
 *    rebinding resolver cannot swap in a private address after validation, and
 *    re-validate every redirect.
 */

export interface DnsResolver {
  lookup(hostname: string): Promise<string[]>;
}

export class SsrfError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "SsrfError";
    this.code = code;
  }
}

const ALLOWED_PORTS = new Set([80, 443, 8080, 8443]);
const BLOCKED_HOST_SUFFIXES = [".local", ".localhost", ".internal", ".home.arpa", ".lan"];
const BLOCKED_HOSTS = new Set([
  "localhost",
  "metadata.google.internal",
  "metadata",
  "instance-data",
]);

function parseIpv4(input: string): number[] | null {
  const parts = input.split(".");
  if (parts.length !== 4) return null;
  const bytes: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const value = Number(part);
    if (value > 255) return null;
    bytes.push(value);
  }
  return bytes;
}

function parseIpv6(input: string): number[] | null {
  if (input.includes("%")) return null;
  let address = input;
  let ipv4Tail: number[] | null = null;

  if (address.includes(".")) {
    const lastColon = address.lastIndexOf(":");
    const tail = address.slice(lastColon + 1);
    ipv4Tail = parseIpv4(tail);
    if (!ipv4Tail) return null;
    address = `${address.slice(0, lastColon + 1)}0:0`;
  }

  const halves = address.split("::");
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  if (halves.length === 1 && left.length !== 8) return null;
  if (left.length + right.length > 8) return null;

  const groups = [
    ...left,
    ...(halves.length === 2 ? new Array(8 - left.length - right.length).fill("0") : []),
    ...right,
  ];
  if (groups.length !== 8) return null;

  const bytes: number[] = [];
  for (const group of groups) {
    if (!/^[0-9a-f]{1,4}$/i.test(group)) return null;
    const value = Number.parseInt(group, 16);
    bytes.push((value >> 8) & 0xff, value & 0xff);
  }

  if (ipv4Tail) {
    bytes[12] = ipv4Tail[0] ?? 0;
    bytes[13] = ipv4Tail[1] ?? 0;
    bytes[14] = ipv4Tail[2] ?? 0;
    bytes[15] = ipv4Tail[3] ?? 0;
  }
  return bytes;
}

function inIpv4Range(bytes: number[], network: number[], prefix: number): boolean {
  let value = 0;
  let net = 0;
  for (let i = 0; i < 4; i += 1) {
    value = (value << 8) | (bytes[i] ?? 0);
    net = (net << 8) | (network[i] ?? 0);
  }
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  return (value & mask) === (net & mask);
}

const BLOCKED_V4: Array<[number[], number]> = [
  [[0, 0, 0, 0], 8],
  [[10, 0, 0, 0], 8],
  [[100, 64, 0, 0], 10],
  [[127, 0, 0, 0], 8],
  [[169, 254, 0, 0], 16],
  [[172, 16, 0, 0], 12],
  [[192, 0, 0, 0], 24],
  [[192, 0, 2, 0], 24],
  [[192, 88, 99, 0], 24],
  [[192, 168, 0, 0], 16],
  [[198, 18, 0, 0], 15],
  [[198, 51, 100, 0], 24],
  [[203, 0, 113, 0], 24],
  [[224, 0, 0, 0], 4],
  [[240, 0, 0, 0], 4],
];

function isBlockedIpv4(bytes: number[]): boolean {
  return BLOCKED_V4.some(([network, prefix]) => inIpv4Range(bytes, network, prefix));
}

function isBlockedIpv6(bytes: number[]): boolean {
  const allZero = bytes.every((byte) => byte === 0);
  if (allZero) return true;
  // ::1 loopback
  if (bytes.slice(0, 15).every((byte) => byte === 0) && bytes[15] === 1) return true;

  // IPv4-mapped (::ffff:0:0/96) and IPv4-compatible: classify the embedded IPv4.
  const firstTenZero = bytes.slice(0, 10).every((byte) => byte === 0);
  if (firstTenZero && bytes[10] === 0xff && bytes[11] === 0xff) {
    return isBlockedIpv4(bytes.slice(12));
  }

  // fc00::/7 unique local
  if (((bytes[0] ?? 0) & 0xfe) === 0xfc) return true;
  // fe80::/10 link local
  if (bytes[0] === 0xfe && ((bytes[1] ?? 0) & 0xc0) === 0x80) return true;
  // ff00::/8 multicast
  if (bytes[0] === 0xff) return true;
  // 2001:db8::/32 documentation
  if (bytes[0] === 0x20 && bytes[1] === 0x01 && bytes[2] === 0x0d && bytes[3] === 0xb8) return true;
  // 2001::/32 Teredo and 2002::/16 6to4 can embed arbitrary private IPv4.
  if (bytes[0] === 0x20 && bytes[1] === 0x01 && bytes[2] === 0x00 && bytes[3] === 0x00) return true;
  if (bytes[0] === 0x20 && bytes[1] === 0x02) return true;
  // NAT64 well-known 64:ff9b::/96 and local-use 64:ff9b:1::/48 can encode
  // private IPv4 destinations; block the whole translation prefixes.
  if (bytes[0] === 0x00 && bytes[1] === 0x64 && bytes[2] === 0xff && bytes[3] === 0x9b) {
    const wellKnown = bytes.slice(4, 12).every((byte) => byte === 0);
    const localUse = bytes[4] === 0x00 && bytes[5] === 0x01;
    if (wellKnown || localUse) return true;
  }

  return false;
}

/** Classifies a literal IP. Returns null when the string is not an IP. */
export function classifyIp(input: string): { family: 4 | 6; blocked: boolean } | null {
  const ipv4 = parseIpv4(input);
  if (ipv4) return { family: 4, blocked: isBlockedIpv4(ipv4) };
  const ipv6 = parseIpv6(input);
  if (ipv6) return { family: 6, blocked: isBlockedIpv6(ipv6) };
  return null;
}

export function isBlockedAddress(input: string): boolean {
  const result = classifyIp(input);
  return result === null ? true : result.blocked;
}

export function isBlockedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  if (BLOCKED_HOSTS.has(host)) return true;
  return BLOCKED_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

export interface ValidatedUrl {
  url: URL;
  addresses: string[];
}

export async function validateRemoteUrl(raw: string, resolver: DnsResolver): Promise<ValidatedUrl> {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 2048) {
    throw new SsrfError("URL_INVALID", "URL is missing or too long.");
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new SsrfError("URL_INVALID", "URL is not valid.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new SsrfError("URL_SCHEME", "Only http and https URLs are allowed.");
  }
  if (url.username || url.password) {
    throw new SsrfError("URL_CREDENTIALS", "URLs with credentials are not allowed.");
  }
  const port = url.port ? Number(url.port) : url.protocol === "https:" ? 443 : 80;
  if (!ALLOWED_PORTS.has(port)) {
    throw new SsrfError("URL_PORT", "This port is not allowed for web import.");
  }

  const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!hostname) throw new SsrfError("URL_HOST", "URL has no host.");
  if (isBlockedHostname(hostname)) {
    throw new SsrfError("URL_PRIVATE_HOST", "Private or local hostnames are not allowed.");
  }

  const literal = classifyIp(hostname);
  let addresses: string[];
  if (literal) {
    if (literal.blocked) {
      throw new SsrfError("URL_PRIVATE_IP", "Private, loopback and reserved addresses are blocked.");
    }
    addresses = [hostname];
  } else {
    try {
      addresses = await resolver.lookup(hostname);
    } catch {
      throw new SsrfError("URL_DNS", "Could not resolve the hostname.");
    }
    if (addresses.length === 0) {
      throw new SsrfError("URL_DNS", "Hostname did not resolve.");
    }
    for (const address of addresses) {
      if (isBlockedAddress(address)) {
        throw new SsrfError("URL_PRIVATE_IP", "Hostname resolves to a private or reserved address.");
      }
    }
  }

  return { url, addresses };
}
