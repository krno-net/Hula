// Icons drawn from native lines and circles, so they stay sharp at any size and need no uploaded image.
import React from "@rbxts/react";
import type { Rgba } from "../css/values";

const ARROW_HEAD = { left: "L12 5 5 12 12 19", right: "L12 5 19 12 12 19" };
const EYE = "L2.5 12 6 7.8 9 6 12 5.5 15 6 18 7.8 21.5 12 18 16.2 15 18 12 18.5 9 18 6 16.2 2.5 12;O12 12 3";
const BIN = "L4 7 20 7;L6 7 7 20 8 21 16 21 17 20 18 7;L9 7 9 4 15 4 15 7;L10 11 10 17;L14 11 14 17";
const PENCIL = "L4 20 5 15.5 16.5 4 20 7.5 8.5 19 4 20";
const PANEL = "R3 4 18 16 2;L9 4 9 20";
const CROSS = "L6 6 18 18;L18 6 6 18";
const RAYS = "L12 2 12 4;L12 20 12 22;L2 12 4 12;L20 12 22 12;L4.9 4.9 6.3 6.3;L17.7 17.7 19.1 19.1;L4.9 19.1 6.3 17.7;L17.7 6.3 19.1 4.9";

/**
 * Shapes on a 24 x 24 grid with a stroke of 2, separated by ";".
 * L: a line through points. O: a ring (x y radius). D: a dot (x y radius). A: an arc (x y radius from to, in degrees
 * clockwise from the right). R: a rounded box (x y width height radius).
 */
