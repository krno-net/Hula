// The same commands serve local agents with shell access and the stdio MCP adapter.
import { baseline, compareSaved, save } from "./evidence.mjs";
import { exchange } from "../bridge/agent-bridge.mjs";
import { record, replay, sendInput } from "./agent-flows.mjs";
import { encodeImage } from "./agent-image.mjs";
import { audit, validateLayout } from "./agent-report.mjs";
import { checkCoverage, devices, limits, localActions, parseAction, studioActions } from "../protocol.mjs";

export { agentKeys, maxTextBytes, parseAction, validText } from "../protocol.mjs";

const errors = {
	ERR_DEVICE: "Preview device unavailable. Check the Studio plugin and active preset.",
	ERR_CHANGED: "Preview changed or is still loading. Wait for the dock to settle and retry.",
	ERR_BOUNDS: `Keep both coordinates inside the dock. Scroll steps must be nonzero and between -${limits.maxWheel} and ${limits.maxWheel}.`,
	ERR_INPUT: "Studio could not send test input to the preview window.",
	ERR_FOCUS: "Focus an editable text box in the preview first.",
	ERR_OVERLAY: "Close the inspector picker or dismiss the error overlay before sending input.",
	ERR_CAPTURE_PERMISSION: "Allow screenshot capture in Studio, then retry.",
	ERR_CAPTURE_SIZE: "Shrink the dock below the viewport dimensions and two million pixels.",
	ERR_CAPTURE_GUARD: "Studio did not capture the full preview boundary. No screenshot was saved.",
	ERR_CAPTURE_UNAVAILABLE: "Studio viewport capture unavailable. Check Studio permissions or use agent inspect.",
	ERR_TOO_LARGE: "The preview exceeded the inspection budget. Preview a smaller component.",
};

const localHandlers = {
	compare: ({ cwd }) => compareSaved(cwd),
	record: ({ cwd, cmd }) => record(cwd, cmd.mode),
	replay: ({ cwd, send }) => replay(cwd, send),
	audit: inspectLocal,
	snapshot: inspectLocal,
	verify: inspectLocal,
};
checkCoverage(localActions, localHandlers, "local handlers");

export async function runAgent(cwd, args, request, inline) {
	return runCommand(cwd, parseAction(args), request, inline);
}

export async function runCommand(cwd, cmd, request = exchange, inline = false) {
	if (Object.hasOwn(localActions, cmd.action)) return localHandlers[cmd.action]({ cwd, cmd, query, send });
	return sendInput(cwd, cmd, send);

	async function query(cmd) {
		if (!Object.hasOwn(studioActions, cmd.action)) throw new Error("Unknown Studio action.");
		const reply = await request(cwd, cmd);
		if (reply?.error) throw new Error(Object.hasOwn(errors, reply.error) ? errors[reply.error] : "Studio rejected the request.");
		return reply;
	}

	async function send(cmd) {
		const reply = await query(cmd);
		if (cmd.action === "audit-devices") {
			if (!reply || Object.keys(reply).length !== devices.length || !devices.every((name) => Object.hasOwn(reply, name))) {
				throw new Error("Incomplete Studio device audit.");
			}
			return { devices: devices.map((name) => ({ name, ...summarize(validateLayout(reply[name])) })) };
		}
		const layout = validateLayout(reply);
		const report = summarize(layout);
		if (cmd.action === "screenshot") {
			const image = encodeImage(layout.width, layout.height, reply.rgba);
			return { ...report, ...save(cwd, layout, { image }), ...(inline && { pngBase64: image.toString("base64") }) };
		}
		return { ...report, ...(cmd.action === "device" && { device: cmd.name }), nodes: layout.nodes };
	}
}

async function inspectLocal({ cwd, cmd, query }) {
	const before = cmd.action === "verify" ? baseline(cwd) : undefined;
	const layout = validateLayout(await query({ action: "inspect" }));
	const report = summarize(layout);
	if (cmd.action === "audit") return report;
	return { ...report, ...save(cwd, layout, { before }) };
}

function summarize(layout) {
	const { width, height, truncated, nodes } = layout;
	return { source: "studio-dock", width, height, truncated, count: nodes.length, ...audit(layout) };
}
