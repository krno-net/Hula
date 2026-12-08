import { useEffect, useState } from "@rbxts/react";
import { Hula, useHulaDocument } from "@hula/core";
import { Players } from "@rbxts/services";
import { Components } from "./Components";
import { Browser } from "./Browser";
import { FpsBadge, StressTest } from "./StressTest";
import { Tabs } from "./ui";
import { Toaster } from "../ui/toast";

export type Page = "components" | "stress" | "browser";

export function Site({
	dark,
	onToggleTheme,
	scale,
	onCycleScale,
}: {
	dark: boolean;
	onToggleTheme: () => void;
	scale: number | "auto";
	onCycleScale: () => void;
}) {
	const doc = useHulaDocument();
	const [page, setPage] = useState<Page>("components");

	// Test hook for Studio MCP page switching: LocalPlayer:SetAttribute("HulaPage", "stress")
	useEffect(() => {
		const player = Players.LocalPlayer;
		const connection = player.GetAttributeChangedSignal("HulaPage").Connect(() => {
			const wanted = player.GetAttribute("HulaPage");
			if (wanted === "components" || wanted === "stress" || wanted === "browser") setPage(wanted);
		});
		return () => connection.Disconnect();
	}, []);

	const scaleLabel = scale === "auto" ? `Auto (${doc?.scale ?? 1}x)` : `${scale}x`;

	return (
		<div class="site">
			<header class="topbar">
				<div class="row">
					<button class="brand" onClick={() => setPage("components")}>
						Hula / shadcn
					</button>
					<Tabs
						items={[
							["components", "Components"],
							["stress", "Stress Test"],
							["browser", "Browser"],
						]}
						value={page}
						onChange={setPage}
					/>
				</div>
				<div class="row">
					<FpsBadge />
					<span class="divider" />
					<button class="btn" data-variant="outline" data-size="sm" onClick={onCycleScale}>
						{scaleLabel}
					</button>
					<button class="btn" data-variant="outline" data-size="sm" onClick={onToggleTheme}>
						{dark ? "Light" : "Dark"}
					</button>
				</div>
			</header>
			<main class="main">
				{page === "components" ? <Components /> : undefined}
				{page === "stress" ? <StressTest /> : undefined}
				{page === "browser" ? <Browser /> : undefined}
			</main>
			<Toaster />
		</div>
	);
}
