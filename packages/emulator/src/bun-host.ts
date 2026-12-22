// Register once at process startup in the dedicated Cloud or live demo host.
import { ReactMock, ReactRobloxMock } from "./react-host";
import { services } from "./services";

export function registerEmulatorModules(coreEntry: string, coreModule: () => Record<string, unknown>) {
	Bun.plugin({
		name: "hula-emulator",
		setup(build) {
			build.onResolve({ filter: /^@hula\/core$/ }, () => ({
				path: coreEntry,
			}));
			build.onLoad({ filter: /packages\/core\/out\/init\.luau$/ }, () => ({
				exports: coreModule(),
				loader: "object",
			}));
			build.onResolve({ filter: /^@rbxts\/react-roblox$/ }, () => ({ path: "react-roblox", namespace: "hula-mock" }));
			build.onResolve({ filter: /^@rbxts\/react$/ }, () => ({ path: "react", namespace: "hula-mock" }));
			build.onResolve({ filter: /^@rbxts\/services$/ }, () => ({ path: "services", namespace: "hula-mock" }));
			build.onLoad({ filter: /.*/, namespace: "hula-mock" }, (args) => {
				if (args.path === "react-roblox") return { exports: ReactRobloxMock, loader: "object" };
				if (args.path === "react") return { exports: ReactMock, loader: "object" };
				return { exports: services, loader: "object" };
			});
			build.onLoad({ filter: /@rbxts[+/]react-roblox/ }, () => ({
				exports: ReactRobloxMock,
				loader: "object",
			}));
			build.onLoad({ filter: /@rbxts[+/]react[^-]/ }, () => ({
				exports: ReactMock,
				loader: "object",
			}));
			build.onLoad({ filter: /@rbxts[+/]services/ }, () => ({
				exports: services,
				loader: "object",
			}));
			build.onLoad({ filter: /\.tsx$/ }, async (args) => {
				const src = await Bun.file(args.path).text();
				const isCore = args.path.replaceAll("\\", "/").includes("/packages/core/src/");
				const transpiler = new Bun.Transpiler({
					loader: "tsx",
					tsconfig: {
						compilerOptions: {
							jsx: "react",
							jsxFactory: isCore ? "React.createElement" : "Hula.createElement",
							jsxFragmentFactory: isCore ? "React.Fragment" : "Hula.Fragment",
						},
					},
				});
				return { contents: transpiler.transformSync(src), loader: "js" };
			});
		},
	});
}
