// Live component documentation for the Studio dock and the disposable Rojo Play project.
import { useEffect, useRef, useState } from "@rbxts/react";
import { getFocusedTextBox, Hula, isCtrlDown, isKeyDown, onInputBegan, useHulaDocument } from "@hula/core";
import { Toaster } from "./ui/toast";
import { Header, Navigation, Search } from "./docs/navigation";
import { Page, Contents } from "./docs/pages";

export function App() {
	const doc = useHulaDocument();
	const frame = useRef<Frame>();
	const [width, setWidth] = useState(doc?.viewport.X ?? 1280);
	const [page, setPage] = useState("components");
	const [menu, setMenu] = useState(false);
	const [dark, setDark] = useState(false);
	const [search, setSearch] = useState(false);
	const compact = width < 1024;

	function navigate(route: string) {
		setSearch(false);
		setMenu(false);
		setPage(route);
	}

	function measure(host: Frame) {
		const pixels = host.AbsoluteSize.X;
		if (pixels > 0) setWidth(math.round(pixels / (doc?.scale ?? 1)));
	}
	useEffect(() => {
		if (frame.current) measure(frame.current);
	}, [doc?.scale]);
	useEffect(() => {
		if (!compact) setMenu(false);
	}, [compact]);
	useEffect(() => {
		const listener = onInputBegan((input, processed) => {
			if (input.KeyCode === Enum.KeyCode.Escape) {
				setMenu(false);
				setSearch(false);
			} else if (!processed && input.KeyCode === Enum.KeyCode.K && !getFocusedTextBox() &&
				(isCtrlDown() || isKeyDown(Enum.KeyCode.LeftMeta) || isKeyDown(Enum.KeyCode.RightMeta))) {
				setSearch((value) => !value);
			}
		});
		return () => listener.Disconnect();
	}, []);

	return (
		<frame BackgroundTransparency={1} BorderSizePixel={0} Size={UDim2.fromScale(1, 1)}
			ref={frame} Change={{ AbsoluteSize: measure }}>
			<div class={dark ? "sd site dark" : "sd site light"}>
				<Header page={page} navigate={navigate} compact={compact} menu={menu} width={width}
					toggle={() => setMenu(!menu)} dark={dark} theme={() => setDark(!dark)} search={() => setSearch(true)} />
				<div class="sd-body">
					{(!compact || menu) && <Navigation page={page} navigate={navigate} compact={compact} />}
					{!menu && <Page key={page} page={page} navigate={navigate} width={width} />}
					{width >= 1280 && <Contents page={page} navigate={navigate} />}
				</div>
				{search && <Search navigate={navigate} close={() => setSearch(false)} />}
				<Toaster />
			</div>
		</frame>
	);
}
