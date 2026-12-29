# Write CSS that Hula understands

Hula reads real CSS and builds native Roblox objects. Unsupported CSS does nothing. The lab names it when it opens a preview or reads an edit. The [full list](https://github.com/krno-net/Hula/blob/main/docs/WEB_PARITY_SPEC.md) names every tag, property and selector.

## Start here

```tsx
import { Hula } from "@hula/core";
import { useState } from "@rbxts/react";

export function App() {
	const [count, setCount] = useState(0);
	return (
		<main class="shop">
			<h1 class="shop-title">Harbor market</h1>
			<button id="buy" class="btn" onClick={() => setCount(count + 1)}>Buy ({count})</button>
		</main>
	);
}
```

- Put styles in `src/shared/styles/*.css`. Every file there loads by itself.
- React hooks come from `@rbxts/react`, not from `@hula/core`.
- The code becomes Luau. Use `array.size()`, `string.size()`, `tostring(n)`, `math.floor` and `task.delay`. Browser globals such as `window`, `document` and `setTimeout` do not exist.
- `bun run hula add button dialog` copies ready-made styles and parts. Run `bun run hula add` for the names.
- Show each state by name with sample data, next to `App` in the same file. Open one with `preview` set to its name:

  ```tsx
  export const Previews = {
	Empty: () => <Shop items={[]} buy={() => true} />,
	Refused: () => <Shop items={SAMPLE} buy={() => { task.wait(0.4); return false; }} />,
  };
  ```

- Pass server calls in as props, as `buy` above. Then a preview can answer slowly, refuse or fail without a server. `task.wait`, `Promise` and `async` all follow the lab’s clock, but a wait in the body of a component cannot continue.
- Avoid Luau words as variable names, such as `end`, `local`, `next`, `repeat` and `game`. The build rejects them.
- Give a unique `id` to each control. The lab, Studio and labels find it that way.

## Lay out

- Use flex rows and columns with `gap`. `row-reverse` and `column-reverse` work. Use grid for columns, for example `repeat(3, 1fr)`, `repeat(8, 88px)` or `200px 1fr`.
- The first element should fill the screen with `width: 100%; height: 100%`. The interface sits over the game, so leave its background out for a HUD.
- For a layer over a card, use `position: relative` on the card and `position: absolute` with `inset` on the layer.
- For art behind the content, give the content `position: relative; z-index: 1`, or give the art `z-index: -1`. Without either, an absolute box covers its siblings.
- Buttons and fields have a font of their own, as on the web. Set `font-family: inherit` on them when the screen uses another font.
- `p`, headings and lists have margins of their own, as on the web. Set `margin: 0` and space with `gap`.
- Sizes in px are whole numbers in Roblox. A fraction from `calc()` or division is dropped, so pick values that divide evenly.
- A border is drawn inside the box, over its padding, and takes no space. Adding one never moves the content.
- Negative margins work on absolute boxes only. Use `translate` to move something in a row or column.
- `line-height` multiplies the height of the font, which is already about 1.2 times its size. `1` is normal here and `1.2` is airy.
- Scroll with `overflow-y: auto` on a box whose height is known, such as `flex: 1; min-height: 0`.
- Let text take the free space with `flex: 1; min-width: 0`. Add `overflow: hidden; white-space: nowrap; text-overflow: ellipsis` to cut it on one line.

## Replace what is missing

| Not available | Use instead |
| --- | --- |
| `filter`, `backdrop-filter`, blend modes | A semi-transparent fill |
| `radial-gradient()`, `conic-gradient()` | `linear-gradient()`, which takes several stops, or an uploaded image |
| `clip-path`, `mask-image` | A `linear-gradient()` with a hard stop for a cut corner, or an image with transparency |
| `float`, `grid-template-areas` | Flex or grid columns |
| `letter-spacing`, equal-width digits | A fixed width for numbers |
| Web images and web fonts | `rbxassetid://` images and the fonts below |
| `<canvas>`, inline SVG paths | Built-in icons with `<svg data-icon="search" />`, or images |

## Use what is built in

- **Icons.** `<svg data-icon="check" />` takes the text color and is drawn from lines, so it is sharp at any size. Without a size it is as tall as the text. The names are below.
- **Dialogs.** `<button command="show-modal" commandfor="id">` opens `<dialog id="id">`. It dims the screen, closes with Escape and frees the mouse in first person. From code, use `<dialog open={isOpen} modal>`. Without `modal` it is an ordinary box.
- **Menus.** `popover` with `popovertarget` opens beside its button and closes on an outside click.
- **States.** `:hover`, `:active`, `:focus-visible`, `:disabled`, `:checked`, `[aria-selected="true"]` and `[data-state="open"]` all work.
- **Themes.** Colors in `:root` are the light theme. Put the dark values in `.dark`. The preview uses `dark` unless you ask for another. A `.dark` value wins over a `:root` one of the same name, so change both, or give your tokens names of their own.

## Handle input

- Every element takes `onClick`, `onMouseEnter`, `onMouseLeave` and `onMouseMove`. Fields also take `onChange`, `onFocus` and `onBlur`. `<details>` and popovers take `onToggle`.
- Read `event.target.value`, `event.target.checked` or `event.target.open`. Pointer events also have `offsetX`, `offsetY`, `target.clientWidth` and `target.clientHeight`.
- There is no `onInput`, `onKeyDown`, `onClose` or `ref` on elements. For keys, connect `onInputBegan((input, typing) => ...)` from `@hula/core` in `useEffect` and return its `Disconnect`. Skip the key while `typing` is true.
- Roblox has no Tab order. A gamepad selects elements by itself and shows `:focus-visible`. Test that look with `focus #id` in the lab.

## Pick from these names

**Icons:** alert-circle, alert-triangle, arrow-down, arrow-left, arrow-right, arrow-up, arrow-up-right, backpack, bell, bookmark, calendar, check, chevron-down, chevron-left, chevron-right, chevron-up, chevrons-up-down, circle, clock, close, compass, copy, corner-down-left, crosshair, dot, edit, eye, eye-off, file, folder, gift, globe, heart, home, info, layers, layout-grid, loader, lock, map-pin, maximize-2, menu, minus, moon, more-horizontal, more-vertical, music, package, panel, pause, pencil, play, plus, refresh-cw, rotate-ccw, search, settings, shield, shopping-cart, sidebar, sliders-horizontal, spinner, square, star, sun, target, trash, trash-2, trophy, unlock, user, users, volume-2, x, zap.

**Fonts:** Accanthis ADF Std, Amatic SC, Arimo, Balthazar, Bangers, Builder Extended, Builder Mono, Builder Sans, Comic Neue Angular, Creepster, Denk One, Fondamento, Fredoka One, Grenze Gotisch, Guru, Highway Gothic, Inconsolata, Indie Flower, Josefin Sans, Jura, Kalam, Luckiest Guy, Merriweather, Michroma, Montserrat, Nunito, Oswald, Patrick Hand, Permanent Marker, Press Start 2P, Roboto, Roboto Condensed, Roboto Mono, Roman Antique, Sarpanch, Source Sans Pro, Special Elite, Titillium Web, Ubuntu, Zekton. Builder Sans is the default. Two families are enough for one screen, one with character for titles and a plain one for reading.

## Finish

Run `bun run build` after the first screen and again at the end. The lab only removes types, and the build checks them.
