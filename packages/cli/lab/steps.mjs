// One small language for input, shared by the command line and the MCP tools.
const limits = { steps: 40, text: 400, ms: 10000, pixels: 20000, size: 4096 };
export const devices = { mobile: [390, 844], tablet: [768, 1024], desktop: [1280, 720], wide: [1920, 1080] };
export const keys = ["Return", "Escape", "Tab", "Space", "Backspace", "Up", "Down", "Left", "Right", "Home", "End", "PageUp", "PageDown"];
export const grammar = `click <target> | hover <target> | press <target> | focus <target> | release | rightclick <target> | drag <target> to <target> [in <ms>] | drag <target> by <x>,<y> [in <ms>] | scroll <target> <pixels, positive is down> | type <text> | key <${keys.slice(0, 5).join("|")}|A...> | wait <ms> | resize <${Object.keys(devices).join("|")}|WxH> | remount`;

export function parseSize(text) {
	if (Object.hasOwn(devices, text)) return devices[text];
	const match = /^(\d{2,4})x(\d{2,4})$/.exec(text);
	const size = match && [Number(match[1]), Number(match[2])];
	if (!size || size.some((value) => value < 100 || value > limits.size)) throw new Error(`Use ${Object.keys(devices).join(", ")} or WIDTHxHEIGHT, each from 100 to ${limits.size}.`);
	return size;
}

function number(text, limit, name) {
	const value = Number(text);
	if (!/^-?\d+(\.\d+)?$/.test(text) || Math.abs(value) > limit) throw new Error(`${name} must be a number up to ${limit}.`);
	return value;
}

const unquote = (text) => text.replace(/^(["'])(.*)\1$/s, "$2");

export function parseStep(line) {
	if (typeof line !== "string" || line.length > limits.text) throw new Error(`Each step is one line of at most ${limits.text} characters.`);
	const [, verb, rest] = /^\s*([a-z]+)\s*(.*?)\s*$/is.exec(line) ?? [];
	const action = verb?.toLowerCase();
	const wrong = () => new Error(`Cannot read the step "${line}". Steps: ${grammar}`);
	switch (action) {
		case "click": case "hover": case "press": case "rightclick": case "focus":
			if (!rest) throw wrong();
			return { do: action, target: rest };
		case "release": case "remount":
			if (rest) throw wrong();
			return { do: action };
		case "drag": {
			const [, body, ms] = /^(.*?)(?:\s+in\s+(\d+)(?:\s*ms)?)?$/s.exec(rest);
			const timing = ms ? { ms: number(ms, limits.ms, "Drag time") } : {};
			const by = /^(.+?)\s+by\s+(-?\d+)\s*,\s*(-?\d+)$/s.exec(body);
			if (by) return { do: action, target: by[1], by: [number(by[2], limits.size, "Distance"), number(by[3], limits.size, "Distance")], ...timing };
			const to = /^(.+?)\s+to\s+(.+)$/s.exec(body);
			if (!to) throw wrong();
			return { do: action, target: to[1], to: to[2], ...timing };
		}
		case "scroll": {
			const match = /^(.+?)\s+(-?\d+)$/s.exec(rest);
			if (!match) throw wrong();
			return { do: action, target: match[1], pixels: number(match[2], limits.pixels, "Scroll distance") };
		}
		case "type":
			if (!rest) throw wrong();
			return { do: action, text: unquote(rest) };
		case "key":
			if (!keys.includes(rest) && !/^[A-Z]$/.test(rest)) throw new Error(`Unknown key "${rest}". Use ${keys.join(", ")} or a letter A to Z.`);
			return { do: action, key: rest };
		case "wait":
			return { do: action, ms: Math.max(number(rest.replace(/\s*ms$/, ""), limits.ms, "Wait"), 0) };
		case "resize": {
			const [width, height] = parseSize(rest);
			return { do: action, width, height };
		}
	}
	throw wrong();
}

/** A list of lines, or one string with steps separated by semicolons or new lines. */
export function parseSteps(input) {
	const lines = (Array.isArray(input) ? input : (input ?? "").split(/;|\n/)).filter((line) => typeof line !== "string" || line.trim());
	if (lines.length > limits.steps) throw new Error(`Send at most ${limits.steps} steps at once.`);
	return lines.map(parseStep);
}
