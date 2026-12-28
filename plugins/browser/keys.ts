// A key by name ("Enter", "Control+a") as the DevTools protocol dispatches it.

type Key = { readonly key: string; readonly code: string; readonly vk: number };

const NAMED: Readonly<Record<string, number>> = {
	Enter: 13,
	Tab: 9,
	Escape: 27,
	Backspace: 8,
	Delete: 46,
	Space: 32,
	Home: 36,
	End: 35,
	PageUp: 33,
	PageDown: 34,
	ArrowLeft: 37,
	ArrowUp: 38,
	ArrowRight: 39,
	ArrowDown: 40,
};

const MODIFIERS: Readonly<Record<string, number>> = { Alt: 1, Control: 2, Ctrl: 2, Meta: 4, Shift: 8 };

/** The two key events of `name`, or `undefined` for a key not known. */
export function keyEvents(name: string): readonly [object, object] | undefined {
	// A plus sign alone, or after a modifier ("Control++"), is a key.
	const parts = name.length === 1 ? [name] : name.split(/\+(?=.)/);
	const last = parts.pop()!;
	let modifiers = 0;
	for (const part of parts) {
		if (!Object.hasOwn(MODIFIERS, part)) return undefined;
		modifiers |= MODIFIERS[part]!;
	}
	const key = keyOf(last);
	if (key === undefined) return undefined;
	const base = { key: key.key, code: key.code, windowsVirtualKeyCode: key.vk, modifiers };
	const text = keyText(key.key, modifiers);
	return [
		{ ...base, type: text === undefined ? "rawKeyDown" : "keyDown", ...(text === undefined ? {} : { text }) },
		{ ...base, type: "keyUp" },
	];
}

function keyOf(name: string): Key | undefined {
	if (Object.hasOwn(NAMED, name)) return { key: name === "Space" ? " " : name, code: name, vk: NAMED[name] };
	const fn = /^F([1-9]|1[0-2])$/.exec(name);
	if (fn !== null) return { key: name, code: name, vk: 111 + Number(fn[1]) };
	if ([...name].length !== 1) return undefined;
	const upper = name.toUpperCase();
	if (/^[A-Z]$/.test(upper)) return { key: name, code: `Key${upper}`, vk: upper.charCodeAt(0) };
	if (/^\d$/.test(name)) return { key: name, code: `Digit${name}`, vk: name.charCodeAt(0) };
	return { key: name, code: "", vk: 0 };
}

/** A printable key or Enter writes text unless Control, Alt or Meta makes it a shortcut. */
export function keyText(key: string, modifiers: number): string | undefined {
	const text = key === "Enter" ? "\r" : [...key].length === 1 ? key : undefined;
	return (modifiers & 7) === 0 ? text : undefined;
}
