import assert from "node:assert/strict";
import dns from "node:dns/promises";
import { syncBuiltinESMExports } from "node:module";
import os from "node:os";
import { after, mock, test } from "node:test";
import { checkAddress } from "./address.ts";
import { proxyTarget } from "./guard.ts";

const pi = { hosts: new Set(["pi.example", "8.8.4.4"]), port: 1234 };
const public4 = { address: "8.8.8.8", family: 4 };
const public6 = { address: "2606:4700:4700::1111", family: 6 };
const answers = new Map([
	["web.example.", [public4, public6]],
	["mixed.example.", [public4, { address: "::1", family: 6 }]],
	["alias.example.", [{ address: "8.8.4.4", family: 4 }]],
]);
const lookup = mock.method(dns, "lookup", async (name) => answers.get(name) ?? []);
mock.method(os, "networkInterfaces", () => ({ eth0: [{ address: "1.1.1.1" }] }));
syncBuiltinESMExports();
after(() => {
	mock.restoreAll();
	syncBuiltinESMExports();
});

test("only standard public web ports, no local names or Pi", async () => {
	for (const name of ["localhost", "x.localhost.", "x.local", "metadata.google.internal", "printer", "PI.example."])
		assert.equal((await checkAddress(name, 443, pi)).ok, false, name);
	for (const port of [0, 22, 1234, 8080, 8443, 65536])
		assert.equal((await checkAddress("web.example", port, pi)).why, "restricted");
	assert.equal(lookup.mock.callCount(), 0);
});

test("deny special, translated, metadata and local interface addresses", async () => {
	for (const ip of [
		"0",
		"0x7f000001",
		"127.1",
		"10.1.1.1",
		"172.31.0.1",
		"192.168.0.1",
		"100.127.0.1",
		"169.254.169.254",
		"168.63.129.16",
		"100.100.100.200",
		"192.0.0.192",
		"198.18.0.1",
		"192.0.2.1",
		"203.0.113.1",
		"224.0.0.1",
		"255.255.255.255",
		"1.1.1.1",
		"[::]",
		"::1",
		"::ffff:127.0.0.1",
		"[::ffff:808:808]",
		"64:ff9b::a00:1",
		"fd00:ec2::254",
		"fc00::1",
		"fe80::1",
		"ff02::1",
		"2002:7f00:1::",
		"2001:db8::1",
		"2001::1",
		"3fff::1",
	])
		assert.equal((await checkAddress(ip, 443, pi)).ok, false, ip);
});

test("pin all safe answers; reject mixed answers, Pi IP aliases and missing DNS", async () => {
	assert.deepEqual(await checkAddress("web.example", 443, pi), { ok: true, addresses: [public4, public6] });
	assert.deepEqual(await checkAddress("8.8.8.8", 80, pi), { ok: true, addresses: [public4] });
	assert.equal((await checkAddress("mixed.example", 443, pi)).why, "restricted");
	assert.equal((await checkAddress("alias.example", 80, pi)).why, "pi");
	assert.equal((await checkAddress("missing.example", 80, pi)).why, "unknown");
});

test("proxy accepts only HTTP absolute targets and HTTPS tunnel authorities", () => {
	assert.equal(proxyTarget("http://web.example:80/path", false).pathname, "/path");
	assert.equal(proxyTarget("web.example:443", true).hostname, "web.example");
	assert.equal(proxyTarget("[2606:4700:4700::1111]:443", true).hostname, "[2606:4700:4700::1111]");
	for (const target of [
		"web.example:80",
		"web.example:8443",
		"x@web.example:443",
		"web.example/path:443",
		"web.example:443?x:443",
	])
		assert.equal(proxyTarget(target, true), undefined);
	for (const target of [
		"/",
		"file:///tmp",
		"ftp://web.example",
		"https://web.example",
		"http://web.example:443",
		"http://web.example:8080",
	])
		assert.equal(proxyTarget(target, false), undefined);
});
