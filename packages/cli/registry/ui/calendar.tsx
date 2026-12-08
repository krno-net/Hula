// shadcn-html calendar, as a React port of calendar.js: a month grid; pick a day, page through months.
import { useState } from "@rbxts/react";
import { Hula } from "@hula/core";

/** A day as "YYYY-MM-DD", the format of <input type="date">. */
export type DateString = string;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

export function dateString(year: number, month: number, day: number): DateString {
	return "%04d-%02d-%02d".format(year, month, day);
}

export function parseDate(text: string | undefined): [number, number, number] | undefined {
	if (text === undefined) return undefined;
	const [y, m, d] = text.match("^(%d+)%-(%d+)%-(%d+)$") as LuaTuple<[string?, string?, string?]>;
	if (y === undefined || m === undefined || d === undefined) return undefined;
	return [tonumber(y)!, tonumber(m)!, tonumber(d)!];
}

function daysIn(year: number, month: number): number {
	return os.date("*t", os.time({ year, month: month + 1, day: 0 })).day;
}

function weekdayOf(year: number, month: number, day: number): number {
	return os.date("*t", os.time({ year, month, day, hour: 12 })).wday - 1; // 0 = Sunday
}

function today(): [number, number, number] {
	const t = os.date("*t");
	return [t.year, t.month, t.day];
}

export function Calendar(props: { value?: DateString; onChange?: (value: DateString) => void; min?: DateString; max?: DateString }) {
	const picked = parseDate(props.value);
	const now = today();
	const [view, setView] = useState<[number, number]>(picked !== undefined ? [picked[0], picked[1]] : [now[0], now[1]]);
	const [year, month] = view;
	const move = (delta: number) => {
		const index = year * 12 + (month - 1) + delta;
		setView([math.floor(index / 12), (index % 12) + 1]);
	};

	// Six rows of seven: the tail of last month, this month, the head of next month.
	const first = weekdayOf(year, month, 1);
	const count = daysIn(year, month);
	const before = daysIn(month === 1 ? year - 1 : year, month === 1 ? 12 : month - 1);
	const cells: { y: number; m: number; d: number; outside: boolean }[] = [];
	for (let i = first - 1; i >= 0; i--) cells.push({ y: month === 1 ? year - 1 : year, m: month === 1 ? 12 : month - 1, d: before - i, outside: true });
	for (let d = 1; d <= count; d++) cells.push({ y: year, m: month, d, outside: false });
	for (let d = 1; cells.size() < 42; d++) cells.push({ y: month === 12 ? year + 1 : year, m: month === 12 ? 1 : month + 1, d, outside: true });
	const rows: (typeof cells)[] = [];
	for (let r = 0; r < 6; r++) rows.push(cells.move(r * 7, r * 7 + 6, 0, []));

	const todayText = dateString(now[0], now[1], now[2]);
	return (
		<div class="calendar" style="width: 17.25rem">
			<div class="calendar-header" style="width: 100%">
				<button class="calendar-nav" aria-label="Previous month" onClick={() => move(-1)}>
					‹
				</button>
				<span class="calendar-heading">{`${MONTHS[month - 1]} ${year}`}</span>
				<button class="calendar-nav" aria-label="Next month" onClick={() => move(1)}>
					›
				</button>
			</div>
			<table class="calendar-grid" role="grid">
				<thead>
					<tr>
						{WEEKDAYS.map((w) => (
							<th key={w} class="calendar-day-label">
								{w}
							</th>
						))}
					</tr>
				</thead>
				<tbody>
					{rows.map((row, r) => (
						<tr key={`week-${r}`}>
							{row.map((cell) => {
								const text = dateString(cell.y, cell.m, cell.d);
								const disabled = (props.min !== undefined && text < props.min) || (props.max !== undefined && text > props.max);
								return (
									<td
										key={text}
										class="calendar-day"
										data-outside={cell.outside ? "" : undefined}
										data-today={text === todayText ? "" : undefined}
										data-selected={text === props.value ? "" : undefined}
										data-disabled={disabled ? "" : undefined}
									>
										<button
											type="button"
											disabled={disabled}
											onClick={() => {
												if (disabled) return;
												if (cell.outside) setView([cell.y, cell.m]);
												props.onChange?.(text);
											}}
										>
											{tostring(cell.d)}
										</button>
									</td>
								);
							})}
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
}
