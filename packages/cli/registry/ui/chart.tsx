// Grouped bars share one zero baseline and one ordered set of series across the plot, legend and tooltip.
import { Children, createContext, useContext, useState, type Element, type ReactNode } from "@rbxts/react";
import { cn, Hula } from "@hula/core";

export type ChartConfig = Readonly<Record<string, { label?: string; color?: string }>>;
type ChartRow = Readonly<Record<string, string | number | undefined>>;
type Part = { className?: string };
type ContentProps = Part & { content?: Element };
type BarProps = Part & { dataKey: string; fill?: string; radius?: number };
type AxisProps = Part & { dataKey: string; tickFormatter?: (value: string) => string };
type Series = { dataKey: string; label: string; color: string };
type Group = { label: string; values: number[] };

export interface ChartContainerProps extends Part {
	config: ChartConfig;
	children?: ReactNode;
	style?: string;
	"aria-label"?: string;
}

export interface BarChartProps extends Part {
	data: readonly ChartRow[];
	children?: ReactNode;
}

const MAX_GROUPS = 48;
const PALETTE = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];
const Config = createContext<ChartConfig>({});
const Chart = createContext<ReturnType<typeof buildChart> | undefined>(undefined);
const ActiveGroup = createContext<Group | undefined>(undefined);

export function ChartContainer(props: ChartContainerProps) {
	return (
		<Config.Provider value={props.config}>
			<div class={cn("chart-container", props.className)} style={props.style} role="group" aria-label={props["aria-label"] ?? "Bar chart"}>
				{props.children}
			</div>
		</Config.Provider>
	);
}

export function BarChart({ data = [], children, className }: BarChartProps) {
	const config = useContext(Config);
	const parts = readParts(children, config);
	const chart = buildChart(data, parts.series, parts.axis?.props.dataKey);
	return (
		<div class={cn("bar-chart", className)}>
			{chart.groups.isEmpty() || chart.series.isEmpty() ? (
				<div class="chart-empty" role="status">No data</div>
			) : (
				<Chart.Provider value={chart}>
					<div class="chart-plot">
						<frame BackgroundTransparency={1} Size={UDim2.fromScale(1, 1)}>
							{parts.grid}
							{parts.bars}
							{parts.tooltip}
						</frame>
					</div>
					{parts.axis}
					{parts.legend}
				</Chart.Provider>
			)}
		</div>
	);
}

export function Bar({ dataKey, className, radius }: BarProps) {
	const chart = useContext(Chart);
	if (!chart) return undefined;
	const index = chart.series.findIndex((item) => item.dataKey === dataKey);
	if (index < 0) return undefined;
	const slot = 0.8 / chart.series.size();
	const corner = radius !== undefined && math.abs(radius) < math.huge ? `border-radius: ${math.clamp(radius, 0, 64)}px;` : "";
	const style = `background-color: ${chart.series[index].color};${corner}`;
	return (
		<>
			{chart.groups.map((group, i) => {
				const value = group.values[index];
				if (value === 0) return false;
				const height = math.abs(value) / chart.magnitude / chart.span;
				const top = value > 0 ? chart.baseline - height : chart.baseline;
				return (
					<frame key={i} BackgroundTransparency={1}
						Position={UDim2.fromScale((i + 0.1 + (index + 0.05) * slot) / chart.groups.size(), top)}
						Size={UDim2.fromScale(slot * 0.9 / chart.groups.size(), height)}>
						<div class={cn("chart-bar", className)} style={style} />
					</frame>
				);
			})}
		</>
	);
}

export function CartesianGrid({ className, vertical = false }: Part & { vertical?: boolean }) {
	const chart = useContext(Chart);
	if (!chart) return undefined;
	const line = <div class={cn("chart-grid-line", className)} />;
	return (
		<>
			{[0, 0.25, 0.5, 0.75, 1].map((y, i) => (
				<frame key={`row-${i}`} BackgroundTransparency={1} Position={UDim2.fromScale(0, y)} Size={new UDim2(1, 0, 0, 1)}>
					{line}
				</frame>
			))}
			{vertical && chart.groups.map((_, i) => (
				<frame key={`column-${i}`} BackgroundTransparency={1}
					Position={UDim2.fromScale((i + 0.5) / chart.groups.size(), 0)} Size={new UDim2(0, 1, 1, 0)}>
					{line}
				</frame>
			))}
		</>
	);
}

export function XAxis({ className, tickFormatter }: AxisProps) {
	const chart = useContext(Chart);
	if (!chart) return undefined;
	const count = chart.groups.size();
	const step = math.ceil(count / 8);
	return (
		<div class={cn("chart-axis", className)}>
			<frame BackgroundTransparency={1} Size={UDim2.fromScale(1, 1)}>
				{chart.groups.map(({ label }, i) => {
					if (i % step !== math.floor(step / 2)) return false;
					const width = math.min(step, 2 * i + 1, 2 * (count - i) - 1);
					return (
						<frame key={i} BackgroundTransparency={1} Position={UDim2.fromScale((i + (1 - width) / 2) / count, 0)}
							Size={UDim2.fromScale(width / count, 1)}>
							<div class="chart-tick">{tickFormatter ? tickFormatter(label) : label}</div>
						</frame>
					);
				})}
			</frame>
		</div>
	);
}

