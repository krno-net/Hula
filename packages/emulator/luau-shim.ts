// The standalone benchmark and simulation each run in a dedicated process.
import { installBindings } from "./src/bindings";
export { Color3, Vector2, UDim, UDim2 } from "./src/datatypes";

installBindings();
