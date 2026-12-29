// Read what is on screen: one record per visible object, with exact fractional geometry.
import { GuiObject, Instance, ScrollingFrame, TextBox, TextLabel } from "../index";
import { ImageLabel } from "../src/instances";
import type { Color3 } from "../src/datatypes";

export interface ElementInfo {
	tag: string;
	id?: string;
	classes: string;
	/** The author marked it as decoration with aria-hidden. */
	hidden?: boolean;
	computed?: { props: ReadonlyMap<string, string> };
}

export interface Box {
	x: number;
	y: number;
	w: number;
	h: number;
}

export interface LabNode extends Box {
	key: number;
	/** Key of the closest listed ancestor, or 0. */
	parent: number;
	kind: string;
	name: string;
	tag?: string;
	id?: string;
	classes?: string;
	/** Product of the group transparency above and on this object. */
	opacity: number;
	fill: string;
	fillAlpha: number;
	/** Colours of a gradient fill. */
	gradient?: string[];
	/** The gradient fades out somewhere. */
	fades?: boolean;
	stroke?: { color: string; alpha: number; width: number };
	radius: number;
	rotation: number;
	scale: number;
	/** Visible part after every clipping ancestor. */
	visible: Box;
	scrolls: boolean;
	active: boolean;
	disabled?: boolean;
	/** Inside aria-hidden="true": decoration that no one has to read or use. */
	hidden?: boolean;
	/** Order of drawing, from back to front. */
	paint: number;
	/** False when it is placed by position instead of by its row or column. */
	flows: boolean;
	text?: string;
	placeholder?: boolean;
	size?: number;
	weight?: number;
	font?: string;
	ink?: string;
	inkAlpha?: number;
	fits?: boolean;
	align?: string;
	wrapped?: boolean;
	/** Long text ends in dots on purpose. */
	truncates?: boolean;
	image?: string;
	/** Shows one area of a larger sheet. */
	sprite?: boolean;
	scrollY?: number;
	scrollMax?: number;
}

export function hex(color: Color3): string {
	const part = (value: number) => Math.round(Math.min(Math.max(value, 0), 1) * 255).toString(16).padStart(2, "0");
	return "#" + part(color.R) + part(color.G) + part(color.B);
}

const round = (value: number) => Math.round(value * 1000) / 1000;

function intersect(a: Box, b: Box): Box {
	const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
	return { x, y, w: Math.max(Math.min(a.x + a.w, b.x + b.w) - x, 0), h: Math.max(Math.min(a.y + a.h, b.y + b.h) - y, 0) };
}

/** Siblings draw by ZIndex, then in the order they were added. */
export function paintOrder(root: Instance): Map<Instance, number> {
	const order = new Map<Instance, number>();
	let next = 0; // The session turns Map.size into a method.
	const visit = (node: Instance) => {
		order.set(node, next++);
		const z = (child: Instance) => (child instanceof GuiObject ? child.ZIndex : 1);
		for (const child of [...node.Children].sort((a, b) => z(a) - z(b))) visit(child);
	};
	visit(root);
	return order;
}

export class Reader {
	private readonly keys = new WeakMap<Instance, number>();
	private readonly instances = new Map<number, WeakRef<Instance>>();
	private last = 0;

	constructor(private readonly describe: (gui: GuiObject) => ElementInfo | undefined) {}

	keyOf(node: Instance): number {
		let key = this.keys.get(node);
		if (!key) {
			this.keys.set(node, (key = ++this.last));
			this.instances.set(key, new WeakRef(node));
		}
		return key;
	}

	instanceOf(key: number): Instance | undefined {
		return this.instances.get(key)?.deref();
	}

