// Interactive examples shared by the gallery and the Studio fixture picker.
import { useState } from "@rbxts/react";
import { Hula } from "@hula/core";
import { SidebarDemo } from "./SidebarDemo";
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious } from "./ui/carousel";
import { CodeBlock, CodeBlockActions, CodeBlockContent, CodeBlockHeader, CodeBlockLine, CodeBlockTitle } from "./ui/code-block";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator, CommandShortcut } from "./ui/command";
import {
	Attachment, AttachmentAction, AttachmentActions, AttachmentContent, AttachmentDescription,
	AttachmentMedia, AttachmentTitle, AttachmentTrigger,
} from "./ui/attachment";
import { Bubble, BubbleContent, BubbleGroup, BubbleReactions } from "./ui/bubble";
import {
	Bar, BarChart, CartesianGrid, ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, XAxis,
} from "./ui/chart";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "./ui/resizable";
import {
	Questionnaire, QuestionnaireActions, QuestionnaireChoice, QuestionnaireChoices, QuestionnaireDescription,
	QuestionnaireError, QuestionnaireInput, QuestionnaireItem, QuestionnaireNext, QuestionnairePrevious,
	QuestionnaireProgress, QuestionnaireSkip, QuestionnaireSubmit, QuestionnaireTitle,
} from "./ui/questionnaire";
import { Marker, MarkerContent, MarkerIcon } from "./ui/marker";
import {
	ContextMenu, ContextMenuCheckboxItem, ContextMenuContent, ContextMenuItem, ContextMenuLabel,
	ContextMenuSeparator, ContextMenuTrigger,
} from "./ui/context-menu";

export { SidebarDemo };

const destinations = [
	{ name: "Journal", icon: "edit", title: "Northern pass", detail: "Find a route over the ridge before sunset." },
	{ name: "Party", icon: "user", title: "Trail crew", detail: "Mira, Rowan and you" },
	{ name: "Saved", icon: "star", title: "Two waypoints", detail: "East lookout and Willow camp" },
];

export function CarouselDemo() {
	return (
		<div class="library-carousel">
			<Carousel label="Expedition highlights" opts={{ loop: true }} indicator="counter">
				<CarouselContent>
					{destinations.map((item) => (
						<CarouselItem key={item.name}>
							<div class="library-slide">
								<svg data-icon={item.icon} />
								<h3>{item.title}</h3>
								<p class="muted">{item.detail}</p>
							</div>
						</CarouselItem>
					))}
				</CarouselContent>
				<CarouselPrevious />
				<CarouselNext />
			</Carousel>
		</div>
	);
}

export function CodeBlockDemo() {
	const [wrap, setWrap] = useState(false);
	return (
		<CodeBlock className="library-example">
			<CodeBlockHeader>
				<CodeBlockTitle>Movement.luau</CodeBlockTitle>
				<CodeBlockActions>
					<button class="btn" data-variant="ghost" aria-pressed={wrap} onClick={() => setWrap(!wrap)}>
						{wrap ? "Unwrap" : "Wrap lines"}
					</button>
				</CodeBlockActions>
			</CodeBlockHeader>
			<CodeBlockContent lineNumbers startLine={7} wrap={wrap}>
				<CodeBlockLine variant="removed">local speed = 16</CodeBlockLine>
				<CodeBlockLine variant="added">local speed = 20</CodeBlockLine>
				<CodeBlockLine>local humanoid = character:WaitForChild("Humanoid")</CodeBlockLine>
				<CodeBlockLine variant="highlighted">humanoid.WalkSpeed = speed</CodeBlockLine>
			</CodeBlockContent>
		</CodeBlock>
	);
}

