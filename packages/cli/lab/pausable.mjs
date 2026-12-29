// Compile functions that wait into generators, so the lab's clock can pause and resume them as Luau does.

/** Promise methods that wait. They count wherever they are called. */
export const waitingMethods = ["expect", "await", "awaitStatus"];

/**
 * A transform for one file. `names` collects what pausing functions are called in the whole project, props included.
 * A name can also match a function that never waits. The runtime checks each one, so that costs nothing.
 */
export function pausable(ts, names) {
	const { factory } = ts;
	const isFunction = (node) => ts.isArrowFunction(node) || ts.isFunctionExpression(node) || ts.isFunctionDeclaration(node);
	const has = (node, kind) => Boolean(node.modifiers?.some((modifier) => modifier.kind === kind));
	const isAsync = (node) => has(node, ts.SyntaxKind.AsyncKeyword);
	const calleeName = ({ expression }) => (ts.isIdentifier(expression) ? expression.text : ts.isPropertyAccessExpression(expression) ? expression.name.text : undefined);
	const waitKind = (node) => {
		if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression)) return;
		const { name, expression } = node.expression;
		if (name.text === "wait" && ts.isIdentifier(expression) && expression.text === "task") return "seconds";
		if (name.text === "Wait" && node.arguments.length === 0) return "signal";
	};
	const textOf = (name) => (name && (ts.isIdentifier(name) || ts.isStringLiteral(name)) ? name.text : undefined);

	/** Whether a value can be a pausing function, such as `sold ? undefined : props.onBuy`. */
	const refers = (node) => {
		if (!node) return false;
		if (ts.isIdentifier(node)) return names.has(node.text);
		if (ts.isPropertyAccessExpression(node)) return names.has(node.name.text) && !waitingMethods.includes(node.name.text);
		if (ts.isConditionalExpression(node)) return refers(node.whenTrue) || refers(node.whenFalse);
		if (ts.isBinaryExpression(node)) return refers(node.left) || refers(node.right);
		return (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isNonNullExpression(node) || ts.isJsxExpression(node)) && refers(node.expression);
	};
	/** What a value is called: the variable, property or JSX attribute that receives it. */
	const nameFor = (node) => {
		let { parent } = node;
		if (ts.isCallExpression(parent) && calleeName(parent) === "useCallback") parent = parent.parent;
		if (ts.isJsxExpression(parent)) parent = parent.parent;
		return ts.isVariableDeclaration(parent) || ts.isPropertyAssignment(parent) || ts.isJsxAttribute(parent) ? textOf(parent.name) : undefined;
	};
	const pausesByName = (node) => ts.isCallExpression(node) && (ts.isIdentifier(node.expression) || ts.isPropertyAccessExpression(node.expression)) &&
		names.has(calleeName(node)) && (ts.isPropertyAccessExpression(node.expression) || !waitingMethods.includes(calleeName(node)));

	return (context) => (source) => {
		const pausing = new Set();
		const guards = (node) => ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "pcall" &&
			(pausing.has(node.arguments[0]) || refers(node.arguments[0]));
		const pauses = (fn) => {
			// Rendering and effects cannot wait, so a call by name inside them starts on its own.
			const own = fn.name?.text ?? nameFor(fn) ?? "";
			const hook = ts.isCallExpression(fn.parent) && /^use(?!Callback$)[A-Z]/.test(calleeName(fn.parent) ?? "");
			const direct = /^([A-Z]|use[A-Z])/.test(own) || hook;
			let found = false;
			const visit = (node) => {
				if (found || (isFunction(node) && node !== fn)) return;
				if (waitKind(node) || (!direct && (pausesByName(node) || guards(node)))) found = true;
				else ts.forEachChild(node, visit);
			};
			if (fn.body) visit(fn.body);
			return found;
		};
		ts.setParentRecursive?.(source, false);
		for (let before = -1; before !== pausing.size + names.size;) {
			before = pausing.size + names.size;
			const visit = (node) => {
				if (isFunction(node) && !node.asteriskToken && !isAsync(node) && !has(node, ts.SyntaxKind.DefaultKeyword) && !pausing.has(node) && pauses(node)) {
					pausing.add(node);
					const name = node.name?.text ?? nameFor(node);
					if (name) names.add(name);
				}
				if ((ts.isJsxAttribute(node) || ts.isPropertyAssignment(node) || ts.isVariableDeclaration(node)) && refers(node.initializer)) {
					const name = textOf(node.name);
					if (name) names.add(name);
				}
				if (ts.isBindingElement(node) && node.propertyName && names.has(textOf(node.propertyName)) && ts.isIdentifier(node.name)) names.add(node.name.text);
				ts.forEachChild(node, visit);
			};
			visit(source);
		}

		const hoisted = new Set();
		const list = (items) => factory.createArrayLiteralExpression(items);
		const wrap = (fn, body) => factory.createCallExpression(factory.createIdentifier("__yielding"), undefined, [
			factory.createFunctionExpression(undefined, factory.createToken(ts.SyntaxKind.AsteriskToken), undefined, undefined, fn.parameters, undefined, body),
		]);
		/** The owner, the function or its name, the arguments, and whether a missing function is fine. */
		const callParts = (node, visit) => {
			const args = list(node.arguments.map((argument) => ts.visitNode(argument, visit)));
			const optional = node.questionDotToken || (ts.isOptionalChain?.(node) ?? false) ? [factory.createTrue()] : [];
			if (!ts.isPropertyAccessExpression(node.expression)) return [factory.createVoidZero(), ts.visitNode(node.expression, visit), args, ...optional];
			return [ts.visitNode(node.expression.expression, visit), factory.createStringLiteral(node.expression.name.text), args, ...optional];
		};
		const call = (name, args) => factory.createCallExpression(factory.createIdentifier(name), undefined, args);

		// `mode` is how this function waits: "yield", "await", or undefined when it cannot.
		const rewrite = (mode) => (node) => {
			if (isFunction(node)) {
				if (!pausing.has(node)) return ts.visitEachChild(node, rewrite(isAsync(node) ? "await" : undefined), context);
				const visited = ts.visitEachChild(node, rewrite("yield"), context);
				const body = ts.isBlock(visited.body) ? visited.body : factory.createBlock([factory.createReturnStatement(visited.body)], true);
				if (!ts.isFunctionDeclaration(node)) return wrap(visited, body);
				const modifiers = node.modifiers?.filter(({ kind }) => kind === ts.SyntaxKind.ExportKeyword);
				const statement = factory.createVariableStatement(modifiers, factory.createVariableDeclarationList(
					[factory.createVariableDeclaration(node.name, undefined, undefined, wrap(visited, body))], ts.NodeFlags.None));
				hoisted.add(statement);
				return statement;
			}
			const kind = mode && waitKind(node);
			if (kind) {
				const value = kind === "seconds"
					? node.arguments[0] ? ts.visitNode(node.arguments[0], rewrite(mode)) : factory.createNumericLiteral(0)
					: ts.visitNode(node.expression.expression, rewrite(mode));
				const wait = factory.createObjectLiteralExpression([factory.createPropertyAssignment(kind, value)]);
				return factory.createParenthesizedExpression(mode === "yield" ? factory.createYieldExpression(undefined, wait) : factory.createAwaitExpression(call("__wait", [wait])));
			}
			if (mode && (pausesByName(node) || guards(node))) {
				const parts = guards(node)
					? [factory.createVoidZero(), factory.createIdentifier("__pcall"), list(node.arguments.map((argument) => ts.visitNode(argument, rewrite(mode))))]
					: callParts(node, rewrite(mode));
				return factory.createParenthesizedExpression(mode === "yield"
					? factory.createYieldExpression(factory.createToken(ts.SyntaxKind.AsteriskToken), call("__call", parts))
					: factory.createPropertyAccessExpression(factory.createParenthesizedExpression(factory.createAwaitExpression(call("__later", parts))), "value"));
			}
			const visited = ts.visitEachChild(node, rewrite(mode), context);
			// A function declaration can be used above its own line, so its replacement moves to the top.
			if ((ts.isBlock(visited) || ts.isSourceFile(visited)) && visited.statements.some((statement) => hoisted.has(statement))) {
				const statements = [...visited.statements.filter((statement) => hoisted.has(statement)), ...visited.statements.filter((statement) => !hoisted.has(statement))];
				return ts.isBlock(visited) ? factory.updateBlock(visited, statements) : factory.updateSourceFile(visited, statements);
			}
			return visited;
		};
		return ts.visitNode(source, rewrite());
	};
}
