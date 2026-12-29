/** Static 16px outlines and a 32px profile picture for the sidebar. Controls supply their own labels. */
import React from "@rbxts/react";
import { Hula } from "@hula/core";

const part = "position: absolute; pointer-events: none";

export function SidebarIcon({ name }: { name: keyof typeof drawings }) {
	const color = name === "workspace" ? "var(--sidebar-primary-foreground)" : "var(--sidebar-foreground)";
	return (
		<div aria-hidden="true" style={`position: relative; width: 16px; height: 16px; flex-shrink: 0; pointer-events: none; color: ${color}`}>
			{drawings[name]}
		</div>
	);
}

export function SidebarAvatar() {
	const { white, sky, blue, navy, pink, magenta, purple, hair } = avatarColors;
	return (
		<div
			aria-hidden="true"
			style={`position: relative; width: 32px; height: 32px; flex-shrink: 0; pointer-events: none; overflow: hidden; border-radius: 9999px; background-color: ${magenta}`}
		>
			{fill(10, -6, 26, 18, sky, 9)}
			{fill(22, 11, 14, 8, blue, 4)}
			{fill(-4, 17, 40, 16, purple)}
			{fill(4, 23, 24, 14, navy, 6)}
			{fill(13, 22, 6, 10, white)}
			{fill(15, 24, 2, 8, navy)}
			{fill(7, 3, 17, 15, hair, 7, -8)}
			{fill(8, 6, 16, 18, pink, 7, -8)}
			{fill(9, 11, 16, 1, navy, 0, 8)}
			{lens(10, 10)}
			{lens(18, 11)}
			{fill(14, 20, 5, 1, magenta, 0, -8)}
		</div>
	);
}

// The theme has no pink or purple, so both are mixed from its red, blue and white.
const avatarColors = {
	white: "var(--sidebar-primary-foreground)",
	sky: "var(--chart-1)",
	blue: "var(--chart-2)",
	navy: "color-mix(in oklch, var(--chart-5) 50%, black)",
	pink: "color-mix(in oklch, var(--destructive) 38%, var(--sidebar-primary-foreground))",
	magenta: "color-mix(in oklch, var(--destructive) 65%, var(--chart-3))",
	purple: "color-mix(in oklch, var(--destructive) 35%, var(--chart-5))",
	hair: "color-mix(in oklch, var(--destructive) 45%, black)",
};

function lens(left: number, top: number) {
	const colors = `background-color: ${avatarColors.sky}; border: 1px solid ${avatarColors.navy}`;
	return <div style={`${part}; ${box(left, top, 6, 5)}; ${colors}; border-radius: 2px`} />;
}

function box(left: number, top: number, width: number, height: number) {
	return `left: ${left}px; top: ${top}px; width: ${width}px; height: ${height}px`;
}

function outline(left: number, top: number, width: number, height: number, radius = 2) {
	return <div style={`${part}; ${box(left, top, width, height)}; border: 1px solid currentColor; border-radius: ${radius}px`} />;
}

function fill(left: number, top: number, width: number, height: number, color = "currentColor", radius = 0, angle = 0) {
	const look = `background-color: ${color}; border-radius: ${radius}px; rotate: ${angle}deg`;
	return <div style={`${part}; ${box(left, top, width, height)}; ${look}`} />;
}

// Keeps offsets on whole pixels: center y on .5, and x on .5 for odd lengths or a whole pixel for even ones.
function stroke(x: number, y: number, length: number, angle: number) {
	return fill(x - length / 2, y - 0.5, length, 1, "currentColor", 0, angle);
}

// Shows part of an outline, for shapes with an open side.
function clip(left: number, top: number, width: number, height: number, content: React.Element) {
	return <div style={`${part}; ${box(left, top, width, height)}; overflow: hidden`}>{content}</div>;
}