export function CommandMenuDemo() {
	const [selection, setSelection] = useState("Choose a destination");
	return (
		<div class="demo-stack library-example">
			<Command>
				<CommandInput placeholder="Search destinations" />
				<CommandList>
					<CommandEmpty>No destinations found</CommandEmpty>
					<CommandGroup heading="Waypoints">
						<CommandItem onSelect={() => setSelection("East lookout")}>East lookout</CommandItem>
						<CommandItem disabled>Flooded tunnel</CommandItem>
					</CommandGroup>
					<CommandSeparator />
					<CommandGroup heading="Shelters">
						<CommandItem value="camp" onSelect={() => setSelection("Willow camp")}>
							<span>Willow camp</span><CommandShortcut>Ctrl+J</CommandShortcut>
						</CommandItem>
					</CommandGroup>
				</CommandList>
			</Command>
			<p role="status">{selection}</p>
		</div>
	);
}

export function AttachmentDemo() {
	const [removed, setRemoved] = useState(false);
	const [details, setDetails] = useState(false);
	if (removed) return <button class="btn" onClick={() => setRemoved(false)}>Restore map</button>;
	return (
		<div class="demo-stack library-example">
			<Attachment>
				<AttachmentMedia>PDF</AttachmentMedia>
				<AttachmentContent>
					<AttachmentTitle>Expedition map.pdf</AttachmentTitle>
					<AttachmentDescription>PDF · 2.4 MB</AttachmentDescription>
				</AttachmentContent>
				<AttachmentActions>
					<AttachmentAction aria-label="Remove map" onClick={() => {
						setDetails(false);
						setRemoved(true);
					}}>Remove</AttachmentAction>
				</AttachmentActions>
				<AttachmentTrigger aria-label="Toggle map details" onClick={() => setDetails(!details)} />
			</Attachment>
			{details && <p>Routes from Willow camp to the northern pass.</p>}
		</div>
	);
}

export function BubbleDemo() {
	const [liked, setLiked] = useState(false);
	return (
		<BubbleGroup className="library-example">
			<Bubble variant="secondary">
				<BubbleContent>Where should we meet?</BubbleContent>
			</Bubble>
			<Bubble align="end">
				<BubbleContent>At the east lookout before sunset.</BubbleContent>
				<BubbleReactions>
					<button class="library-reaction" aria-pressed={liked} onClick={() => setLiked(!liked)}>
						{liked ? "Liked" : "Like"}
					</button>
				</BubbleReactions>
			</Bubble>
		</BubbleGroup>
	);
}

const visits = [
	{ month: "Jan", desktop: 186, mobile: 80 },
	{ month: "Feb", desktop: 305, mobile: 200 },
	{ month: "Mar", desktop: 237, mobile: 120 },
	{ month: "Apr", desktop: 73, mobile: 190 },
	{ month: "May", desktop: 209, mobile: 130 },
	{ month: "Jun", desktop: 214, mobile: 140 },
];

export function ChartDemo() {
	return (
		<ChartContainer className="library-example" aria-label="Monthly visits by device" config={{
			desktop: { label: "Desktop", color: "var(--chart-4)" },
			mobile: { label: "Mobile", color: "var(--chart-1)" },
		}}>
			<BarChart data={visits}>
				<CartesianGrid />
				<XAxis dataKey="month" />
				<Bar dataKey="desktop" radius={4} />
				<Bar dataKey="mobile" radius={4} />
				<ChartTooltip content={<ChartTooltipContent />} />
				<ChartLegend content={<ChartLegendContent />} />
			</BarChart>
		</ChartContainer>
	);
}

export function ResizableDemo() {
	const [width, setWidth] = useState(40);
	return (
		<div class="demo-stack library-example">
			<ResizablePanelGroup orientation="horizontal" onLayoutChange={(sizes) => setWidth(math.round(sizes[0]))}>
				<ResizablePanel defaultSize="40%" minSize="25%">Map</ResizablePanel>
				<ResizableHandle withHandle />
				<ResizablePanel minSize="25%">Journal</ResizablePanel>
			</ResizablePanelGroup>
			<p class="muted">{`Map width: ${width}%`}</p>
		</div>
	);
}

const questions = [
	{ name: "route", required: true },
	{ name: "gear", multiple: true },
];

