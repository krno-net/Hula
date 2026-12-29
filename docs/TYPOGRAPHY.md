# Typography in Hula

Start with the text players need to read. A quest title should stand out, a description should wrap, and a narrow inventory row should still let players find the full item name.

## Choose a type scale

These are suggested styles for an app. Hula’s [default stylesheet](../packages/core/src/html/ua.ts) has its own heading and control sizes.

| Role | Size | Weight | Line height |
| --- | --- | --- | --- |
| Screen title | `1.5rem` | 600 | 1.2 |
| Section heading | `1.125rem` | 600 | 1.3 |
| Body | `1rem` | 400 | 1.5 |
| Button or menu | `0.875rem` | 600 | 1.4 |
| Caption | `0.8125rem` | 400 | 1.4 |

Keep smaller text at weight 400 or above. Use the same family across roles unless your design requires a separate face. For longer descriptions, aim for 60–75 characters per line on wide screens. Let the text wrap earlier on a phone.

## Style a quest panel

Put the rules in a stylesheet under `src/shared/styles`. Use the project’s existing font family. A unitless line height scales with the text, including when a heading wraps.

```css
.quest-title {
  font-size: 1.5rem;
  font-weight: 600;
  line-height: 1.2;
}

.quest-section {
  font-size: 1.125rem;
  font-weight: 600;
  line-height: 1.3;
}

.quest-body {
  width: 100%;
  max-width: 40rem;
  font-size: 1rem;
  font-weight: 400;
  line-height: 1.5;
}
```

Use these classes inside the app’s `App` component.

```tsx
<section>
    <h1 class="quest-title">The missing lantern</h1>
    <h2 class="quest-section">Search the harbor</h2>
    <p class="quest-body">
        Follow the lights along the pier. Ask the keeper at the last
        boathouse where the night watch left its supplies.
    </p>
</section>
```

The [cascade](../packages/core/src/css/cascade.ts) uses a 16 px base for `rem`. Viewport scaling can change the final size. Treat `40rem` as a starting width and count characters in the rendered panel. Font metrics affect where a line breaks.

## Wrap descriptions and shorten labels

Give running text a width or a resolvable `max-width`. Keep `white-space: nowrap` and `pre` off descriptions. For three or more lines, use a line height of at least 1.4 and leave room for the block to grow.

For a single-line label in a row with a known width, use the following rule. Show the complete name in a details panel when the player selects the item.

```css
.item-name {
  width: 100%;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
```

Apply the class to the label itself. When a row contains an icon and a button, give the label only the space left between them. The [renderer](../packages/core/src/html/element.tsx) also handles text next to another element. In a block with a known width, the text can wrap or truncate. In a fixed-width horizontal row, `nowrap` and `ellipsis` let the text shrink beside its siblings. A row sized to its contents has no spare width to reclaim. Give it a width first. A percentage-only `max-width` on an automatically sized label may leave that width unresolved.

For example, use the same value for the short label and an expandable description. This keeps the full name available without a hover gesture.

```tsx
function InventoryItem({ name }: { name: string }) {
    return (
        <div>
            <p class="item-name">{name}</p>
            <details>
                <summary>Show full name</summary>
                <p class="quest-body">{name}</p>
            </details>
        </div>
    );
}
```

## Know the native limits

- **Families.** Name any [font that ships with Roblox](../packages/cli/lab/guide/css.md#pick-from-these-names), such as `"Fredoka One"`. Hula takes the first one in the list that it knows, and Builder Sans otherwise.
- **Weights.** The [weight mapping](../packages/core/src/layout/layout.ts) accepts steps of 100 from 100 to 900, plus `normal` and `bold`. An unrecognized value such as `650` falls back to Regular.
- **Line height.** Use a positive number such as `1.5`. Hula clamps the native multiplier to 0.75–3. Avoid percentage line heights.
- **Fields.** Set `font-size`, `font-weight` and `line-height` directly on controls. Select menus keep each option on one line. The [text field renderer](../packages/core/src/html/elements/parts.tsx) enables wrapping for `textarea`. Check the placeholder, the focused field and a long value.
- **Counters.** Reserve space for the widest expected value. Hula’s [supported CSS](WEB_PARITY_SPEC.md#typography) does not promise tabular digits, custom letter spacing or balanced wrapping.

## Check the result in Studio

The [typography tests](../packages/core/tests/roblox-emulator/typography.test.ts) check which properties Hula sends to Roblox. The emulator estimates text dimensions. Use Studio to judge the final spacing and line breaks.

1. Open [Studio DevTools](DEVTOOLS.md#understand-the-inspector) and pin a title, a paragraph and a button in turn. Compare the native text sizes. Check the weight in the stylesheet or the `weight` field of an [Agent inspection](AGENT_UPDATE.md#review-an-edit).
2. Switch between Mobile, Tablet and Desktop. Check a long item name, a three-line description and a counter changing from 99 to 100.
3. Enlarge the UI to 200% where supported. Confirm that important text stays readable and that a truncated label still has a way to reveal its full value.
4. Use [Agent inspection](AGENT_UPDATE.md#review-an-edit) to locate text fit warnings. Confirm the result in the dock and in Play for player-dependent content.
