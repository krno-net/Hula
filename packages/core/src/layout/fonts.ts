// The font families that ship with Roblox, by the names CSS uses.

/** Name to family file. A name matches with or without its spaces, in any case. */
export const ROBLOX_FONTS: Record<string, string> = {
	"Accanthis ADF Std": "AccanthisADFStd",
	"Amatic SC": "AmaticSC",
	Arimo: "Arimo",
	Balthazar: "Balthazar",
	Bangers: "Bangers",
	"Builder Extended": "BuilderExtended",
	"Builder Mono": "BuilderMono",
	"Builder Sans": "BuilderSans",
	"Comic Neue Angular": "ComicNeueAngular",
	Creepster: "Creepster",
	"Denk One": "DenkOne",
	Fondamento: "Fondamento",
	"Fredoka One": "FredokaOne",
	"Grenze Gotisch": "GrenzeGotisch",
	Guru: "Guru",
	"Highway Gothic": "HighwayGothic",
	Inconsolata: "Inconsolata",
	"Indie Flower": "IndieFlower",
	"Josefin Sans": "JosefinSans",
	Jura: "Jura",
	Kalam: "Kalam",
	"Luckiest Guy": "LuckiestGuy",
	Merriweather: "Merriweather",
	Michroma: "Michroma",
	Montserrat: "Montserrat",
	Nunito: "Nunito",
	Oswald: "Oswald",
	"Patrick Hand": "PatrickHand",
	"Permanent Marker": "PermanentMarker",
	"Press Start 2P": "PressStart2P",
	Roboto: "Roboto",
	"Roboto Condensed": "RobotoCondensed",
	"Roboto Mono": "RobotoMono",
	"Roman Antique": "RomanAntique",
	Sarpanch: "Sarpanch",
	"Source Sans Pro": "SourceSansPro",
	"Special Elite": "SpecialElite",
	"Titillium Web": "TitilliumWeb",
	Ubuntu: "Ubuntu",
	Zekton: "Zekton",
};

export const FONT_NAMES: readonly string[] = (() => {
	const names: string[] = [];
	for (const [name] of pairs(ROBLOX_FONTS)) names.push(name as string);
	names.sort();
	return names;
})();

const plain = (name: string) => name.lower().gsub("[%s\"'_-]", "")[0];

const files = new Map<string, string>();
for (const [name, file] of pairs(ROBLOX_FONTS)) files.set(plain(name as string), `rbxasset://fonts/families/${file}.json`);

// Common web names, matched by a part of the family. "mono" follows the provider's own font.
const FALLBACKS: Array<[string, string]> = [
	["jetbrains", "rbxasset://fonts/families/RobotoMono.json"],
	["fira", "rbxasset://fonts/families/RobotoMono.json"],
	["mono", "mono"],
	["inter", "rbxassetid://12187365364"],
	["gotham", "rbxasset://fonts/families/GothamSSm.json"],
	["builder", "rbxasset://fonts/families/BuilderSans.json"],
];

// Names for the interface font. Reaching one ends the list, as on the web, so a later "Roboto" is not taken.
const DEFAULTS = new Set(["uisansserif", "systemui", "applesystem", "blinkmacsystemfont", "sansserif"]);

const resolved = new Map<string, string | false>();

/** The first family in a CSS list that Roblox has: its path, "mono", or undefined for the default font. */
export function fontFamily(value: string): string | undefined {
	const known = resolved.get(value);
	if (known !== undefined) return known === false ? undefined : known;
	let found: string | undefined;
	for (const part of value.split(",")) {
		const name = plain(part);
		if (DEFAULTS.has(name)) break;
		found = files.get(name);
		for (const [needle, target] of FALLBACKS) if (found === undefined && name.find(needle, 1, true)[0] !== undefined) found = target;
		if (found !== undefined) break;
	}
	resolved.set(value, found ?? false);
	return found;
}
