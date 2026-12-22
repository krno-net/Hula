// Read the same bundled protocol that Rojo embeds in the plugin.
import { readFileSync } from "node:fs";

const protocol = JSON.parse(readFileSync(new URL("./protocol.json", import.meta.url), "utf8"));
export const { devices, keys: agentKeys, limits, recordable, recordModes } = protocol;
export const actions = { ...protocol.actions, ...protocol.localActions };
export const { maxTextBytes } = limits;

const pixel = { type: "integer", minimum: 0, maximum: limits.maxDimension - 1 };
export const fields = {
	x: pixel, y: pixel, toX: pixel, toY: pixel,
	wheel: { type: "integer", minimum: -limits.maxWheel, maximum: limits.maxWheel, not: { const: 0 } },
	key: { type: "string", enum: agentKeys },
	name: { type: "string", enum: devices },
	mode: { type: "string", enum: recordModes },
	text: { type: "string", minLength: 1, maxLength: maxTextBytes },
};

export function validArgument(schema, value) {
	if (schema.enum) return schema.enum.includes(value);
	if (schema.type === "string") return validText(value);
	return Number.isInteger(value) && value >= schema.minimum && value <= schema.maximum && value !== schema.not?.const;
}

export function validText(value) {
	return typeof value === "string" && value.length > 0 && value.length <= maxTextBytes &&
		Buffer.byteLength(value) <= maxTextBytes && !/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/u.test(value);
}
