// Bundle the lab's worker into the CLI package, so projects need neither Bun nor this repository.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ReactMock, ReactRobloxMock, services } from "../index";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const index = path.join(root, "packages/emulator/index.ts");
const mocks = {
	"@rbxts/react": ["ReactMock", Object.keys(ReactMock)],
	"@rbxts/react-roblox": ["ReactRobloxMock", Object.keys(ReactRobloxMock)],
	"@rbxts/services": ["services", Object.keys(services)],
} as const;

const result = await Bun.build({
	entrypoints: [path.join(root, "packages/emulator/lab/runtime.ts")],
	outdir: path.join(root, "packages/cli/lab/out"),
	naming: "runtime.mjs",
	target: "node",
	format: "esm",
	minify: { syntax: true, whitespace: true },
	plugins: [{
		name: "hula-lab",
		setup(build) {
			build.onResolve({ filter: /^@rbxts\// }, ({ path: name }) => ({ path: name, namespace: "roblox" }));
			build.onLoad({ filter: /.*/, namespace: "roblox" }, ({ path: name }) => {
				const [source, keys] = mocks[name as keyof typeof mocks];
				const names = keys.filter((key) => key !== "default");
				return {
					contents: `import { ${source} as mock } from ${JSON.stringify(index)};\nexport default mock;\nexport const { ${names.join(", ")} } = mock;`,
					loader: "ts",
				};
			});
			build.onLoad({ filter: /packages[\\/]core[\\/]src[\\/].*\.tsx$/ }, async ({ path: file }) => ({
				contents: new Bun.Transpiler({
					loader: "tsx",
					tsconfig: { compilerOptions: { jsx: "react", jsxFactory: "React.createElement", jsxFragmentFactory: "React.Fragment" } },
				}).transformSync(await Bun.file(file).text()),
				loader: "js",
			}));
		},
	}],
});
if (!result.success) {
	console.error(result.logs.join("\n"));
	process.exit(1);
}
