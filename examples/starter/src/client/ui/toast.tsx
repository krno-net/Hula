// shadcn-html toast, as a React port of toast.js: call toast("Saved") anywhere and render <Toaster /> once.
import { useEffect, useState } from "@rbxts/react";
import { Hula } from "@hula/core";

export type ToastVariant = "default" | "success" | "warning" | "info" | "destructive";

export interface ToastOptions {
	title?: string;
	description?: string;
	variant?: ToastVariant;
	/** Seconds on screen; math.huge keeps it until dismissed. Default 4. */
	duration?: number;
	action?: { label: string; onClick?: () => void };
	onDismiss?: () => void;
}

interface Entry extends ToastOptions {
	id: number;
}

const MAX_VISIBLE = 3;
let entries: Entry[] = [];
let nextId = 0;
const listeners = new Set<(list: Entry[]) => void>();

function publish() {
	for (const listener of listeners) listener(entries);
}

function remove(id: number) {
	const gone = entries.find((e) => e.id === id);
	entries = entries.filter((e) => e.id !== id);
	publish();
	gone?.onDismiss?.();
}

function show(options: ToastOptions | string, variant?: ToastVariant): number {
	const o: ToastOptions = typeIs(options, "string") ? { title: options } : options;
	nextId++;
	const id = nextId;
	entries = [...entries, { ...o, variant: variant ?? o.variant, id }];
	// The oldest goes when there are too many, as in toast.js.
	while (entries.size() > MAX_VISIBLE) remove(entries[0].id);
	publish();
	const duration = o.duration ?? 4;
	if (duration !== math.huge) task.delay(duration, () => remove(id));
	return id;
}

/** toast("Saved"), toast.success(...), toast.error(...), toast.dismiss(). */
export const toast = setmetatable(
	{
		show: (o: ToastOptions | string) => show(o),
		success: (o: ToastOptions | string) => show(o, "success"),
		warning: (o: ToastOptions | string) => show(o, "warning"),
		info: (o: ToastOptions | string) => show(o, "info"),
		error: (o: ToastOptions | string) => show(o, "destructive"),
		dismiss: (id?: number) => {
			if (id !== undefined) remove(id);
			else for (const e of [...entries]) remove(e.id);
		},
	},
	{ __call: ((_: unknown, o: ToastOptions | string) => show(o)) as never },
) as unknown as ((o: ToastOptions | string) => number) & {
	show: (o: ToastOptions | string) => number;
	success: (o: ToastOptions | string) => number;
	warning: (o: ToastOptions | string) => number;
	info: (o: ToastOptions | string) => number;
	error: (o: ToastOptions | string) => number;
	dismiss: (id?: number) => void;
};

/** Where toasts appear. Render it once, near the root. */
export function Toaster({ position = "bottom-right" }: { position?: "top-left" | "top-center" | "top-right" | "bottom-left" | "bottom-center" | "bottom-right" }) {
	const [list, setList] = useState(entries);
	useEffect(() => {
		listeners.add(setList);
		return () => {
			listeners.delete(setList);
		};
	}, []);
	return (
		<div class="toast-container" data-position={position} aria-label="Notifications">
			{list.map((t) => (
				<div
					key={`toast-${t.id}`}
					class="toast"
					popover="manual"
					open
					style="position: static"
					role={t.variant === "destructive" ? "alert" : "status"}
					data-variant={t.variant === "default" ? undefined : t.variant}
				>
					<div class="toast-content">
						<div class="toast-text">
							{t.title !== undefined ? <p class="toast-title">{t.title}</p> : undefined}
							{t.description !== undefined ? <p class="toast-description">{t.description}</p> : undefined}
						</div>
						<button class="toast-close" aria-label="Dismiss" onClick={() => remove(t.id)}>
							×
						</button>
					</div>
					{t.action !== undefined ? (
						<div class="toast-actions">
							<button
								class="btn"
								data-variant="outline"
								data-size="sm"
								onClick={() => {
									t.action!.onClick?.();
									remove(t.id);
								}}
							>
								{t.action.label}
							</button>
						</div>
					) : undefined}
				</div>
			))}
		</div>
	);
}
