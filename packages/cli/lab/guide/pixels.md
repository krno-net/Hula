# Get sharp pixels in Roblox

Roblox keeps fractional positions in layout, then rounds straight edges to whole pixels when it draws. Text and rotated shapes follow other rules. Most rough edges come from not knowing which rule applies.

## What the engine does

| Thing | Rule |
| --- | --- |
| Size and position in pixels | Whole numbers only. `10.6px` becomes 10. Percentages can give fractions. |
| Straight edges | Each edge is rounded on its own. A 33.3 px box can be drawn 33 or 34 px wide, depending on where it starts. |
| Rotated shapes | Not rounded. They are smoothed, so a rotated hairline looks soft. |
| Text size | Rounded to a whole pixel on screen, up to 100. It is the height of the line, not the height of the letters. |
| Border width | May be fractional, but anything under one screen pixel looks uneven. |
| Radius | Never more than half the shorter side. |
| Rounded corners | They shape the background. They do not clip children. |
| Groups that fade together | Drawn to a texture. At a fractional position, or nested, the texture blurs. |

## Rules that keep edges clean

- **Use whole numbers.** Give panels and controls sizes in whole px. Keep `%` and `fr` for the outer layout.
- **Match odd and even.** To center a child, both sizes must be even or both odd. A 16 px icon in a 36 px button leaves 10 on each side. A 15 px icon leaves 10.5, so it sits half a pixel off and one side gains a pixel.
- **Divide evenly.** Three columns with two 12 px gaps in 400 px give 125.33 each, and one is drawn wider. Use 402 for 126 each, or fix the item width.
- **Fix the first parent.** One fractional panel passes its fraction to everything inside. Correct that panel, not the twenty children the check lists.
- **Nest corners.** Inner radius = outer radius - padding. A panel with radius 16 and 8 px of padding takes children with radius 8.
- **Draw hairlines as 1 px.** Use a border or a 1 px box. Lower its contrast for a lighter line, never its width.
- **Clip with care.** `overflow: hidden` clips to the rectangle. For an image in a rounded card, put the same radius on the image.
- **Nudge by eye last.** A play triangle looks centered about 1 px to the right. Text in a button can look low, because letters sit in the upper part of the line. Zoom in, then move it one whole pixel with padding.

## Images and icons

- Built-in icons are drawn from lines. Use an even size such as 16, 20 or 24, so they center cleanly.
- Show an uploaded icon at its native size, or at an exact half or double. A 24 px picture drawn at 20 looks soft.
- Icons from one set share a stroke width. Keep them at one size across a screen.
- A triangle is a box with a hard `linear-gradient()` stop. Leave one pixel between the two stops, so the slope is smooth instead of stepped: `linear-gradient(to top right, var(--paper) calc(50% - 0.5px), transparent calc(50% + 0.5px))`. With `to top right` the edge runs from corner to corner on a box of any shape. Let neighbors overlap by a pixel, or the background shows through the seam.
- Keep textures at 1024 px or below. Larger uploads are reduced.
- Leave transparent padding between the parts of a sprite sheet, or neighbors bleed in.

## Scale changes everything

UI scale multiplies every size. At 0.85, a 1 px border is 0.85, 14 px text is 11.9 and a 40 px button is 34. That is why a screen can look perfect at 1080p and uneven at 720p. Test both. For a sharp interface at every size, mount with `scale={1}` and change the layout with `@media`. For a HUD that must keep its share of the screen, keep the automatic scale and accept the rounding. The lab reports fractions only at whole scales, where you can fix them.

Phones often have two or three screen pixels for each layout pixel, so 1 px moves there cover two or three real pixels.

## Look closely

1. `lab_look` with a `target` and `zoom` 6. Check the gap on both sides of each icon, the corner curves and the borders.
2. `lab_inspect` for exact numbers. A long decimal shows where a fraction starts.
3. `lab_check` for uneven gaps, uneven rounding and parts drawn a pixel apart.

Put `aria-hidden="true"` on art that is meant to be irregular, such as scattered leaves or paper folds. The lab then leaves it out of the spacing, pixel and motion findings.

The lab rounds edges by these rules. It draws letters with a browser. A font weight that Roblox downloads is not in the lab, so it is thickened there and looks a little smeared. Check final letter shapes in Studio.
