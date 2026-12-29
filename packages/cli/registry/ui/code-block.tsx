// Code listings with a shared scroll viewport and an application-owned copy action.
import React, { Children, useEffect, useMemo, useRef } from "@rbxts/react";
import { cn, Hula, useHulaDocument, type HtmlNode } from "@hula/core";

interface PartProps {
	className?: string;
	children?: HtmlNode;
}

export interface CodeBlockProps extends PartProps {
	size?: "default" | "sm";
	variant?: "default" | "destructive";
}

export interface CodeBlockLineProps extends PartProps {
	variant?: "default" | "highlighted" | "added" | "removed";
	lineNumber?: number;
}

type LineChild = string | React.ReactElement<CodeBlockLineProps> | boolean | undefined;

export interface CodeBlockContentProps {
	className?: string;
	children?: LineChild | readonly LineChild[];
	lineNumbers?: boolean;
	startLine?: number;
	wrap?: boolean;
	maxHeight?: number;
}

export interface CodeBlockCopyButtonProps extends PartProps {
	value: string;
	onCopy?: (value: string) => void;
	disabled?: boolean;
}

const KEYWORDS = new Set([
	"break", "continue", "do", "else", "elseif", "end", "export", "for", "function", "if",
	"local", "repeat", "return", "then", "type", "until", "while",
]);

export function CodeBlock({ children, className, size, variant }: CodeBlockProps) {
	return (
		<div class={cn("code-block", className)} data-size={size} data-variant={variant}>
			{typeIs(children, "string") ? <CodeBlockContent>{children}</CodeBlockContent> : children}
		</div>
	);
}

export function CodeBlockHeader({ children, className }: PartProps) {
	return <header class={cn("code-block-header", className)}>{children}</header>;
}

export function CodeBlockTitle({ children, className }: PartProps) {
	return <span class={cn("code-block-title", className)}>{children}</span>;
}

export function CodeBlockActions({ children, className }: PartProps) {
	return <div class={cn("code-block-actions", className)}>{children}</div>;
}

export function CodeBlockContent({ children, className, lineNumbers, startLine = 1, wrap, maxHeight = 320 }: CodeBlockContentProps) {
	const scroll = useHulaDocument()?.scroll;
	const viewport = useRef<ScrollingFrame>();
	useEffect(() => {
		const frame = viewport.current;
		if (!scroll || !frame) return;
		scroll.register(frame);
		return () => scroll.unregister(frame);
	}, [scroll]);

	const lines = useMemo(() => renderLines(children, lineNumbers ? startLine : undefined), [children, lineNumbers, startLine]);

	// Hula's CSS overflow uses a vertical canvas. Unwrapped rows need their intrinsic width on X too.
	return (
		<div class={cn("code-block-content", wrap === true && "code-block-wrap", className)} role="region" aria-label="Code">
			<scrollingframe
				ref={viewport}
				Size={UDim2.fromScale(1, 0)}
				AutomaticSize={Enum.AutomaticSize.Y}
				CanvasSize={new UDim2()}
				AutomaticCanvasSize={wrap ? Enum.AutomaticSize.Y : Enum.AutomaticSize.XY}
				ScrollingDirection={wrap ? Enum.ScrollingDirection.Y : Enum.ScrollingDirection.XY}
				BackgroundTransparency={1}
				BorderSizePixel={0}
				ScrollBarThickness={4}
				ClipsDescendants={true}
				Event={{
					MouseEnter: (frame) => {
						const canvas = frame.AbsoluteCanvasSize;
						const windowSize = frame.AbsoluteWindowSize;
						if (canvas.Y > windowSize.Y || canvas.X > windowSize.X) scroll?.enter(frame);
					},
					MouseLeave: (frame) => scroll?.leave(frame),
				}}
			>
				<uisizeconstraint MaxSize={new Vector2(math.huge, math.max(1, maxHeight))} />
				<div class="code-block-lines">{lines}</div>
			</scrollingframe>
		</div>
	);
}

export function CodeBlockLine({ children, className, variant, lineNumber }: CodeBlockLineProps) {
	const marker = variant === "added" ? "+" : variant === "removed" ? "-" : variant === "highlighted" ? ">" : " ";
	return (
		<div class={cn("code-block-line", className)} data-variant={variant}>
			{lineNumber !== undefined ? <span class="code-block-number">{lineNumber}</span> : undefined}
			<span class="code-block-marker">{marker}</span>
			<code class="code-block-text">{children === "" || children === undefined ? " " : children}</code>
		</div>
	);
}

export function CodeBlockFooter({ children, className }: PartProps) {
	return <footer class={cn("code-block-footer", className)}>{children}</footer>;
}

export function CodeBlockCopyButton({ children, className, value, onCopy, disabled }: CodeBlockCopyButtonProps) {
	return (
		<button
			class={cn("code-block-copy-button", className)}
			type="button"
			aria-label="Copy code"
			disabled={disabled || onCopy === undefined}
			onClick={() => onCopy?.(value)}
		>
			{children ?? "Copy"}
		</button>
	);
}

/** Color Luau statement keywords and comment lines without generating rich text. */
export function useHighlightedCode(value: string, language = "luau") {
	const keywords = language === "luau" || language === "lua";
	return useMemo(() => splitLines(value).map((line, index) => {
		if (!keywords) return <CodeBlockLine key={index}>{line}</CodeBlockLine>;
		const [token] = line.match("^%s*[%a_][%w_]*");
		if (typeIs(token, "string") && KEYWORDS.has(token.gsub("^%s+", "")[0])) {
			return (
				<CodeBlockLine key={index} className="code-block-statement">
					<span class="code-block-keyword">{token}</span>
					<span class="code-block-tail">{line.sub(token.size() + 1)}</span>
				</CodeBlockLine>
			);
		}
		const comment = line.find("^%s*%-%-")[0] !== undefined;
		return <CodeBlockLine key={index} className={comment ? "code-block-comment" : undefined}>{line}</CodeBlockLine>;
	}), [value, keywords]);
}

function renderLines(children: CodeBlockContentProps["children"], startLine?: number) {
	// Keep unnumbered streaming output in a single native label, even with blank lines.
	if (startLine === undefined && typeIs(children, "string")) {
		const [text] = children.gsub("\r\n?", "\n");
		return <code class="code-block-plain">{text}</code>;
	}
	const lines: React.Element[] = [];
	function append(props: CodeBlockLineProps) {
		const index = lines.size();
		const lineNumber = props.lineNumber ?? (startLine !== undefined ? startLine + index : undefined);
		lines.push(<CodeBlockLine key={index} {...props} lineNumber={lineNumber} />);
	}

	Children.forEach<LineChild>(children, (child) => {
		if (child === undefined || typeIs(child, "boolean")) return;
		const props = typeIs(child, "string") || child.type !== CodeBlockLine ? { children: child } : child.props;
		if (!typeIs(props.children, "string") || props.children.find("[\r\n]")[0] === undefined) return append(props);
		for (const line of splitLines(props.children)) append({ ...props, children: line });
	});
	return lines;
}

function splitLines(value: string) {
	const [source] = value.gsub("\r\n?", "\n");
	return source.split("\n");
}