const DRAWINGS: Record<string, string> = {
	check: "L4 12 9 17 20 6",
	x: CROSS,
	close: CROSS,
	plus: "L12 5 12 19;L5 12 19 12",
	minus: "L5 12 19 12",
	"chevron-down": "L6 9 12 15 18 9",
	"chevron-up": "L6 15 12 9 18 15",
	"chevron-left": "L15 6 9 12 15 18",
	"chevron-right": "L9 6 15 12 9 18",
	"chevrons-up-down": "L7 15 12 20 17 15;L7 9 12 4 17 9",
	"arrow-left": `L19 12 5 12;${ARROW_HEAD.left}`,
	"arrow-right": `L5 12 19 12;${ARROW_HEAD.right}`,
	"arrow-up": "L12 19 12 5;L5 12 12 5 19 12",
	"arrow-down": "L12 5 12 19;L5 12 12 19 19 12",
	"arrow-up-right": "L7 17 17 7;L8 7 17 7 17 16",
	"corner-down-left": "L20 5 20 15 5 15;L10 10 5 15 10 20",
	search: "O11 11 7;L20 20 16 16",
	menu: "L4 6 20 6;L4 12 20 12;L4 18 20 18",
	"more-horizontal": "D5 12 1.5;D12 12 1.5;D19 12 1.5",
	"more-vertical": "D12 5 1.5;D12 12 1.5;D12 19 1.5",
	circle: "O12 12 9",
	dot: "D12 12 4",
	info: "O12 12 9;L12 11.5 12 16;D12 8 1.2",
	"alert-circle": "O12 12 9;L12 8 12 12.5;D12 16 1.2",
	"alert-triangle": "L12 4 21 20 3 20 12 4;L12 10 12 14;D12 17 1.2",
	star: "L12 3 14.6 8.9 21 9.6 16.2 13.9 17.6 20.2 12 17 6.4 20.2 7.8 13.9 3 9.6 9.4 8.9 12 3",
	heart: "L12 20 4.5 12.5 3 9 4.5 5.8 7.5 4.6 10.2 5.4 12 7.5 13.8 5.4 16.5 4.6 19.5 5.8 21 9 19.5 12.5 12 20",
	calendar: "R3 5 18 16 2;L3 10 21 10;L8 3 8 7;L16 3 16 7",
	clock: "O12 12 9;L12 7 12 12 15.5 14",
	settings: "O12 12 3;O12 12 7;L12 2.5 12 5;L12 19 12 21.5;L2.5 12 5 12;L19 12 21.5 12;L5.3 5.3 7 7;L17 17 18.7 18.7;L5.3 18.7 7 17;L17 7 18.7 5.3",
	"sliders-horizontal": "L4 7 20 7;L4 17 20 17;D9 7 3;D15 17 3",
	user: "O12 8 4;L4 21 5 17.5 8 15.5 16 15.5 19 17.5 20 21",
	users: "O9 8 4;L2 21 3 17.5 6 15.5 12 15.5 15 17.5 16 21;L16 4.5 18.5 6 18.5 10 16 11.5;L18 15.8 21 17.8 22 21",
	sun: `O12 12 4;${RAYS}`,
	moon: "L20.5 14 17 15.2 13 14.2 10 11 9 7 10.2 3.5 6.5 5.2 4 8.5 3.3 12.5 4.6 16.8 8 20 12.3 20.8 16.8 19.2 19.6 16.3 20.5 14",
	panel: PANEL,
	sidebar: PANEL,
	loader: "A12 12 9 -60 210",
	spinner: "A12 12 9 -60 210",
	copy: "R9 9 12 12 2;L6 15 4 15 3 14 3 4 4 3 14 3 15 4 15 6",
	trash: BIN,
	"trash-2": BIN,
	edit: PENCIL,
	pencil: PENCIL,
	home: "L3 11.5 12 4 21 11.5;L6 9.5 6 20 18 20 18 9.5",
	shield: "L12 3 20 6 20 12 17.5 17 12 21 6.5 17 4 12 4 6 12 3",
	lock: "R5 11 14 10 2;L8 11 8 8;A12 8 4 180 360;L16 8 16 11",
	unlock: "R5 11 14 10 2;L8 11 8 7;A12 7 4 180 340",
	eye: EYE,
	"eye-off": `${EYE};L4 4 20 20`,
	bell: "L6 17 6 10;A12 10 6 180 360;L18 10 18 17;L4 17 20 17;L10.5 21 13.5 21",
	bookmark: "L6 21 6 4 7 3 17 3 18 4 18 21 12 17 6 21",
	play: "L7 4 19 12 7 20 7 4",
	pause: "L9 5 9 19;L15 5 15 19",
	square: "R4 4 16 16 2",
	"rotate-ccw": "A12 12 8 -160 140;L4 4 4 9 9 9",
	"refresh-cw": "A12 12 8 40 340;L20 4 20 9 15 9",
	globe: "O12 12 9;L3 12 21 12;L12 3 15 7 16 12 15 17 12 21 9 17 8 12 9 7 12 3",
	folder: "L3 19 3 5 9 5 11 8 21 8 21 19 3 19",
	file: "L14 3 5 3 5 21 19 21 19 8 14 3 14 8 19 8",
	zap: "L13 2.5 4 14 11 14 10 21.5 20 10 13 10 13 2.5",
	target: "O12 12 9;O12 12 4;D12 12 1",
	crosshair: "O12 12 8;L12 2 12 7;L12 17 12 22;L2 12 7 12;L17 12 22 12",
	compass: "O12 12 9;L15.5 8.5 13.5 13.5 8.5 15.5 10.5 10.5 15.5 8.5",
	"map-pin": "A12 10 7 180 360;L5 10 7 14.5 12 21 17 14.5 19 10;O12 10 2.5",
	"layout-grid": "R4 4 6 6 1;R14 4 6 6 1;R4 14 6 6 1;R14 14 6 6 1",
	layers: "L12 3 21 8 12 13 3 8 12 3;L3 13 12 18 21 13",
	"maximize-2": "L14 4 20 4 20 10;L20 4 13.5 10.5;L10 20 4 20 4 14;L4 20 10.5 13.5",
	music: "L9 18 9 5 20 3 20 16;O6.5 18 2.5;O17.5 16 2.5",
	"volume-2": "L4 9 8 9 13 5 13 19 8 15 4 15 4 9;A13 12 4 -50 50;A13 12 8 -50 50",
	package: "L12 3 20 7.5 20 16.5 12 21 4 16.5 4 7.5 12 3;L4 7.5 12 12 20 7.5;L12 12 12 21",
	gift: "R3 7 18 4 1;L5 11 5 21 19 21 19 11;L12 7 12 21;L12 7 8.5 3.5 7 5 8 7;L12 7 15.5 3.5 17 5 16 7",
	trophy: "L7 4 17 4 17 9 15 13 12 14 9 13 7 9 7 4;L7 6 4 6 4 9 7 11;L17 6 20 6 20 9 17 11;L12 14 12 20;L8 20 16 20",
	backpack: "L6 21 5 20 5 10 8 6 16 6 19 10 19 20 18 21 6 21;L9 6 9 3 15 3 15 6;L8 14 16 14",
	"shopping-cart": "L2 3 5 3 8 15 18 15 20.5 7 6 7;D9 19.5 1.6;D17 19.5 1.6",
};

export const DRAWN_ICON_NAMES: readonly string[] = (() => {
	const names: string[] = [];
	for (const [name] of pairs(DRAWINGS)) names.push(name as string);
	names.sort();
	return names;
})();

