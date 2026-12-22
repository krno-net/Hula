// Core mounting, document lifecycle, preview input and HTML navigation.
import { expect, test } from "bun:test";
import {
	Enum,
	Folder,
	GuiObject,
	Instance,
	RBXScriptSignal,
	ScreenGui,
	TextBox,
	TextButton,
	UserInputService,
	Vector2,
	advanceTasks,
	resetRobloxRuntime,
	solveRobloxTree,
	ReactMock,
	act,
	createRoot,
	type HostInstance,
} from "../../../emulator/index";
import { coreModule, findButtonByText, findGuiByTextSubstring, useCore } from "./host-setup";

useCore();

test("Live Browser (parseHtml + resolveUrl + HtmlView): parses HTML5, resolves links, renders live HTML+CSS into Roblox GUI, and navigates on click", () => {
	const sampleHtml = `<!DOCTYPE html>
	<html lang="en">
	<head>
		<title>example.org &mdash; Fast Git Hosting</title>
		<link rel="stylesheet" href="/assets/app.css" />
		<style>.hero { padding: 16px; background: #111; color: #fff; } .nav-link { color: #60a5fa; }</style>
	</head>
	<body>
		<main class="hero">
			<h1>Welcome to example.org</h1>
			<p>Deploy &amp; host repos cleanly.</p>
			<a class="nav-link" href="/docs/getting-started">Read Docs</a>
		</main>
	</body>
	</html>`;

	const parsed = coreModule.parseHtml(sampleHtml);
	expect(parsed.title).toBe("example.org — Fast Git Hosting");
	expect(parsed.stylesheetHrefs).toEqual(["/assets/app.css"]);
	expect(parsed.styles.length).toBe(1);
	expect(coreModule.resolveUrl("https://example.org/blog/post", "/docs/getting-started")).toBe("https://example.org/docs/getting-started");
	expect(coreModule.resolveUrl("https://example.org/blog/post", "next.html")).toBe("https://example.org/blog/next.html");

	let navigatedTo = "";
	const sg = new ScreenGui();
	sg.Name = "BrowserTest";
	sg.ZIndexBehavior = Enum.ZIndexBehavior.Sibling;
	const root = createRoot(sg);
	act(() => {
		root.render(
			ReactMock.createElement(coreModule.HtmlView, {
				html: sampleHtml,
				baseUrl: "https://example.org",
				className: "dark",
				onNavigate: (url: string) => {
					navigatedTo = url;
				},
			}),
		);
	});
	solveRobloxTree(sg, 1280, 720, 4);

	const heading = findGuiByTextSubstring(sg, "Welcome to example.org");
	expect(heading).toBeDefined();
	const linkBtn = findGuiByTextSubstring(sg, "Read Docs") as TextButton | undefined;
	expect(linkBtn).toBeDefined();
	expect(linkBtn instanceof TextButton).toBe(true);
	act(() => {
		linkBtn!.Activated.Fire();
	});
	expect(navigatedTo).toBe("https://example.org/docs/getting-started");

	// FrogFind / DuckDuckGo Lite emulation: <center>, <font>, <body bgcolor>, <form method="get">, hidden inputs, submit button, CSS font/place-items shorthands
	const frogHtml = `<html>
	<head><style>.box { font: bold 18px/1.4 monospace; place-items: center; margin: 0 auto; }</style></head>
	<body bgcolor="#ffffff" text="#000000">
		<center>
			<font color="#008000" size="6"><b>FrogFind!</b></font>
			<form action="/" method="get">
				<input type="hidden" name="kl" value="us-en" />
				<input type="text" name="q" size="30" value="roblox" />
				<input type="submit" value="Ribbbit!" />
			</form>
		</center>
	</body></html>`;

	let submittedUrl = "";
	const sg2 = new ScreenGui();
	sg2.Name = "FrogFindTest";
	sg2.ZIndexBehavior = Enum.ZIndexBehavior.Sibling;
	const root2 = createRoot(sg2);
	act(() => {
		root2.render(
			ReactMock.createElement(coreModule.HtmlView, {
				html: frogHtml,
				baseUrl: "http://frogfind.com/",
				onNavigate: (url: string) => {
					submittedUrl = url;
				},
			}),
		);
	});
	solveRobloxTree(sg2, 1280, 720, 4);
	expect(findGuiByTextSubstring(sg2, "FrogFind!")).toBeDefined();
	const submitBtn = findButtonByText(sg2, "Ribbbit!");
	expect(submitBtn).toBeDefined();
	act(() => {
		submitBtn!.Activated.Fire();
	});
	expect(submittedUrl).toContain("http://frogfind.com/?");
	expect(submittedUrl).toContain("q=roblox");
	expect(submittedUrl).toContain("kl=us-en");
});