const drawings = {
	workspace: <>
		{fill(4, 1, 8, 1)}
		{fill(3, 4, 10, 1)}
		{outline(1, 7, 14, 8)}
	</>,
	switch: <>
		{stroke(5.5, 4.5, 7, -45)}
		{stroke(9.5, 4.5, 7, 45)}
		{stroke(5.5, 11.5, 7, 45)}
		{stroke(9.5, 11.5, 7, -45)}
	</>,
	panel: <>
		{outline(1, 1, 14, 14)}
		{fill(5, 2, 1, 12)}
	</>,
	playground: <>
		{outline(1, 1, 14, 14)}
		{stroke(5.5, 5.5, 3, 45)}
		{stroke(5.5, 7.5, 3, -45)}
		{fill(8, 9, 4, 1)}
	</>,
	models: <>
		{fill(5, 2, 4, 1)}
		{fill(8, 3, 1, 2)}
		{outline(2, 5, 12, 9)}
		{fill(0, 9, 2, 1)}
		{fill(14, 9, 2, 1)}
		{fill(5, 8, 1, 3)}
		{fill(10, 8, 1, 3)}
	</>,
	docs: <>
		{outline(0, 2, 8, 11)}
		{outline(7, 2, 8, 11)}
		{fill(7, 4, 1, 11)}
	</>,
	settings: <>
		{outline(1, 2, 5, 5, 3)}
		{fill(6, 4, 9, 1)}
		{fill(1, 11, 9, 1)}
		{outline(10, 9, 5, 5, 3)}
	</>,
	right: <>
		{stroke(7.5, 5.5, 7, 45)}
		{stroke(7.5, 9.5, 7, -45)}
	</>,
	down: <>
		{stroke(5.5, 7.5, 7, 45)}
		{stroke(9.5, 7.5, 7, -45)}
	</>,
	upgrade: <>
		{stroke(7.5, 4.5, 5, 68)}
		{stroke(10.5, 7.5, 5, 22)}
		{stroke(10.5, 9.5, 5, -22)}
		{stroke(7.5, 12.5, 5, -68)}
		{stroke(5.5, 12.5, 5, 68)}
		{stroke(2.5, 9.5, 5, 22)}
		{stroke(2.5, 7.5, 5, -22)}
		{stroke(5.5, 4.5, 5, -68)}
		{fill(12, 2, 3, 1)}
		{fill(13, 1, 1, 3)}
		{fill(1, 13, 2, 2, "currentColor", 1)}
	</>,
	account: <>
		{fill(5, 1, 6, 1)}
		{stroke(12.5, 3.5, 5, 45)}
		{fill(14, 5, 1, 6)}
		{stroke(12.5, 12.5, 5, -45)}
		{fill(5, 14, 6, 1)}
		{stroke(3.5, 12.5, 5, 45)}
		{fill(1, 5, 1, 6)}
		{stroke(3.5, 3.5, 5, -45)}
		{stroke(6.5, 8.5, 3, 45)}
		{stroke(9.5, 7.5, 5, -45)}
	</>,
	billing: <>
		{outline(1, 2, 14, 12)}
		{fill(2, 6, 12, 1)}
	</>,
	notifications: <>
		{clip(4, 1, 8, 8, outline(0, 0, 8, 14, 4))}
		{stroke(3.5, 10.5, 3, -56)}
		{stroke(12.5, 10.5, 3, 56)}
		{fill(2, 12, 12, 1)}
		{fill(7, 14, 2, 1)}
	</>,
	logout: <>
		{clip(1, 1, 5, 13, outline(0, 0, 10, 13))}
		{fill(5, 7, 10, 1)}
		{stroke(12.5, 5.5, 5, 45)}
		{stroke(12.5, 9.5, 5, -45)}
	</>,
	copy: <>
		{clip(1, 1, 10, 3, outline(0, 0, 10, 10))}
		{clip(1, 4, 3, 7, outline(0, -3, 10, 10))}
		{outline(5, 5, 10, 10)}
	</>,
};
