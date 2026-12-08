// Live In-Roblox Web Browser powered by Hula + standard HttpService (zero beta features).
// Supports real websites (e.g. https://gitby.dev), clickable link navigation, history, and a live HTML/CSS editor.
import { useCallback, useEffect, useState } from "@rbxts/react";
import { ReplicatedStorage } from "@rbxts/services";
import { Hula, HtmlView, type ParsedHtmlDocument } from "@hula/core";

interface FetchResponse {
	ok: boolean;
	url: string;
	status: number;
	html: string;
	stylesheets: string[];
	elapsedMs: number;
	error?: string;
}

const DEFAULT_URL = "https://gitby.dev";

const LIVE_EDITOR_HTML = `<div class="hero">
  <span class="pill">Hula Live Browser</span>
  <h1>HTML &amp; CSS rendered natively in Roblox</h1>
  <p>Edit the HTML or CSS on the left to watch it transcribe live into Roblox GUI instances, or enter any URL above (like <strong>gitby.dev</strong>) to fetch it live over HttpService.</p>
  <div class="actions">
    <a class="cta" href="https://gitby.dev">Open gitby.dev →</a>
    <a class="ghost" href="https://example.com">Open example.com</a>
  </div>
</div>`;

const LIVE_EDITOR_CSS = `.hero {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  max-width: 36rem;
  margin: 2rem auto;
  padding: 1.5rem;
  border: 1px solid #27272a;
  border-radius: 12px;
  background: #111114;
  color: #fafafa;
}
.pill {
  align-self: flex-start;
  padding: 0.25rem 0.6rem;
  border-radius: 9999px;
  background: #27272a;
  color: #a1a1aa;
  font-size: 0.75rem;
  font-weight: 600;
}
h1 { margin: 0; font-size: 1.5rem; font-weight: 700; color: #ffffff; }
p { margin: 0; font-size: 0.875rem; color: #a1a1aa; }
.actions { display: flex; gap: 0.5rem; margin-top: 0.5rem; }
.cta {
  padding: 0.5rem 1rem;
  border-radius: 8px;
  background: #fafafa;
  color: #09090b;
  font-size: 0.875rem;
  font-weight: 600;
  text-decoration: none;
}
.ghost {
  padding: 0.5rem 1rem;
  border-radius: 8px;
  border: 1px solid #27272a;
  color: #fafafa;
  font-size: 0.875rem;
  text-decoration: none;
}`;

