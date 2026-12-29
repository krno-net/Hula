# Animate a Hula interface

Motion shows where something came from, what changed or that a press worked. If it does none of these, leave it out. Anything a player does many times a minute should be instant or close to it.

## Choose the time and the curve

| What moves | Time | Curve |
| --- | --- | --- |
| Hover color | 100 to 150 ms | `ease` |
| Press | 80 to 120 ms | `ease-out` |
| Tooltip or menu opens | 120 to 180 ms | `ease-out` |
| Dialog or sheet opens | 200 to 280 ms | `cubic-bezier(0, 0, 0.2, 1)` |
| Anything closes | About two thirds of its opening time | `ease-out` |
| Something travels across the screen | 200 to 300 ms | `ease-in-out` |
| Reward or level up | Up to 500 ms, once | `cubic-bezier(0.34, 1.56, 0.64, 1)` |

- Things that enter use ease-out, so they respond at once. Ease-in feels late.
- Move a short way. 4 to 12 px with a fade reads as movement. Start a scale at 0.95 or higher, never at 0.
- Stagger a list by 30 to 50 ms and stop after about six items. Later items enter together.
- Loops need a reason, such as loading. Keep them small and slow.

Hula maps each curve to the closest Roblox easing. A `cubic-bezier` with a second or fourth value above 1 overshoots by about 10 percent.

**Impact.** A stamp, a hit or a claim lands in three beats. It arrives fast, from scale 1.15 to 1 in about 120 ms with `ease-in`. What it lands on answers with a 2 px nudge and back. Then the number or label that changed appears. Film it, and check that each beat starts where the last one ends.

## Write it

```css
.btn { transition: background-color 120ms ease, transform 100ms ease-out; }
.btn:active { transform: translateY(2px); }

.menu { opacity: 0; transform: translateY(-4px);
  transition: opacity 140ms ease-out, transform 140ms ease-out, display 140ms allow-discrete; }
.menu:popover-open { opacity: 1; transform: translateY(0); }
@starting-style { .menu:popover-open { opacity: 0; transform: translateY(-4px); } }

@keyframes rise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
.row { animation: rise 200ms ease-out both; }
.row:nth-child(2) { animation-delay: 40ms; }

@media (prefers-reduced-motion: reduce) {
  .btn, .menu { transition: none; } /* As specific as the rule it replaces, or it loses. */
  .row { animation: none; }
}
```

- **Press.** Move a button down by 1 or 2 px. A wide button that shrinks pulls its text sideways, so keep `scale(0.97)` for small square ones.
- **Entry.** `@starting-style` gives the first look of something that appears. `animation` with `both` does the same for keyframes and holds the first stop during a delay.
- **Exit.** Add `display <time> allow-discrete`, so a closing dialog, popover or `display: none` element stays until it has faded. Exits run for at most 350 ms. A component that React removes goes at once, so keep it mounted and hide it with CSS when it needs an exit.
- **Reduced motion.** This media query follows the player's Roblox setting. Keep color and opacity changes, and drop movement.

## Know what can move

| Works | Notes |
| --- | --- |
| `opacity`, colors, border color | The cheapest. On a box or button with children, `opacity` fades it as one group. A box wider or taller than 900 px fades only its own fill, so fade a flat cover instead. Declare the `opacity` transition from the start, not in the class that starts it, or the box is rebuilt as the fade begins. A group cuts off children that stick out of it, so put a badge or a floating number beside the box, not in it. |
| `color` | On the element that holds the text. A button’s color change reaches its icon and inner labels at once, without the transition. Fade those with `opacity`. |
| `transform: translate` | Works in rows, columns and absolute boxes, over any distance. Neighbors stay in place. |
| `transform: scale` | Dialogs and absolute boxes with a width and height grow from the center. Anything in a row or column, and boxes that size to their content, grow from the top left. Keep those between 0.96 and 1.04. |
| `transform: rotate` | Turns around the center. |
| `width`, `height` | Works in transitions, keyframes and `@starting-style`, but moves everything after it on every frame. Keep it for one small part, such as a bar in a box of fixed size. |
| `left`, `top` and their opposites | A change of more than 64 px jumps in an absolute box, because Hula treats it as a new place. Use `translate` for longer moves. |

These change at once: `border-radius`, `box-shadow`, `font-size`, `padding`, `gap`, gradients and `height: auto`. For a shadow that grows, fade in a second layer. Only the first animation in a list plays.

## Avoid jitter

- Roblox moves in whole pixels. 4 px over 600 ms shows as four jumps. Move further in less time, or fade.
- Do not scale text while people read it. Each size is drawn anew and the letters shift. A short scale from 0.97 on a whole panel is fine.
- Large groups that fade use texture memory. Avoid fading a full screen of content. Fade a flat cover over it.
- Two animations on one property fight, and the newer one wins.

## Test every animation

1. Film it: `lab_film` with `steps: ["click Open"]`. Film hover, press, open, close and entry on their own. Use `remount` for the entry.
2. Read the report. It gives the start, length, curve and overshoot of each part. Check that parts meant to move together start and end together, and that nothing is missing.
3. Look at the frames. The second frame should already show a visible change. No frame should show a gap, a flash or cut text.
4. Follow one part with `target`, such as `"#menu"`. It reports the element, its contents and any motion a parent hides.
5. Interrupt it: `["click Open", "wait 60", "key Escape"]`. It should turn around from where it is, without a jump.
6. Film it with `reducedMotion` on. The result should be the same with no movement.

A film lasts 600 ms and shows 8 frames unless you ask for more, up to 5000 ms and 24 frames. It shows the part that moves. `zoom: 1` without a target shows the whole screen, and `zoom` with a target enlarges it.

`lab_act` lets everything settle between steps, but a `wait` is exact. End with one to picture a state that lasts a moment: `["click Save", "wait 100"]`.

Taps in the lab take about 70 ms, as a quick finger does, so a click starts its effect about 70 ms into the film.
