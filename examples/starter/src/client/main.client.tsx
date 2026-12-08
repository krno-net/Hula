import { StrictMode, useState } from "@rbxts/react";
import { createPortal, createRoot } from "@rbxts/react-roblox";
import { Players, ReplicatedStorage } from "@rbxts/services";
import { Hula, HulaProvider } from "@hula/core";
import { Site } from "./site/Site";

const playerGui = Players.LocalPlayer.WaitForChild("PlayerGui");
// src/shared/styles: Rojo syncs each .css file as text, and edits restyle the UI live.
const styles = ReplicatedStorage.WaitForChild("TS").WaitForChild("styles");
const root = createRoot(new Instance("Folder"));

const SCALES: Array<number | "auto"> = ["auto", 1, 1.25, 1.33, 1.5];

function Root() {
	const [dark, setDark] = useState(true);
	const [scaleIndex, setScaleIndex] = useState(0);
	const scale = SCALES[scaleIndex];
	return (
		<HulaProvider styles={styles} className={dark ? "dark" : ""} scale={scale}>
			<Site
				dark={dark}
				onToggleTheme={() => setDark((d) => !d)}
				scale={scale}
				onCycleScale={() => setScaleIndex((i) => (i + 1) % SCALES.size())}
			/>
		</HulaProvider>
	);
}

root.render(
	<StrictMode>
		{createPortal(
			<screengui ResetOnSpawn={false} ZIndexBehavior={Enum.ZIndexBehavior.Sibling}>
				<Root />
			</screengui>,
			playerGui,
		)}
	</StrictMode>,
);