export function Browser() {
	const [mode, setMode] = useState<"web" | "editor">("web");
	const [jsMode, setJsMode] = useState(true);
	const [livePoll, setLivePoll] = useState(false);
	const [address, setAddress] = useState(DEFAULT_URL);
	const [history, setHistory] = useState<string[]>([]);
	const [historyIdx, setHistoryIdx] = useState(-1);
	const [loading, setLoading] = useState(false);
	const [pageUrl, setPageUrl] = useState(DEFAULT_URL);
	const [pageTitle, setPageTitle] = useState("gitby.dev");
	const [pageHtml, setPageHtml] = useState("");
	const [pageCss, setPageCss] = useState<string[]>([]);
	const [statusText, setStatusText] = useState("Ready");
	const [errorText, setErrorText] = useState<string>();
	const [nodeCount, setNodeCount] = useState(0);

	// Live HTML/CSS scratchpad state
	const [liveHtml, setLiveHtml] = useState(LIVE_EDITOR_HTML);
	const [liveCss, setLiveCss] = useState(LIVE_EDITOR_CSS);

	const fetchPage = useCallback((targetUrl: string, pushHistory = true, useJs = jsMode) => {
		setMode("web");
		setAddress(targetUrl);
		setLoading(true);
		setErrorText(undefined);
		setStatusText(useJs ? `Rendering (JS) ${targetUrl}...` : `Fetching ${targetUrl}...`);

		task.spawn(() => {
			const remote = ReplicatedStorage.WaitForChild("HulaBrowserFetch", 5) as RemoteFunction | undefined;
			if (remote === undefined) {
				setLoading(false);
				setErrorText("Browser server proxy (HulaBrowserFetch) not found. Make sure examples/starter server scripts are synced.");
				setStatusText("No server proxy");
				return;
			}
			const [ok, res] = pcall(() => remote.InvokeServer(targetUrl, { jsMode: useJs }) as FetchResponse);
			setLoading(false);
			if (!ok || res === undefined) {
				setErrorText(tostring(res));
				setStatusText("Fetch error");
				return;
			}
			if (!res.ok) {
				setErrorText(res.error ?? `HTTP ${res.status}`);
				setStatusText(`HTTP ${res.status} (${res.elapsedMs}ms)`);
				return;
			}
			setPageUrl(res.url);
			setAddress(res.url);
			setPageHtml(res.html);
			setPageCss(res.stylesheets);
			setStatusText(`${useJs ? "JS · " : ""}HTTP ${res.status} · ${res.elapsedMs}ms · ${res.stylesheets.size()} CSS`);
			if (pushHistory) {
				setHistory((prev) => {
					const sliced: string[] = [];
					for (let i = 0; i <= historyIdx && i < prev.size(); i++) sliced.push(prev[i]);
					sliced.push(res.url);
					setHistoryIdx(sliced.size() - 1);
					return sliced;
				});
			}
		});
	}, [historyIdx, jsMode]);

	// Optional live DOM polling (~1.2s) for dynamic JS pages like fast.com when Live is enabled.
	useEffect(() => {
		if (!livePoll || !jsMode || mode !== "web") return;
		let alive = true;
		task.spawn(() => {
			const remote = ReplicatedStorage.FindFirstChild("HulaBrowserFetch") as RemoteFunction | undefined;
			if (remote === undefined) return;
			while (alive) {
				task.wait(1.2);
				if (!alive) break;
				const [ok, res] = pcall(() => remote.InvokeServer(pageUrl, { snapshot: true }) as FetchResponse);
				if (alive && ok && res !== undefined && res.ok && res.html !== "") {
					setPageHtml(res.html);
					if (res.stylesheets.size() > 0) setPageCss(res.stylesheets);
					setStatusText(`LIVE · ${res.elapsedMs}ms · ${res.stylesheets.size()} CSS`);
				}
			}
		});
		return () => {
			alive = false;
		};
	}, [livePoll, jsMode, mode, pageUrl]);

	useEffect(() => {
		fetchPage(DEFAULT_URL, true);
	}, []);

	const handleParsed = useCallback((doc: ParsedHtmlDocument) => {
		setNodeCount(doc.nodeCount);
		if (doc.title !== "") setPageTitle(doc.title);
	}, []);

	const canBack = historyIdx > 0;
	const canForward = historyIdx >= 0 && historyIdx < history.size() - 1;

	return (
		<div style="display: flex; flex-direction: column; width: 100%; height: 100%; overflow: hidden">
			{/* Browser Chrome Toolbar */}
			<div style="display: flex; align-items: center; gap: 0.5rem; padding: 0.5rem 1rem; border-bottom: 1px solid var(--border); background: var(--card)">
				<button
					class="btn"
					data-variant="outline"
					data-size="sm"
					disabled={!canBack}
					onClick={() => {
						if (!canBack) return;
						const prevIdx = historyIdx - 1;
						setHistoryIdx(prevIdx);
						fetchPage(history[prevIdx], false);
					}}
				>
					←
				</button>
				<button
					class="btn"
					data-variant="outline"
					data-size="sm"
					disabled={!canForward}
					onClick={() => {
						if (!canForward) return;
						const fwdIdx = historyIdx + 1;
						setHistoryIdx(fwdIdx);
						fetchPage(history[fwdIdx], false);
					}}
				>
					→
				</button>
				<button
					class="btn"
					data-variant="outline"
					data-size="sm"
					onClick={() => fetchPage(address, false)}
				>
					Reload
				</button>
				<input
					class="input"
					type="url"
					style="flex: 1"
					value={address}
					placeholder="https://gitby.dev"
					onChange={(e) => setAddress(e.target.value)}
					onBlur={() => {
						if (address !== pageUrl && address !== "") fetchPage(address, true);
					}}
				/>
				<button class="btn" data-size="sm" onClick={() => fetchPage(address, true)}>
					{loading ? "..." : "Go"}
				</button>
				<button
					class="btn"
					data-variant={mode === "web" && pageUrl.find("gitby.dev", 1, true)[0] !== undefined ? "secondary" : "ghost"}
					data-size="sm"
					onClick={() => fetchPage("https://gitby.dev", true)}
				>
					gitby.dev
				</button>
				<button
					class="btn"
					data-variant={mode === "web" && pageUrl.find("frogfind.com", 1, true)[0] !== undefined ? "secondary" : "ghost"}
					data-size="sm"
					onClick={() => fetchPage("http://frogfind.com/", true)}
				>
					FrogFind
				</button>
				<button
					class="btn"
					data-variant={mode === "web" && pageUrl.find("duckduckgo.com", 1, true)[0] !== undefined ? "secondary" : "ghost"}
					data-size="sm"
					onClick={() => fetchPage("https://lite.duckduckgo.com/lite/", true)}
				>
					DDG Lite
				</button>
				<button
					class="btn"
					data-variant={jsMode ? "secondary" : "outline"}
					data-size="sm"
					onClick={() => {
						const upcoming = !jsMode;
						setJsMode(upcoming);
						if (!upcoming) setLivePoll(false);
						fetchPage(address, false, upcoming);
					}}
				>
					{jsMode ? "JS: ON" : "JS: OFF"}
				</button>
				{jsMode ? (
					<button
						class="btn"
						data-variant={livePoll ? "destructive" : "outline"}
						data-size="sm"
						onClick={() => setLivePoll((v) => !v)}
					>
						{livePoll ? "Live: ON" : "Live"}
					</button>
				) : undefined}
				<button
					class="btn"
					data-variant={mode === "editor" ? "secondary" : "ghost"}
					data-size="sm"
					onClick={() => setMode(mode === "editor" ? "web" : "editor")}
				>
					{mode === "editor" ? "Web View" : "Live HTML/CSS"}
				</button>
			</div>

			{/* Main Content Area */}
			{mode === "editor" ? (
				<div style="display: flex; flex: 1; width: 100%; overflow: hidden">
					<div style="display: flex; flex-direction: column; width: 42%; height: 100%; border-right: 1px solid var(--border); padding: 0.75rem; gap: 0.5rem">
						<span class="label">HTML</span>
						<textarea
							class="textarea"
							style="flex: 1; font-family: monospace; font-size: 0.75rem"
							value={liveHtml}
							onChange={(e) => setLiveHtml(e.target.value)}
						/>
						<span class="label">CSS</span>
						<textarea
							class="textarea"
							style="flex: 1; font-family: monospace; font-size: 0.75rem"
							value={liveCss}
							onChange={(e) => setLiveCss(e.target.value)}
						/>
					</div>
					<div style="flex: 1; height: 100%; overflow: hidden">
						<HtmlView
							html={liveHtml}
							css={[liveCss]}
							baseUrl="https://gitby.dev"
							className="dark"
							onNavigate={(url) => fetchPage(url, true)}
							onParsed={handleParsed}
						/>
					</div>
				</div>
			) : errorText !== undefined ? (
				<div style="display: flex; flex-direction: column; flex: 1; align-items: center; justify-content: center; gap: 0.75rem; padding: 2rem">
					<div class="alert" data-variant="destructive" style="display: flex; flex-direction: column; max-width: 34rem; width: 100%">
						<h4 class="alert-title">Could not load {address}</h4>
						<p class="alert-description">{errorText}</p>
					</div>
					<div style="display: flex; gap: 0.5rem">
						<button class="btn" data-size="sm" onClick={() => fetchPage(address, false)}>
							Retry
						</button>
						<button class="btn" data-variant="outline" data-size="sm" onClick={() => setMode("editor")}>
							Open Live HTML/CSS Editor
						</button>
					</div>
				</div>
			) : (
				<div style="flex: 1; width: 100%; overflow: hidden">
					<HtmlView
						html={pageHtml}
						css={pageCss}
						baseUrl={pageUrl}
						className="dark"
						onNavigate={(url) => fetchPage(url, true)}
						onParsed={handleParsed}
					/>
				</div>
			)}

			{/* Status Bar */}
			<div style="display: flex; align-items: center; justify-content: space-between; padding: 0.25rem 1rem; border-top: 1px solid var(--border); background: var(--card); font-size: 0.75rem; color: var(--muted-foreground)">
				<span>{mode === "editor" ? "Live HTML/CSS Scratchpad" : `${pageTitle} — ${pageUrl}`}</span>
				<span>{`${statusText} · ${nodeCount} nodes`}</span>
			</div>
		</div>
	);
}