export function QuestionnaireDemo() {
	const [summary, setSummary] = useState("");
	if (summary !== "") {
		return (
			<div class="demo-stack">
				<p role="status">{summary}</p>
				<button class="btn" onClick={() => setSummary("")}>Plan again</button>
			</div>
		);
	}
	return (
		<Questionnaire className="library-example" items={questions} onSubmit={(answers) => {
			const gear = answers.gear;
			const packed = typeIs(gear, "table") ? gear.join(", ") : "No extra gear";
			setSummary(`${answers.route} · ${packed}`);
		}}>
			<QuestionnaireProgress />
			<QuestionnaireItem name="route" required>
				<QuestionnaireTitle>Where are we heading?</QuestionnaireTitle>
				<QuestionnaireDescription>Pick a route or enter a destination.</QuestionnaireDescription>
				<QuestionnaireChoices>
					<QuestionnaireChoice value="Ridge">Ridge</QuestionnaireChoice>
					<QuestionnaireChoice value="Valley">Valley</QuestionnaireChoice>
					<QuestionnaireInput aria-label="Another destination" placeholder="Another destination" />
				</QuestionnaireChoices>
				<QuestionnaireError />
			</QuestionnaireItem>
			<QuestionnaireItem name="gear" multiple>
				<QuestionnaireTitle>What should we pack?</QuestionnaireTitle>
				<QuestionnaireDescription>Choose any extras or skip this step.</QuestionnaireDescription>
				<QuestionnaireChoices>
					<QuestionnaireChoice value="Lantern">Lantern</QuestionnaireChoice>
					<QuestionnaireChoice value="Rope">Rope</QuestionnaireChoice>
				</QuestionnaireChoices>
				<QuestionnaireError />
			</QuestionnaireItem>
			<QuestionnaireActions>
				<QuestionnairePrevious />
				<QuestionnaireSkip />
				<QuestionnaireNext />
				<QuestionnaireSubmit />
			</QuestionnaireActions>
		</Questionnaire>
	);
}

export function MarkerDemo() {
	const [expanded, setExpanded] = useState(false);
	return (
		<div class="demo-stack library-example">
			<Marker variant="separator"><MarkerContent>Today</MarkerContent></Marker>
			<Marker variant="border" role="status">
				<MarkerIcon><svg data-icon="check" /></MarkerIcon>
				<MarkerContent>Saved two waypoints</MarkerContent>
			</Marker>
			<Marker onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>
				<MarkerContent>{expanded ? "Hide waypoints" : "Show waypoints"}</MarkerContent>
			</Marker>
			{expanded && <p>East lookout and Willow camp</p>}
		</div>
	);
}

export function ContextMenuDemo() {
	const [pinned, setPinned] = useState(false);
	const [target, setTarget] = useState("No route selected");
	return (
		<div class="demo-stack library-example">
			<ContextMenu>
				<ContextMenuTrigger>Right click here</ContextMenuTrigger>
				<ContextMenuContent>
					<ContextMenuLabel>East lookout</ContextMenuLabel>
					<ContextMenuItem onSelect={() => setTarget("Route to east lookout")}>Set destination</ContextMenuItem>
					<ContextMenuCheckboxItem checked={pinned} onCheckedChange={setPinned}>Pin waypoint</ContextMenuCheckboxItem>
					<ContextMenuSeparator />
					<ContextMenuItem variant="destructive" onSelect={() => setTarget("No route selected")}>Clear route</ContextMenuItem>
				</ContextMenuContent>
			</ContextMenu>
			<p role="status">{pinned ? `${target} · Pinned` : target}</p>
		</div>
	);
}

function preview(Example: () => Hula.JSX.Element) {
	return () => <div class="library-stage"><Example /></div>;
}

export const Previews = {
	ContextMenu: preview(ContextMenuDemo),
	Marker: preview(MarkerDemo),
	Questionnaire: preview(QuestionnaireDemo),
	Resizable: preview(ResizableDemo),
	Attachment: preview(AttachmentDemo),
	Bubble: preview(BubbleDemo),
	Chart: preview(ChartDemo),
	Sidebar: preview(SidebarDemo),
	Carousel: preview(CarouselDemo),
	CodeBlock: preview(CodeBlockDemo),
	Command: preview(CommandMenuDemo),
};

export function App() {
	return <Previews.Sidebar />;
}
