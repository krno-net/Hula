/** Joins class names, skipping empty ones: cn("btn", active && "is-active"). */
export function cn(...parts: Array<string | undefined | false>): string {
	const out: string[] = [];
	for (const p of parts) if (p !== undefined && p !== false && p !== "") out.push(p);
	return out.join(" ");
}
