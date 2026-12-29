// Compact display and conversation examples for the component docs.
import React, { useRef, useState } from "@rbxts/react";
import { Hula, useHulaDocument } from "@hula/core";
import { Bubble } from "../ui/bubble";

const portrait = "rbxthumb://type=AvatarHeadShot&id=1&w=150&h=150";
const transcript = [
	"Which way to camp?",
	"Take the ridge trail.",
	"Past the old mill?",
	"Yes, then turn left.",
	"Is there water at camp?",
	"By the east gate.",
	"I can see the ridge now.",
	"Meet you at camp!",
];

function AspectRatio() {
	const [ratio, setRatio] = useState("16:9");
	return (
		<div class="sd-display-stack">
			<figure class="image sd-display-photo" data-ratio={ratio.gsub(":", "/")[0]}>
				<img src={portrait} alt="Roblox avatar" />
			</figure>
			<Choices label="Aspect ratio" options={["16:9", "4:3", "1:1"]} value={ratio} select={setRatio} />
		</div>
	);
}

function Direction() {
	const [direction, setDirection] = useState("LTR");
	const rtl = direction === "RTL";
	return (
		<div class="sd-display-stack">
			<Choices label="Reading direction" options={["LTR", "RTL"]} value={direction} select={setDirection} />
			<div class="sd-display-panel sd-display-row" data-direction={direction}>
				<span class="avatar" data-size="sm"><svg class="sd-display-icon" data-icon="user" aria-hidden="true" /></span>
				<div class="sd-display-copy">
					<strong>{rtl ? "حسابي" : "My account"}</strong>
					<span class="muted">{rtl ? "الملف الشخصي" : "Profile"}</span>
				</div>
				<svg class="sd-display-icon" data-icon={rtl ? "chevron-left" : "chevron-right"} aria-hidden="true" />
			</div>
		</div>
	);
}

function Empty() {
	const [created, setCreated] = useState(false);
	return (
		<div class="sd-display-panel sd-display-stack">
			<span class="avatar"><svg class="sd-display-icon" data-icon="panel" aria-hidden="true" /></span>
			<strong role="status">{created ? "Trail guide" : "No projects yet"}</strong>
			<span class="muted sd-display-caption">{created ? "Sample project" : "Start with a sample project."}</span>
			<button class="btn" data-size="sm" data-variant={created ? "outline" : "default"} onClick={() => setCreated(!created)}>
				{created ? "Remove project" : "Create project"}
			</button>
		</div>
	);
}

function Item() {
	const [saved, setSaved] = useState(false);
	return (
		<div class="sd-display-panel sd-display-row">
			<svg class="sd-display-icon" data-icon={saved ? "check" : "star"} aria-hidden="true" />
			<div class="sd-display-copy">
				<strong>Ridge trail</strong>
				<span class="muted" role="status">{saved ? "In favorites" : "Trail guide"}</span>
			</div>
			<button class="btn" data-variant="outline" data-size="sm" onClick={() => setSaved(!saved)}>
				{saved ? "Remove" : "Save"}
			</button>
		</div>
	);
}

function Kbd() {
	const [platform, setPlatform] = useState("Windows");
	return (
		<div class="sd-display-stack">
			<div class="sd-display-row">
				<span>Bold</span>
				<kbd class="sd-display-key">{platform === "Windows" ? "Ctrl" : "Cmd"}</kbd>
				<span class="muted">+</span>
				<kbd class="sd-display-key">B</kbd>
			</div>
			<Choices label="Keyboard" options={["Windows", "Mac"]} value={platform} select={setPlatform} />
		</div>
	);
}

function Message() {
	const [replied, setReplied] = useState(false);
	return (
		<div class="sd-display-stack">
			<div class="sd-display-row sd-display-sender">
				<span class="avatar" data-size="sm"><span class="avatar-fallback">M</span></span>
				<strong>Mira</strong>
			</div>
			<ChatBubble text={transcript[0]} />
			{replied && <ChatBubble text={transcript[1]} outgoing />}
			<button class="btn sd-display-reply" data-variant="outline" data-size="sm" onClick={() => setReplied(!replied)}>
				{replied ? "Undo reply" : "Reply with directions"}
			</button>
		</div>
	);
}