type Shape = { kind: string; at: number[] };
const parsed = new Map<string, Shape[]>();

function shapesOf(name: string): Shape[] {
	let shapes = parsed.get(name);
	if (shapes === undefined) {
		shapes = [];
		for (const part of (DRAWINGS[name] ?? "").split(";")) {
			const at: number[] = [];
			for (const [value] of part.sub(2).gmatch("%-?%d*%.?%d+")) at.push(tonumber(value)!);
			shapes.push({ kind: part.sub(1, 1), at });
		}
		parsed.set(name, shapes);
	}
	return shapes;
}

export function hasDrawing(name: string): boolean {
	return DRAWINGS[name] !== undefined;
}

/** One icon, centered in its parent. `size` is in CSS pixels, `scale` turns those into screen pixels. */
export function DrawnIcon({ name, size, scale, color }: { name: string; size: number; scale: number; color: Rgba }) {
	// Offsets lose their fractions in Roblox, so places and lengths are shares of the icon.
	const share = (length: number) => length / 24;
	// Whole screen pixels keep every line equally thick, wherever it lands.
	const stroke = (math.max(math.round((size / 12) * scale), 1) / scale / size) * 24;
	const parts: React.Element[] = [];
	const place = (x: number, y: number) => UDim2.fromScale(share(x), share(y));
	const line = (x1: number, y1: number, x2: number, y2: number) => {
		const [dx, dy] = [x2 - x1, y2 - y1];
		parts.push(
			<frame
				key={`${parts.size()}`}
				AnchorPoint={new Vector2(0.5, 0.5)}
				Position={place((x1 + x2) / 2, (y1 + y2) / 2)}
				Size={UDim2.fromScale(share(math.sqrt(dx * dx + dy * dy) + stroke), share(stroke))}
				Rotation={math.deg(math.atan2(dy, dx))}
				BackgroundColor3={color[0]}
				BackgroundTransparency={1 - color[1]}
				BorderSizePixel={0}
			>
				<uicorner CornerRadius={new UDim(0.5, 0)} />
			</frame>,
		);
	};
	const outline = (x: number, y: number, width: number, height: number, radius: UDim) =>
		parts.push(
			<frame
				key={`${parts.size()}`}
				AnchorPoint={new Vector2(0.5, 0.5)}
				Position={place(x, y)}
				Size={UDim2.fromScale(share(width - stroke), share(height - stroke))}
				BackgroundTransparency={1}
			>
				<uicorner CornerRadius={radius} />
				<uistroke Thickness={(stroke / 24) * size} Color={color[0]} Transparency={1 - color[1]} />
			</frame>,
		);
	const dot = (radius: number) => share(math.max(radius * 2, stroke));
	for (const { kind, at } of shapesOf(name)) {
		if (kind === "L") {
			for (let i = 2; i < at.size(); i += 2) line(at[i - 2], at[i - 1], at[i], at[i + 1]);
		} else if (kind === "O") {
			outline(at[0], at[1], at[2] * 2 + 2, at[2] * 2 + 2, new UDim(0.5, 0));
		} else if (kind === "R") {
			outline(at[0] + at[2] / 2, at[1] + at[3] / 2, at[2] + 2, at[3] + 2, new UDim(0, math.max(((at[4] - stroke / 2) / 24) * size, 0)));
		} else if (kind === "D") {
			parts.push(
				<frame
					key={`${parts.size()}`}
					AnchorPoint={new Vector2(0.5, 0.5)}
					Position={place(at[0], at[1])}
					Size={UDim2.fromScale(dot(at[2]), dot(at[2]))}
					BackgroundColor3={color[0]}
					BackgroundTransparency={1 - color[1]}
					BorderSizePixel={0}
				>
					<uicorner CornerRadius={new UDim(0.5, 0)} />
				</frame>,
			);
		} else if (kind === "A") {
			const [x, y, radius, from, to] = at;
			const steps = math.ceil((to - from) / 24);
			const point = (i: number) => {
				const turn = math.rad(from + ((to - from) * i) / steps);
				return [x + math.cos(turn) * radius, y + math.sin(turn) * radius] as const;
			};
			for (let i = 1; i <= steps; i++) {
				const [x1, y1] = point(i - 1);
				const [x2, y2] = point(i);
				line(x1, y1, x2, y2);
			}
		}
	}
	return (
		<frame AnchorPoint={new Vector2(0.5, 0.5)} Position={UDim2.fromScale(0.5, 0.5)} Size={UDim2.fromOffset(size, size)} BackgroundTransparency={1}>
			{parts}
		</frame>
	);
}
