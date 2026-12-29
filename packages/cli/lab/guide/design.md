# Design a Hula screen

Read this before the first screen. Then read `pixels` and `motion`.

## Decide before you build

1. Name the one thing the player came to do. It gets the largest text, the strongest contrast or the only filled button. Everything else is quieter.
2. Write the real content first: actual item names, prices, times and error messages. Use the longest name and the largest number you expect.
3. Pick one idea that belongs to this game, such as its material, its accent color or the shape of its panels. Use it in two or three places and leave the rest plain.
4. List the states: empty, loading, error, full, disabled, selected, long text. Export each one in `Previews`, so you can open it by name. The `css` guide shows how.

If the project has its own theme, components or screenshots, match those before anything here.

## Set a small system

Write tokens in `:root` and use only those.

- **Spacing.** Use 4, 8, 12, 16, 24, 32 and 48 px. Space inside a group is smaller than space between groups, by about half.
- **Type.** Three or four sizes and two weights are enough. Start with 32 for the title, 22 for sections, 18 for body and 16 for labels. Roblox counts the full line height as the text size, so letters look about a fifth smaller than the same number on the web. Go no lower than 14 for text people must read.
- **Color.** One background, one or two raised surfaces, a border, main text, muted text and one accent. Keep the accent for the main action and the selected state. Red, amber and green mean something, so do not decorate with them.
- **Corners.** One radius for controls and one for panels. A corner inside another needs the outer radius minus the gap between them.
- **Depth.** On dark screens, raise a surface by making it a little lighter with a 1 px border. Keep shadows for things that float, such as menus and dialogs.

## Lay it out

- Line things up on shared edges. Text in one column starts at the same x.
- Group with space first, a divider second and a card last. Cards inside cards look heavy.
- Keep reading text under 640 px wide.
- Give numbers in a column a fixed width and align them right, so they do not move as they change.
- Center an icon in its button by size: a 20 px icon in a 40 px button, never in a 39 px one.
- Fill the screen on purpose. If a panel leaves most of a desktop screen empty, center it, or show more useful content beside it.

Avoid the marks of a generated screen: a purple gradient, a badge on every card, emoji as icons, a row of identical cards for unequal content, and tiny capitals above each heading.

## Fit the device

Players arrive on phones, tablets, desktops and consoles.

- Phone targets need about 44 x 44 px. Keep 8 px between them. Pointer targets need at least 24 x 24.
- A phone shows the same facts as a desktop. If a row loses its price, its lock or its check mark, the player has to tap each one to find out.
- When content scrolls, let a cut row or a fade at the edge say so.
- Put frequent phone actions near the bottom and the sides. The top bar covers the first 36 to 58 px of the screen unless the interface stays inside the safe area, which is Roblox's default.
- Check 390 x 844, 844 x 390, 768 x 1024 and 1280 x 720. Turn rows into columns with `@media`.
- A tablet is not a wide phone. Limit rows to about 640 px, or show the list and the detail side by side, so a label and its value stay close together.
- On a phone held sideways only 390 px of height is left. Move the title or the actions to the side instead of cutting the content.
- By default a published app scales with the screen height. 1080 px tall is scale 1 and 720 px tall is 0.85, so 14 px text is drawn at 11.9 there. Open the lab with `scale` set to `auto` to see it.

## Make every control answer

Pick the one moment that matters, such as claiming, buying or winning, and give it the best motion on the screen. Show what changed where the player is looking. Keep everything around it quiet.

- Name a button after what it does, such as Cancel, not after how things are, such as Not ready.
- A button that looks ready has to respond. After a purchase or a claim, open the next step within about a second and let the celebration finish beside it.
- A purchase, claim or invite asks the server. Give it four looks: sent, taking longer, done and refused. Say it worked only when the answer is there, and say what a refusal did not cost. Make a preview for each.
- Marks that carry meaning, such as empty steps, rings and icons, need a contrast of 3:1. Text needs 4.5:1.
- A long name gets smaller, then ends in an ellipsis. It never breaks inside a word.
- Draw the frame of a selected card inside its edge, so the gap to its neighbor stays the same.

Each button, row and field needs a look for rest, hover, press, focus and disabled. Selected must differ by more than color. An empty list says what will appear there and offers the action that fills it. An error says what happened and what to do next.

## Know when it is finished

Look at the picture and answer honestly.

1. Squint. Is the most important thing still the first you see?
2. Could you remove a border, a label or a color without losing anything? Remove it.
3. Do two similar things look different, or two different things look the same?
4. Does the longest name still fit? Does the empty state look intended?
5. Would a player know which game this is from?
6. Does the main moment work with every theme, level and picture it can appear on, at every size? Art that moves can end up behind a title.
7. Would you be proud to show this screen beside a top Roblox game? If one part is weaker than the rest, rework that part before adding anything new.

Then run `lab_check` and film each interaction.