test("Dock input follows a fast slider drag, ignores gameplay events and detaches on release", () => {
	const began = new RBXScriptSignal();
	const changed = new RBXScriptSignal();
	const ended = new RBXScriptSignal();
	const box = new TextBox("Search");
	const source = {
		began, changed, ended, focused: () => box, mouse: () => new Vector2(17, 25),
		held: (key: unknown) => key === Enum.KeyCode.LeftControl,
	};
	const unbind = coreModule.bindPreviewInput(source as unknown as Parameters<typeof coreModule.bindPreviewInput>[0]);
	let doc: InstanceType<typeof coreModule.DocumentRegistry> | undefined;
	const values: string[] = [];
	const handle = coreModule.mount(() => coreModule.Hula.createElement("input", {
		type: "range", id: "volume", min: 0, max: 100, style: "width: 200px; height: 24px",
		onChange: (event: { target: { value: string } }) => values.push(event.target.value),
	}), {
		parent: new Folder("MockPlayerGui") as unknown as Instance,
		onDocument: (current) => { doc = current; },
	});
	try {
		expect(coreModule.getMouseLocation().X).toBe(17);
		expect(coreModule.isCtrlDown()).toBe(true);
		expect(coreModule.getFocusedTextBox()).toBe(box);
		let processed = false;
		const keyboard = coreModule.onInputBegan((_, handled) => { processed = handled; });
		began.Fire({ KeyCode: Enum.KeyCode.K }, true);
		expect(processed).toBe(true);
		keyboard.Disconnect();
		solveRobloxTree(handle.screenGui as unknown as ScreenGui, 1280, 720, 4);
		const slider = doc!.presence.getTarget("volume") as unknown as GuiObject;
		const pointer = (kind: unknown, fraction: number) => ({
			UserInputType: kind, Position: { X: slider.AbsolutePosition.X + slider.AbsoluteSize.X * fraction },
		});
		const down = pointer(Enum.UserInputType.MouseButton1, 0.1);
		act(() => {
			slider.InputBegan.Fire(down as never);
			UserInputService.InputChanged.Fire(pointer(Enum.UserInputType.MouseMovement, 0.3) as never, false);
			changed.Fire(pointer(Enum.UserInputType.MouseMovement, 0.8), false);
			ended.Fire(down, false);
			changed.Fire(pointer(Enum.UserInputType.MouseMovement, 0.9), false);
		});
		expect(values).toEqual(["10", "80"]);
	} finally {
		act(() => handle.unmount());
		unbind();
	}
	expect(coreModule.isCtrlDown()).toBe(false);
});

test("ReloadBoundary remounts just one named subtree and releases the registration", () => {
	const { Hula, ReloadBoundary, mount } = coreModule;
	const mounts = { hud: 0, menu: 0 };
	let doc: InstanceType<typeof coreModule.DocumentRegistry> | undefined;
	const Panel = ({ name }: { name: keyof typeof mounts }) => {
		ReactMock.useEffect(() => { mounts[name]++; }, []);
		return Hula.createElement("span", {}, name);
	};
	const panel = (name: keyof typeof mounts) =>
		Hula.createElement(ReloadBoundary, { name, key: name }, Hula.createElement(Panel, { name }));
	const handle = mount(() => Hula.createElement("div", {}, panel("hud"), panel("menu")), {
		parent: new Folder("MockPlayerGui") as unknown as Instance,
		onDocument: (current) => { doc = current; },
	});
	try {
		expect(mounts).toEqual({ hud: 1, menu: 1 });
		act(() => doc!.reloadParts.get("hud")!());
		expect(mounts).toEqual({ hud: 2, menu: 1 });
	} finally {
		act(() => handle.unmount());
	}
	expect(doc!.reloadParts.has("hud")).toBe(false);
});

