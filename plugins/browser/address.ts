// Which addresses the browser may open. Names are resolved here and the connection is made to what they resolved to, so
// a name can't pass the check as one address and connect as another.

import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import { networkInterfaces } from "node:os";

export type Resolved = { readonly address: string; readonly family: 4 | 6 };

export type Checked =
	| { readonly ok: true; readonly addresses: readonly Resolved[] }
	| { readonly ok: false; readonly why: "pi" | "metadata" | "restricted" | "unknown" };

/** What is Pi's own: the port it listens on here, and the names it answers to elsewhere. */
export type PiAddress = { readonly port: number | undefined; readonly hosts: ReadonlySet<string> };

/** Link-local addresses and the clouds' metadata services outside them (AWS over IPv6, Alibaba, Azure, Oracle). */
const metadata = new BlockList();
metadata.addSubnet("169.254.0.0", 16, "ipv4");
metadata.addSubnet("fe80::", 10, "ipv6");
metadata.addAddress("fd00:ec2::254", "ipv6");
metadata.addAddress("100.100.100.200", "ipv4");
metadata.addAddress("168.63.129.16", "ipv4");
metadata.addAddress("192.0.0.192", "ipv4");

// Exclude special-use networks, including shared, benchmark, documentation and transition space.
const special = new BlockList();
for (const cidr of [
	"0.0.0.0/8",
	"10.0.0.0/8",
	"100.64.0.0/10",
	"127.0.0.0/8",
	"169.254.0.0/16",
	"172.16.0.0/12",
	"192.0.0.0/24",
	"192.0.2.0/24",
	"192.88.99.0/24",
	"192.168.0.0/16",
	"198.18.0.0/15",
	"198.51.100.0/24",
	"203.0.113.0/24",
	"224.0.0.0/3",
	"2001::/23",
	"2001:db8::/32",
	"2002::/16",
	"3ffe::/16",
	"3fff::/20",
]) {
	const [ip, bits] = cidr.split("/");
	special.addSubnet(ip!, Number(bits), ip!.includes(":") ? "ipv6" : "ipv4");
}
const global6 = new BlockList();
global6.addSubnet("2000::", 3, "ipv6");

/** Use URL canonicalization for numeric IPv4 spellings, IDNs and compressed IPv6. */
function canonical(host: string): string {
	const literal = isIP(host) === 6 ? `[${host}]` : host;
	const name = URL.parse(`http://${literal}/`)?.hostname ?? "";
	return name.replace(/^\[|\]$/g, "").replace(/\.$/, "");
}

export async function checkAddress(host: string, port: number, pi: PiAddress): Promise<Checked> {
	const restricted = { ok: false, why: "restricted" } as const;
	if (port !== 80 && port !== 443) return restricted;
	const name = canonical(host);
	const own = new Set(Array.from(pi.hosts, canonical));
	if (own.has(name)) return { ok: false, why: "pi" };
	if (!isIP(name)) {
		if (!/^(?:[a-z0-9_-]+\.)+[a-z0-9-]+$/.test(name)) return restricted;
		if (/(?:^|\.)(?:localhost|local|internal|lan|home|home\.arpa|localdomain|onion)$/.test(name)) return restricted;
	}
	const addresses = await resolve(name);
	if (addresses.length === 0) return { ok: false, why: "unknown" };
	for (const all of Object.values(networkInterfaces())) for (const here of all ?? []) own.add(canonical(here.address));
	// Fail the entire lookup on a single unsafe answer. Never dial a translation or mapped IPv6 address.
	for (const { address, family } of addresses) {
		if (isIP(address) !== family || address.includes("%")) return restricted;
		const type = family === 6 ? "ipv6" : "ipv4";
		if (metadata.check(address, type)) return { ok: false, why: "metadata" };
		if (own.has(canonical(address))) return { ok: false, why: "pi" };
		if (family === 6 && !global6.check(address, type)) return restricted;
		if (special.check(address, type)) return restricted;
	}
	return { ok: true, addresses };
}

async function resolve(name: string): Promise<readonly Resolved[]> {
	const family = isIP(name);
	if (family !== 0) return [{ address: name, family: family as 4 | 6 }];
	try {
		// Absolute DNS name: don't append local search domains.
		return (await lookup(`${name}.`, { all: true })) as Resolved[];
	} catch {
		return [];
	}
}