function MessageScroller() {
	const document = useHulaDocument();
	const content = useRef<Frame>();
	function jump(latest: boolean) {
		const viewport = content.current?.FindFirstAncestorWhichIsA("ScrollingFrame");
		if (!viewport) return;
		const bottom = math.max(0, viewport.AbsoluteCanvasSize.Y - viewport.AbsoluteWindowSize.Y) / (document?.scale ?? 1);
		viewport.CanvasPosition = new Vector2(0, latest ? bottom : 0);
	}
	return (
		<div class="sd-display-stack">
			<div class="scroll-area sd-display-panel sd-display-viewport" role="region" aria-label="Trail chat">
				<frame ref={content} BackgroundTransparency={1} BorderSizePixel={0} Size={UDim2.fromScale(1, 0)} AutomaticSize={Enum.AutomaticSize.Y}>
					<div class="sd-display-stack">
						{transcript.map((text, index) => <ChatBubble key={text} text={text} outgoing={index % 2 === 1} />)}
					</div>
				</frame>
			</div>
			<div class="sd-display-row">
				<button class="btn" data-size="sm" data-variant="outline" onClick={() => jump(false)}>First</button>
				<button class="btn" data-size="sm" data-variant="outline" onClick={() => jump(true)}>Latest</button>
			</div>
		</div>
	);
}

function Trace() {
	const [query, setQuery] = useState("camp");
	const matches = transcript.filter((line) => line.lower().find(query, 1, true)[0] !== undefined);
	return (
		<div class="sd-display-stack">
			<Choices label="Search chat" options={["camp", "ridge", "lake"]} value={query} select={setQuery} />
			<details class="collapsible sd-display-trace" open>
				<summary class="collapsible-trigger">
					<span>{`Search for “${query}”`}</span>
					<svg class="collapsible-chevron" data-icon="chevron-down" aria-hidden="true" />
				</summary>
				<div class="collapsible-content">
					<ol class="timeline">
						<Step title="Read chat" result={`${transcript.size()} messages`} />
						<Step title="Filter messages" result={`${matches.size()} matches`} />
					</ol>
				</div>
			</details>
			<span class="sd-display-caption" role="status">{matches.size() > 0 ? matches.join("\n") : "No messages found."}</span>
		</div>
	);
}

function Choices(props: { label: string; options: string[]; value: string; select: (value: string) => void }) {
	return (
		<div class="sd-display-row" role="group" aria-label={props.label}>
			{props.options.map((option) => (
				<button
					key={option}
					class="btn"
					data-size="sm"
					data-variant={props.value === option ? "default" : "outline"}
					aria-pressed={props.value === option ? "true" : "false"}
					onClick={() => props.select(option)}
				>
					{option}
				</button>
			))}
		</div>
	);
}

function ChatBubble({ text, outgoing }: { text: string; outgoing?: boolean }) {
	return <Bubble align={outgoing ? "end" : "start"} variant={outgoing ? "default" : "secondary"}>{text}</Bubble>;
}

function Step({ title, result }: { title: string; result: string }) {
	return (
		<li class="timeline-item">
			<div class="timeline-dot" data-variant="active" />
			<div class="timeline-content">
				<p class="timeline-title">{title}</p>
				<p class="timeline-description">{result}</p>
			</div>
		</li>
	);
}

// Luau needs each demo function to be defined before this table is built.
export const demos: Array<[string, string, () => React.Element]> = [
	["aspect-ratio", "Change the shape of a photo while keeping its width.", AspectRatio],
	["direction", "Switch a profile row between left-to-right and right-to-left layouts.", Direction],
	["empty", "Show a first step when a collection has no items.", Empty],
	["item", "Pair a title and description with an action.", Item],
	["kbd", "Show the keys for a shortcut on different keyboards.", Kbd],
	["message", "Group a sender, a chat bubble and a quick reply.", Message],
	["message-scroller", "Scroll a conversation or jump to either end.", MessageScroller],
	["trace", "Expand a search to inspect its tool calls and results.", Trace],
];