export function ChartTooltip({ content, className }: ContentProps) {
	const chart = useContext(Chart);
	const [active, setActive] = useState(-1);
	if (!chart) return undefined;
	const count = chart.groups.size();
	const group = chart.groups[active];
	const side = active < count / 2 ? 1 : 0;
	return (
		<>
			{chart.groups.map((item, i) => {
				const show = () => setActive(i);
				const hide = () => setActive((current) => current === i ? -1 : current);
				const values = chart.series.map((series, j) => `${series.label} ${item.values[j]}`);
				return (
					<textbutton key={`group-${i}`} Text={`${item.label}, ${values.join(", ")}`} TextTransparency={1}
						BackgroundTransparency={1} AutoButtonColor={false} Selectable={true} ZIndex={2}
						Position={UDim2.fromScale(i / count, 0)} Size={UDim2.fromScale(1 / count, 1)}
						Event={{ MouseEnter: show, MouseLeave: hide, SelectionGained: show, SelectionLost: hide,
							Activated: () => setActive((current) => current === i ? -1 : i) }} />
				);
			})}
			{group && (
				<frame BackgroundTransparency={1} ZIndex={3} AnchorPoint={new Vector2(side, 0)}
					Position={UDim2.fromScale(side, 0)} Size={UDim2.fromScale(0.48, 0)} AutomaticSize={Enum.AutomaticSize.Y}>
					<ActiveGroup.Provider value={group}>
						<div class={cn("chart-tooltip", className)} role="tooltip">{content ?? <ChartTooltipContent />}</div>
					</ActiveGroup.Provider>
				</frame>
			)}
		</>
	);
}

export function ChartTooltipContent({ className }: Part) {
	const chart = useContext(Chart);
	const group = useContext(ActiveGroup);
	if (!chart || !group) return undefined;
	return (
		<div class={cn("chart-tooltip-content", className)}>
			<div class="chart-tooltip-label">{group.label}</div>
			{chart.series.map((series, i) => (
				<div key={series.dataKey} class="chart-entry">
					<Swatch color={series.color} />
					<span class="chart-name">{series.label}</span>
					<span class="chart-value">{group.values[i]}</span>
				</div>
			))}
		</div>
	);
}

export function ChartLegend({ content, className }: ContentProps) {
	return <div class={cn("chart-legend", className)}>{content ?? <ChartLegendContent />}</div>;
}

export function ChartLegendContent({ className }: Part) {
	const chart = useContext(Chart);
	if (!chart) return undefined;
	return (
		<div class={cn("chart-legend-content", className)}>
			{chart.series.map((series) => (
				<div key={series.dataKey} class="chart-entry">
					<Swatch color={series.color} />
					<span class="chart-name">{series.label}</span>
				</div>
			))}
		</div>
	);
}

function Swatch({ color }: { color: string }) {
	return <span class="chart-swatch" style={`background-color: ${color};`} />;
}

function isElement(node: ReactNode): node is Element {
	return typeIs(node, "table") && "type" in node && "props" in node;
}

function readParts(children: ReactNode, config: ChartConfig) {
	const series: Series[] = [];
	const bars: Element[] = [];
	let axis: Element<AxisProps> | undefined;
	let grid: Element | undefined;
	let tooltip: Element | undefined;
	let legend: Element | undefined;
	for (const node of Children.toArray(children)) {
		if (!isElement(node)) continue;
		if (node.type === XAxis) axis = node;
		else if (node.type === CartesianGrid) grid = node;
		else if (node.type === ChartTooltip) tooltip = node;
		else if (node.type === ChartLegend) legend = node;
		else if (node.type === Bar && series.size() < PALETTE.size()) {
			const { dataKey, fill }: BarProps = node.props;
			if (!dataKey || series.some((item) => item.dataKey === dataKey)) continue;
			const entry = config?.[dataKey];
			const color = fill === `var(--color-${dataKey})` ? entry?.color : fill ?? entry?.color;
			const safeColor = typeIs(color, "string") && color !== "" && color.size() <= 128 && color.find("[;{}]")[0] === undefined;
			series.push({ dataKey, label: entry?.label ?? dataKey, color: safeColor ? color : PALETTE[series.size()] });
			bars.push(node);
		}
	}
	return { series, bars, axis, grid, tooltip, legend };
}

function buildChart(data: readonly ChartRow[], series: Series[], axisKey?: string) {
	const groups: Group[] = [];
	let high = 0;
	let low = 0;
	for (let i = 0; i < math.min(data.size(), MAX_GROUPS); i++) {
		const row = data[i];
		if (!typeIs(row, "table")) continue;
		const label = axisKey !== undefined ? row[axisKey] : undefined;
		const values = series.map(({ dataKey }) => {
			const value = row[dataKey];
			if (!typeIs(value, "number") || !(math.abs(value) < math.huge)) return 0;
			high = math.max(high, value);
			low = math.min(low, value);
			return value;
		});
		groups.push({ label: tostring(label ?? i + 1), values });
	}
	// Normalize before subtraction so opposite finite extremes cannot overflow the range.
	const magnitude = math.max(high, -low) || 1;
	const span = (high / magnitude - low / magnitude) || 1;
	return { groups, series, magnitude, span, baseline: low === 0 ? 1 : high / magnitude / span };
}
