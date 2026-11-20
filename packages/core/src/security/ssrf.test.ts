import { describe, expect, it } from "vitest";
import {
  classifyIp,
  isBlockedAddress,
  isBlockedHostname,
  SsrfError,
  validateRemoteUrl,
} from "./ssrf.js";

const publicResolver = { lookup: async () => ["93.184.216.34"] };
const privateResolver = { lookup: async () => ["127.0.0.1"] };
const mixedResolver = { lookup: async () => ["93.184.216.34", "10.0.0.5"] };

describe("IP classification", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "224.0.0.1",
    "255.255.255.255",
  ])("blocks %s", (ip) => {
    expect(isBlockedAddress(ip)).toBe(true);
  });

  it.each(["93.184.216.34", "8.8.8.8", "1.1.1.1", "172.32.0.1"])("allows public %s", (ip) => {
    expect(isBlockedAddress(ip)).toBe(false);
  });

  it("handles IPv6 loopback, ULA, link-local, mapped IPv4", () => {
    expect(classifyIp("::1")?.blocked).toBe(true);
    expect(classifyIp("::")?.blocked).toBe(true);
    expect(classifyIp("fc00::1")?.blocked).toBe(true);
    expect(classifyIp("fd12:3456::1")?.blocked).toBe(true);
    expect(classifyIp("fe80::1")?.blocked).toBe(true);
    expect(classifyIp("::ffff:127.0.0.1")?.blocked).toBe(true);
    expect(classifyIp("::ffff:93.184.216.34")?.blocked).toBe(false);
    expect(classifyIp("2606:4700:4700::1111")?.blocked).toBe(false);
  });

  it("blocks NAT64 prefixes that can embed private IPv4 addresses", () => {
    expect(classifyIp("64:ff9b::7f00:1")?.blocked).toBe(true);
    expect(classifyIp("64:ff9b:1::a00:1")?.blocked).toBe(true);
    expect(classifyIp("64:ff9b::5db8:d822")?.blocked).toBe(true);
  });

  it("treats invalid values as blocked", () => {
    expect(isBlockedAddress("not-an-ip")).toBe(true);
    expect(isBlockedAddress("999.1.1.1")).toBe(true);
  });

  it("blocks local hostnames", () => {
    expect(isBlockedHostname("localhost")).toBe(true);
    expect(isBlockedHostname("foo.local")).toBe(true);
    expect(isBlockedHostname("metadata.google.internal")).toBe(true);
    expect(isBlockedHostname("example.com")).toBe(false);
  });
});

describe("validateRemoteUrl", () => {
  it("accepts a public HTTPS URL", async () => {
    const result = await validateRemoteUrl("https://example.com/article", publicResolver);
    expect(result.url.hostname).toBe("example.com");
    expect(result.addresses).toEqual(["93.184.216.34"]);
  });

  it("rejects file, javascript and credentialed URLs", async () => {
    await expect(validateRemoteUrl("file:///etc/passwd", publicResolver)).rejects.toMatchObject({
      code: "URL_SCHEME",
    });
    await expect(validateRemoteUrl("javascript:alert(1)", publicResolver)).rejects.toBeInstanceOf(SsrfError);
    await expect(validateRemoteUrl("https://user:pass@example.com", publicResolver)).rejects.toMatchObject({
      code: "URL_CREDENTIALS",
    });
  });

  it("rejects non-web ports", async () => {
    await expect(validateRemoteUrl("http://example.com:22", publicResolver)).rejects.toMatchObject({
      code: "URL_PORT",
    });
  });

  it("rejects a hostname resolving to a private address", async () => {
    await expect(validateRemoteUrl("https://evil.example", privateResolver)).rejects.toMatchObject({
      code: "URL_PRIVATE_IP",
    });
  });

  it("rejects when any DNS answer is private (rebinding/round-robin)", async () => {
    await expect(validateRemoteUrl("https://evil.example", mixedResolver)).rejects.toMatchObject({
      code: "URL_PRIVATE_IP",
    });
  });

  it("rejects literal private IPs and localhost", async () => {
    await expect(validateRemoteUrl("http://127.0.0.1/", publicResolver)).rejects.toMatchObject({
      code: "URL_PRIVATE_IP",
    });
    await expect(validateRemoteUrl("http://localhost/", publicResolver)).rejects.toMatchObject({
      code: "URL_PRIVATE_HOST",
    });
  });
});
