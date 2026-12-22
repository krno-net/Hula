// Lossless PNG encoding for the guarded RGBA region returned by Studio.
import { deflateSync } from "node:zlib";
import { limits } from "../protocol.mjs";

export function encodeImage(width, height, rgba) {
	if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 ||
		width * height > limits.maxCapturePixels || typeof rgba !== "string" || rgba.length !== 4 * Math.ceil(width * height * 4 / 3)) {
		throw new Error("Missing or invalid Studio pixels.");
	}
	const bytes = Buffer.from(rgba, "base64");
	if (bytes.length !== width * height * 4) throw new Error("Truncated Studio image.");
	const stride = width * 4;
	const rows = Buffer.alloc((stride + 1) * height);
	for (let i = 0; i < height; i++) bytes.copy(rows, i * (stride + 1) + 1, i * stride, (i + 1) * stride);
	const header = Buffer.alloc(13);
	header.writeUInt32BE(width, 0);
	header.writeUInt32BE(height, 4);
	header[8] = 8;
	header[9] = 6;
	return Buffer.concat([
		Buffer.from("89504e470d0a1a0a", "hex"), chunk("IHDR", header),
		chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0)),
	]);
}

const crcTable = Array.from({ length: 256 }, (_, value) => {
	for (let i = 0; i < 8; i++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
	return value;
});

function chunk(name, data) {
	const output = Buffer.alloc(data.length + 12);
	output.writeUInt32BE(data.length);
	output.write(name, 4);
	data.copy(output, 8);
	let crc = 0xffffffff;
	for (let i = 4; i < data.length + 8; i++) crc = (crc >>> 8) ^ crcTable[(crc ^ output[i]) & 255];
	output.writeUInt32BE((crc ^ 0xffffffff) >>> 0, data.length + 8);
	return output;
}
