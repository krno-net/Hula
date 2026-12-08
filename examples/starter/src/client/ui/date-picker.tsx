// A date field: shadcn-html's .input as a button that opens a Calendar in a popover.
// shadcn-html leaves this to the browser's <input type="date">; Roblox has no native picker, so this builds one.
import { useMemo, useState } from "@rbxts/react";
import { Hula } from "@hula/core";
import { Calendar, parseDate, type DateString } from "./calendar";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
let ids = 0;

export function DatePicker(props: { value?: DateString; onChange?: (value: DateString) => void; placeholder?: string; min?: DateString; max?: DateString }) {
	const id = useMemo(() => `date-picker-${++ids}`, []);
	const [open, setOpen] = useState(false);
	const [ownValue, setOwnValue] = useState(props.value);
	const value = props.value ?? ownValue;
	const parts = parseDate(value);
	return (
		<>
			<button class="input" style="text-align: left" popovertarget={id}>
				{parts !== undefined ? `${MONTHS[parts[1] - 1]} ${parts[2]}, ${parts[0]}` : props.placeholder ?? "Pick a date"}
			</button>
			<div id={id} class="popover" popover data-align="start" style="width: auto; padding: 0; border: none; background-color: transparent" open={open} onToggle={(e) => setOpen(e.target.open)}>
				<Calendar
					value={value}
					min={props.min}
					max={props.max}
					onChange={(picked) => {
						if (props.value === undefined) setOwnValue(picked);
						props.onChange?.(picked);
						setOpen(false);
					}}
				/>
			</div>
		</>
	);
}
