// One visible question at a time. The root keeps answers while inactive controls are unmounted.
import { Children, createContext, useContext, useEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from "@rbxts/react";
import { cn, Hula, type HtmlProps } from "@hula/core";

export type QuestionnaireAnswers = Record<string, string | string[]>;
export type QuestionnaireItemStatus = "unanswered" | "answered" | "skipped";

export interface QuestionnaireItemDefinition {
	name: string;
	required?: boolean;
	multiple?: boolean;
	disabled?: boolean;
}

export interface QuestionnaireProps {
	children?: ReactNode;
	items?: readonly QuestionnaireItemDefinition[];
	item?: string;
	defaultItem?: string;
	onItemChange?: (name: string) => void;
	onSubmit?: (answers: QuestionnaireAnswers) => void;
	className?: string;
	style?: string;
	"aria-label"?: string;
}

export interface QuestionnaireItemProps extends QuestionnaireItemDefinition {
	children?: ReactNode;
	"aria-label"?: string;
	invalid?: boolean;
	onStatusChange?: (status: QuestionnaireItemStatus) => void;
	className?: string;
	style?: string;
}

interface Item extends QuestionnaireItemDefinition {
	choices: (HtmlProps & { value: string })[];
	input?: HtmlProps;
	invalid?: boolean;
}

interface Draft {
	selected: string[];
	text: string;
	skipped?: boolean;
}

interface Question extends Draft, QuestionnaireItemDefinition {
	status: QuestionnaireItemStatus;
	invalid: boolean;
}

type Action = "Previous" | "Skip" | "Next" | "Submit";
interface QuestionnaireState {
	byName: Map<string, Question>;
	current: Question;
	index: number;
	last: boolean;
	edit: (draft: Draft) => void;
	navigate: (action: Action) => void;
}

const Context = createContext<QuestionnaireState | undefined>(undefined);

export function Questionnaire(props: QuestionnaireProps) {
	const [name, setName] = useState(props.defaultItem);
	const [drafts, setDrafts] = useState<Record<string, Draft>>({});
	const [attempted, setAttempted] = useState<string>();
	const items = useMemo(() => readItems(props), [props.children, props.items]);
	const questions = items.map((item) => resolveQuestion(item, drafts[item.name], attempted));
	const byName = new Map<string, Question>();
	for (const question of questions) byName.set(question.name, question);
	const index = math.max(0, questions.findIndex((question) => question.name === (props.item ?? name)));
	const current = questions[index];
	if (!current) return <></>;
	const last = index === questions.size() - 1;

	function edit(draft: Draft) {
		setDrafts((previous) => ({ ...previous, [current.name]: draft }));
		setAttempted(undefined);
	}

	function goTo(question: Question) {
		if (question.name === current.name) return;
		if (props.item === undefined) setName(question.name);
		props.onItemChange?.(question.name);
	}

	function navigate(action: Action) {
		if (action === "Previous") {
			setAttempted(undefined);
			goTo(questions[index - 1]);
			return;
		}
		if (action === "Skip") {
			edit({ selected: [], text: "", skipped: true });
			if (!last) goTo(questions[index + 1]);
			return;
		}

		const candidates = action === "Submit" ? questions : [current];
		const failed = candidates.find((question) => question.invalid || question.status === "unanswered");
		if (failed) {
			setAttempted(failed.name);
			goTo(failed);
			return;
		}
		if (!last) {
			goTo(questions[index + 1]);
			return;
		}

		const answers: QuestionnaireAnswers = {};
		for (const question of questions) {
			if (question.status !== "answered") continue;
			const values = [...question.selected];
			if (hasText(question.text)) values.push(question.text);
			answers[question.name] = question.multiple ? values : values[0];
		}
		props.onSubmit?.(answers);
	}

	return (
		<Context.Provider value={{ byName, current, index, last, edit, navigate }}>
			<div
				class={cn("questionnaire", props.className)}
				style={props.style}
				role="form"
				aria-label={props["aria-label"] ?? "Questionnaire"}
				data-current={index + 1}
				data-total={questions.size()}
				data-first={index === 0}
				data-last={last}
			>
				{props.children}
			</div>
		</Context.Provider>
	);
}

export function QuestionnaireProgress(props: HtmlProps) {
	const state = useContext(Context);
	if (!state) return <></>;
	const current = state.index + 1;
	const total = state.byName.size();
	return (
		<div
			role="progressbar"
			aria-label="Questionnaire progress"
			{...props}
			className={cn("questionnaire-progress", props.className)}
			aria-valuemin={1}
			aria-valuemax={total}
			aria-valuenow={current}
		>
			{props.children ?? `Question ${current} of ${total}`}
		</div>
	);
}

export function QuestionnaireItem(props: QuestionnaireItemProps) {
	const state = useContext(Context);
	const question = state?.byName.get(props.name);
	const status = question?.status;
	const previous = useRef(status);
	useEffect(() => {
		if (status !== undefined && status !== previous.current) props.onStatusChange?.(status);
		previous.current = status;
	}, [status]);
	if (!question || state?.current !== question) return <></>;
	return (
		<div
			class={cn("questionnaire-item", props.className)}
			style={props.style}
			role="group"
			aria-label={props["aria-label"]}
			data-status={status}
			data-required={question.required}
			data-multiple={question.multiple}
			aria-invalid={question.invalid ? "true" : undefined}
		>
			{props.children}
		</div>
	);
}

export function QuestionnaireTitle(props: HtmlProps) {
	return <div role="heading" aria-level={2} {...props} className={cn("questionnaire-title", props.className)} />;
}

export function QuestionnaireDescription(props: HtmlProps) {
	return <div {...props} className={cn("questionnaire-description", props.className)} />;
}

export function QuestionnaireChoices(props: HtmlProps) {
	const question = useContext(Context)?.current;
	return <div role={question?.multiple ? "group" : "radiogroup"} {...props} className={cn("questionnaire-choices", props.className)} />;
}

export function QuestionnaireChoice(props: HtmlProps & { value: string }) {
	const state = useContext(Context);
	if (!state) return <></>;
	const { value, children, className, onChange, onClick } = props;
	const { multiple, selected, text, invalid } = state.current;
	const checked = selected.includes(value);
	return (
		<button
			{...props}
			className={cn("questionnaire-choice", className)}
			type="button"
			role={multiple ? "checkbox" : "radio"}
			aria-checked={checked ? "true" : "false"}
			aria-invalid={invalid ? "true" : undefined}
			value={value}
			onClick={(event) => {
				onClick?.(event);
				if (checked && !multiple) return;
				const selection = checked ? selected.filter((option) => option !== value) : [...selected, value];
				state.edit({ selected: multiple ? selection : [value], text: multiple ? text : "" });
				onChange?.({ ...event, target: { ...event.target, checked: !checked } });
			}}
		>
			<span class="questionnaire-indicator" aria-hidden="true" />
			<div class="questionnaire-label">{children ?? value}</div>
		</button>
	);
}

export function QuestionnaireInput(props: HtmlProps) {
	const state = useContext(Context);
	// Roblox can fire the previous Text change handler while applying a new value.
	const renderedText = useRef(state?.current.text);
	renderedText.current = state?.current.text;
	if (!state) return <></>;
	const { multiple, selected, text, invalid } = state.current;
	return (
		<input
			type="text"
			aria-label={props.placeholder ?? "Other answer"}
			{...props}
			className={cn("questionnaire-input", props.className)}
			aria-invalid={invalid ? "true" : undefined}
			value={text}
			onChange={(event) => {
				const value = event.target.value;
				if (value === renderedText.current) return;
				state.edit({ selected: multiple || !hasText(value) ? selected : [], text: value });
				props.onChange?.(event);
			}}
		/>
	);
}

export function QuestionnaireError(props: HtmlProps) {
	const question = useContext(Context)?.current;
	if (!question?.invalid) return <></>;
	return (
		<div role="alert" {...props} className={cn("questionnaire-error", props.className)}>
			{props.children ?? (question.required ? "Choose an answer to continue." : "Choose an answer or skip this question.")}
		</div>
	);
}

export function QuestionnaireActions(props: HtmlProps) {
	return <div {...props} className={cn("questionnaire-actions", props.className)} />;
}

export function QuestionnairePrevious(props: HtmlProps) {
	return useAction("Previous", props);
}

export function QuestionnaireSkip(props: HtmlProps) {
	return useAction("Skip", props);
}

export function QuestionnaireNext(props: HtmlProps) {
	return useAction("Next", props);
}

export function QuestionnaireSubmit(props: HtmlProps) {
	return useAction("Submit", props);
}

function useAction(action: Action, props: HtmlProps) {
	const state = useContext(Context);
	if (!state) return <></>;
	const { index, current, last } = state;
	if ((action === "Previous" && index === 0) || (action === "Skip" && current.required)) return <></>;
	if ((action === "Next" && last) || (action === "Submit" && !last)) return <></>;
	const skipped = action === "Skip" && current.status === "skipped";
	return (
		<button
			{...props}
			type="button"
			className={cn("questionnaire-action", props.className)}
			data-action={action.lower()}
			data-status={current.status}
			onClick={(event) => {
				props.onClick?.(event);
				state.navigate(action);
			}}
		>
			{props.children ?? (skipped ? "Skipped" : action)}
		</button>
	);
}

function hasText(text: string) {
	return text.find("%S")[0] !== undefined;
}

// Read the authored controls before rendering so resumed steps can validate earlier answers too.
function readItems(props: QuestionnaireProps) {
	const parts = collectParts(props.children, QuestionnaireItem);
	const byName = new Map<string, QuestionnaireItemProps>();
	for (const item of parts) byName.set(item.name, item);
	const items: Item[] = [];
	for (const definition of props.items ?? parts) {
		const item = byName.get(definition.name);
		if (!item || item.disabled || definition.disabled) continue;
		items.push({
			name: item.name,
			multiple: item.multiple ?? definition.multiple,
			required: item.required ?? definition.required,
			invalid: item.invalid,
			choices: collectParts(item.children, QuestionnaireChoice),
			input: collectParts(item.children, QuestionnaireInput)[0],
		});
		byName.delete(item.name);
	}
	return items;
}

function resolveQuestion(item: Item, draft: Draft | undefined, attempted?: string): Question {
	const { name, multiple, required, input } = item;
	const text = input && !input.disabled ? tostring(input.value ?? draft?.text ?? input.defaultValue ?? "") : "";
	const filled = hasText(text);
	const selected: string[] = [];
	if (multiple || !filled) {
		for (const choice of item.choices) {
			if (choice.disabled) continue;
			if (choice.checked ?? draft?.selected.includes(choice.value) ?? choice.defaultChecked) {
				selected.push(choice.value);
				if (!multiple) break;
			}
		}
	}
	const answered = selected.size() > 0 || filled;
	const status = answered ? "answered" : draft?.skipped && !required ? "skipped" : "unanswered";
	const invalid = item.invalid === true || (attempted === name && status === "unanswered");
	return { name, required, multiple, selected, text, status, invalid };
}

function collectParts<P extends defined>(children: ReactNode, part: (props: P) => ReactElement, found: P[] = []) {
	for (const child of Children.toArray(children)) {
		if (!typeIs(child, "table")) continue;
		const element = child as ReactElement<{ children?: ReactNode }>;
		if (element.type === part) found.push((child as ReactElement<P>).props);
		else if (element.type !== Questionnaire && element.props?.children !== undefined) {
			collectParts(element.props.children, part, found);
		}
	}
	return found;
}
