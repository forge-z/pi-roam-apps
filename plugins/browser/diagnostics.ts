// Only fixed labels and numbers cross the pane socket. Never copy log text, stacks, URLs or request data.
const ERRORS = new Set(["TypeError", "SyntaxError", "RangeError", "ReferenceError", "URIError", "EvalError"]);
const METHODS = new Set(["GET", "POST", "PUT", "DELETE", "PATCH", "HEAD", "OPTIONS"]);
const TYPES = new Set(["Document", "Script", "Stylesheet", "Image", "Font", "Media", "XHR", "Fetch", "Preflight"]);

export class Diagnostics {
	readonly errors: string[] = [];
	readonly network: string[] = [];

	error(
		source: "Console error" | "Assertion failed" | "Uncaught" | "Browser error",
		name?: string,
		line?: number,
	): void {
		const kind = name && ERRORS.has(name) ? ` ${name}` : "";
		const where = line !== undefined && Number.isSafeInteger(line) && line >= 0 ? ` · line ${line + 1}` : "";
		this.errors.unshift(`${source}${kind}${where}`);
		if (this.errors.length > 8) this.errors.pop();
	}

	response(request: string | undefined, type: string, status: number | "blocked" | "failed"): void {
		const method = request?.slice(0, request.indexOf(" "));
		const verb = method && METHODS.has(method) ? method : "HTTP";
		const valid = typeof status === "number" && Number.isInteger(status) && status >= 100 && status <= 599;
		const code = valid || status === "blocked" ? status : "failed";
		this.network.unshift(`${code} · ${verb} · ${TYPES.has(type) ? type : "Other"}`);
		if (this.network.length > 16) this.network.pop();
	}
}
