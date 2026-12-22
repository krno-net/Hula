// Report all violations in one run so a folder move can be fixed in one pass.
import { checkArchitecture, readPackages } from "./architecture.mjs";

const errors = checkArchitecture(readPackages());
if (errors.length) {
	console.error(errors.join("\n"));
	process.exitCode = 1;
} else {
	console.log("Architecture checks passed.");
}