test("Host APIs: mount() + reactive updateCss() + deterministic unmount() + enableZoom=false + HULA_WEB_PARITY_SPEC", () => {
	const hostParent = new Folder("MockPlayerGui");
	const handle = coreModule.mount(
		() => coreModule.Hula.createElement("div", { class: "box" }, "Live CSS"),
		{
			parent: hostParent as unknown as Instance,
			name: "HostPreview",
			css: [".box { background-color: #ff0000; color: #ffffff; padding: 8px; }"],
			enableZoom: false,
			scale: 1,
		},
	);

	expect(handle.screenGui.Name).toBe("HostPreview");
	expect(handle.screenGui.ZIndexBehavior).toBe(Enum.ZIndexBehavior.Sibling);
	solveRobloxTree(handle.screenGui as unknown as ScreenGui, 1280, 720, 4);

	const box1 = findGuiByTextSubstring(handle.screenGui as unknown as Instance, "Live CSS");
	expect(box1).toBeDefined();
	expect(box1!.BackgroundColor3.ToHex().toLowerCase()).toBe("ff0000");

	// Reactive css prop update (no Rojo folder!): background must update live without unmounting
	act(() => {
		handle.updateCss([".box { background-color: #00ff00; color: #ffffff; padding: 8px; }"]);
	});
	solveRobloxTree(handle.screenGui as unknown as ScreenGui, 1280, 720, 4);
	const box2 = findGuiByTextSubstring(handle.screenGui as unknown as Instance, "Live CSS");
	expect(box2).toBeDefined();
	expect(box2!.BackgroundColor3.ToHex().toLowerCase()).toBe("00ff00");

	// Web-parity spec export sanity check
	expect(coreModule.HULA_WEB_PARITY_SPEC.htmlTags.length).toBeGreaterThan(60);
	expect(coreModule.HULA_WEB_PARITY_SPEC.icons.length).toBeGreaterThan(25);

	// Deterministic unmount(): destroys owned ScreenGui & resets MouseIcon
	act(() => {
		handle.unmount();
	});
	expect(hostParent.Children.length).toBe(0);
	expect(UserInputService.MouseIcon).toBe("");
});

test("DocumentRegistry owns tooltip timers and cancels pending delays cleanly on unmount", () => {
	const hostParent = new Folder("TooltipPlayerGui");
	let capturedDoc: InstanceType<typeof coreModule.DocumentRegistry> | undefined;
	let openedAfterUnmount = false;
	const handle = coreModule.mount(
		() =>
			coreModule.Hula.createElement(
				"div",
				{},
				coreModule.Hula.createElement("button", { "data-tooltip-trigger": "tip-1", "data-delay": "300" }, "Hover me"),
				coreModule.Hula.createElement(
					"div",
					{
						id: "tip-1",
						popover: "auto",
						onToggle: (e: { target: { open: boolean } }) => {
							if (e.target.open) openedAfterUnmount = true;
						},
					},
					"Tooltip text",
				),
			),
		{
			parent: hostParent as unknown as Instance,
			name: "TooltipTest",
			enableZoom: false,
			scale: 1,
			onDocument: (doc) => {
				capturedDoc = doc;
			},
		},
	);

	expect(capturedDoc).toBeDefined();
	const trigger = findGuiByTextSubstring(handle.screenGui as unknown as Instance, "Hover me");
	expect(trigger).toBeDefined();

	act(() => {
		trigger!.MouseEnter.Fire();
	});
	expect((capturedDoc!.tooltips.timers as unknown as { size: () => number }).size()).toBe(1);

	act(() => {
		handle.unmount();
	});
	expect((capturedDoc!.tooltips.timers as unknown as { size: () => number }).size()).toBe(0);

	act(() => {
		advanceTasks(1.5);
	});
	expect(openedAfterUnmount).toBe(false);
});

test("DevTools reads computed styles and preserves only opted-in state across client remounts", () => {
	const { HulaProvider, Hula, usePreviewState } = coreModule;
	const store = new Map<string, boolean>();
	const source = new Map([["button#menu", "src/client/App.tsx:2"]]);
	function run(saved: Map<string, boolean>, expected: boolean) {
		resetRobloxRuntime();
		const root = createRoot(new ScreenGui("preview") as unknown as HostInstance);
		let doc: InstanceType<typeof coreModule.DocumentRegistry> | undefined;
		let toggle: () => void;
		let current: boolean | undefined;
		function App() {
			const [value, setValue] = usePreviewState<boolean>("menu", true);
			current = value;
			toggle = () => setValue(false);
			return Hula.createElement("button", { id: "menu", style: "display:flex;color:red" }, "Menu");
		}
		act(() => root.render(ReactMock.createElement(HulaProvider, {
			previewSources: source,
			previewState: saved,
			onDocument: (value: InstanceType<typeof coreModule.DocumentRegistry>) => { doc = value; },
		}, ReactMock.createElement(App))));
		expect(current).toBe(expected);
		const [gui] = doc!.previewElements.keys();
		expect(doc!.inspectElement(gui)?.get("source")).toBe("src/client/App.tsx:2");
		expect(doc!.inspectElement(gui)?.get("display")).toBe("flex");
		expect(doc!.inspectElement(gui)?.get("matched")).toBe("[inline]");
		act(() => toggle());
		expect(saved.get("menu")).toBe(false);
		act(() => root.unmount());
		expect([...doc!.previewElements.keys()]).toHaveLength(0);
	}
	run(store, true);
	run(store, false);
	run(new Map(), true);
});