	read(root: Instance, viewport: { width: number; height: number }): LabNode[] {
		const nodes: LabNode[] = [];
		const order = paintOrder(root);
		const screen = { x: 0, y: 0, w: viewport.width, h: viewport.height };
		const visit = (item: Instance, parent: number, opacity: number, scale: number, clip: Box, art?: boolean) => {
			if (!(item instanceof GuiObject)) {
				for (const child of item.Children) visit(child, parent, opacity, scale, clip, art);
				return;
			}
			if (!item.Visible) return;
			const raw = item as GuiObject & { GroupTransparency?: number; Interactable?: boolean };
			const shown = opacity * (1 - (raw.GroupTransparency ?? 0));
			let own = scale;
			let radius = 0;
			let stroke: LabNode["stroke"];
			let gradient: string[] | undefined;
			let fades: boolean | undefined;
			for (const child of item.Children) {
				const part = child as unknown as Record<string, any>;
				if (child.ClassName === "UIScale") own *= part.Scale;
				if (child.ClassName === "UICorner") radius = part.CornerRadius.Scale * Math.min(item.AbsoluteSize.X, item.AbsoluteSize.Y) + part.CornerRadius.Offset * own;
				if (child.ClassName === "UIGradient" && part.Enabled !== false && part.Color?.Keypoints) {
					gradient = part.Color.Keypoints.map(({ Value }: { Value: Color3 }) => hex(Value));
					fades = part.Transparency?.Keypoints?.some(({ Value }: { Value: number }) => Value > 0.02) || undefined;
				}
				if (child.ClassName === "UIStroke" && part.Enabled !== false && part.Transparency < 1) {
					stroke = { color: hex(part.Color), alpha: round(1 - part.Transparency), width: round(part.Thickness * own) };
				}
			}
			const box = { x: round(item.AbsolutePosition.X), y: round(item.AbsolutePosition.Y), w: round(item.AbsoluteSize.X), h: round(item.AbsoluteSize.Y) };
			const info = this.describe(item);
			const hidden = art || info?.hidden || undefined;
			const node: LabNode = {
				key: this.keyOf(item), parent, kind: item.ClassName, name: item.Name, ...box,
				tag: info?.tag, id: info?.id, classes: info?.classes || undefined, hidden,
				opacity: round(shown), fill: hex(item.BackgroundColor3), fillAlpha: round(1 - item.BackgroundTransparency),
				gradient, fades, stroke, radius: round(Math.min(radius, Math.min(box.w, box.h) / 2)), rotation: round(item.Rotation), scale: round(own),
				visible: intersect(box, clip), scrolls: item instanceof ScrollingFrame,
				paint: order.get(item) ?? 0, flows: !["absolute", "fixed"].includes(info?.computed?.props.get("position") ?? ""),
				active: item.Active && raw.Interactable !== false && !["Frame", "CanvasGroup"].includes(item.ClassName),
			};
			if (raw.Interactable === false) node.disabled = true;
			if (item instanceof TextLabel) {
				const typed = item.Text !== "" || !(item instanceof TextBox);
				node.text = (typed ? item.Text : item.PlaceholderText).replace(item.RichText ? /<[^>]+>/g : /$^/, "").slice(0, 200);
				node.placeholder = typed ? undefined : true;
				node.size = round(item.TextSize * own);
				node.weight = item.FontFace.Weight.Value;
				node.font = item.FontFace.Family.replace(/^.*\/|\.json$/g, "");
				node.ink = hex(typed ? item.TextColor3 : (item as TextBox).PlaceholderColor3);
				node.inkAlpha = round(1 - item.TextTransparency);
				node.fits = item.TextFits;
				node.align = item.TextXAlignment.Name;
				node.wrapped = item.TextWrapped;
				node.truncates = (item.TextTruncate.Name === "AtEnd" && !item.TextWrapped) || undefined;
			}
			if (item instanceof ImageLabel && item.Image) {
				node.image = item.Image;
				node.sprite = item.ImageRectSize.X > 0 || undefined;
				node.ink = hex(item.ImageColor3);
				node.inkAlpha = round(1 - item.ImageTransparency);
			}
			if (item instanceof ScrollingFrame) {
				node.scrollY = round(item.CanvasPosition.Y);
				node.scrollMax = Math.max(round(item.AbsoluteCanvasSize.Y - item.AbsoluteWindowSize.Y), 0);
			}
			nodes.push(node);
			// The strokes of a drawn icon are one picture to the eye.
			if (info?.tag === "svg" && !node.text && !node.image && item.Children.some((child) => child instanceof GuiObject)) {
				node.image = "drawn icon";
				return;
			}
			const inner = item.ClipsDescendants || item.ClassName === "CanvasGroup" ? node.visible : clip;
			for (const child of item.Children) visit(child, node.key, shown, own, inner, hidden);
		};
		visit(root, 0, 1, 1, screen);
		return nodes;
	}
}
