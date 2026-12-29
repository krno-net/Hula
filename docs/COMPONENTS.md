# Composable UI components

These examples use the Hula CLI and core from this checkout. The registry copies TSX and CSS into your app. You can edit both. The controls use Roblox React and native GUI objects, so you can use them without browser packages.

## Add components

From a generated app with the matching CLI and core, run only the lines you need.

```sh
bun run add theme button
bun run add sidebar resizable command context-menu
bun run add code-block chart carousel
bun run add attachment bubble marker questionnaire
```

By default, the TSX goes to `src/client/ui` and the styles go to `src/shared/styles/components`. Set `ui` and `styles` in `hula.json` to change the destinations. Existing files are skipped. Compare local edits before using `--overwrite` on a specific item. Keep the paired TSX and CSS together.

Update the CLI and core together. Sidebar, Attachment, Marker and Bubble use `Hula.renderSlot` from the matching core. Older releases lack that helper.

`SidebarMenuButton`, `AttachmentTrigger`, `Marker` and `BubbleContent` accept a `render` prop. Pass a Hula element such as `render={<button onClick={onReply} />}` or a function that forwards the supplied props. The application handles navigation for links.

## Try the gallery

Open the [starter](../examples/starter/README.md) and choose **Components**. To inspect one control in Edit mode, merge this setting into the starter’s `hula.json` and follow [Studio setup](STUDIO_PREVIEW.md). Keep any other preview options you already use.

```json
{
  "studioPreview": { "entry": "Library" }
}
```

The first view is **Sidebar**. Use **Next preview** to cycle through the other examples. [Library.tsx](../examples/starter/src/client/Library.tsx) contains the sample data, imports and handlers for all eleven controls.

## Sidebar

Keep the trigger outside the collapsible panel so you can reopen it. Give the provider a height or put it in a parent with a definite height.

```tsx
import { useState } from "@rbxts/react";
import { Hula } from "@hula/core";
import {
  Sidebar, SidebarContent, SidebarHeader, SidebarInset, SidebarMenu,
  SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarTrigger,
} from "./ui/sidebar";

export function App() {
  const [page, setPage] = useState("Journal");
  return (
    <SidebarProvider>
      <Sidebar collapsible="icon">
        <SidebarHeader><span>Expedition</span></SidebarHeader>
        <SidebarContent>
          <SidebarMenu>
            {["Journal", "Party"].map((name, i) => (
              <SidebarMenuItem key={name}>
                <SidebarMenuButton
                  icon={<svg data-icon={i === 0 ? "edit" : "user"} />}
                  aria-label={name}
                  isActive={page === name}
                  onClick={() => setPage(name)}
                >
                  {name}
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarContent>
      </Sidebar>
      <SidebarInset>
        <SidebarTrigger>Menu</SidebarTrigger>
        <h2>{page}</h2>
      </SidebarInset>
    </SidebarProvider>
  );
}
```

- `defaultOpen` sets the initial desktop state. For controlled navigation, pass `open` and `onOpenChange` together. Read the state or call `toggleSidebar()` with `useSidebar()` inside the provider.
- `collapsible` accepts `offcanvas`, `icon` and `none`. Set `side="right"` for the opposite edge or use `dir="rtl"` to default to the right. The `floating` and `inset` variants change the surface.
- The provider measures its own width. Below `breakpoint` (768 logical pixels by default), a collapsible panel uses a separate modal drawer. Selecting a menu button with an action closes the drawer.
- Ctrl+B or Command+B toggles the menu when the host delivers the shortcut. Disable it with `shortcut={false}` on secondary providers. `SidebarRail` is another toggle.
- Place the header and footer outside `SidebarContent` so only the menu scrolls. Group related rows with `SidebarGroup`. Put a badge, secondary action or submenu beside its menu button. Use `--sidebar-width`, `--sidebar-width-collapsed` and `--sidebar-width-mobile` to adjust widths.

## Panels and navigation

**Resizable.** Place `ResizablePanel` and `ResizableHandle` directly inside `ResizablePanelGroup`. Use `orientation="vertical"` for stacked panels. Numeric and percentage sizes both represent percentages. `onLayoutChange` receives the updated list after a resize.

```tsx
<ResizablePanelGroup orientation="horizontal">
  <ResizablePanel defaultSize="40%" minSize="25%">Map</ResizablePanel>
  <ResizableHandle withHandle />
  <ResizablePanel minSize="25%">Journal</ResizablePanel>
</ResizablePanelGroup>
```

Drag the divider with a mouse or touch. With the handle selected, use the axis arrows for five percentage points or Home and End for the limits.

**Command.** Compose `CommandInput` and `CommandList` inside `Command`. Put `CommandEmpty`, `CommandGroup`, `CommandSeparator` and `CommandItem` in the list. An item can have a `value`, `disabled`, `onSelect` and `CommandShortcut`. Search matches labels, values, headings and shortcuts. The focused menu supports arrow keys, Enter and Ctrl shortcuts. The existing `CommandDialog` still accepts `id` and `items`.

**Carousel.** Put `CarouselItem` children inside a direct `CarouselContent`, then add `CarouselPrevious` and `CarouselNext` as siblings. One slide is visible at a time. Set `opts={{ loop: true }}` for cycling or `orientation="vertical"` for stacked motion. Use `index` with `onIndexChange` for controlled selection or `setApi` for imperative navigation. The original `slides` array also works.

## Code and data

**Code Block.** Pass a string to `CodeBlockContent` for plain output. Add `lineNumbers`, `startLine`, `wrap` or a numeric `maxHeight`. For a diff, use `CodeBlockLine` with `added`, `removed` or `highlighted`. Put a title and actions in `CodeBlockHeader` and any additional controls in `CodeBlockFooter`.

```tsx
<CodeBlock size="sm">
  <CodeBlockContent lineNumbers startLine={7}>
    <CodeBlockLine variant="removed">local speed = 16</CodeBlockLine>
    <CodeBlockLine variant="added">local speed = 20</CodeBlockLine>
  </CodeBlockContent>
</CodeBlock>
```

`useHighlightedCode(source, "luau")` colors leading Luau keywords and comment lines. Other languages outside Lua and Luau render as plain lines. `CodeBlockCopyButton` passes the original `value` to your `onCopy` handler. Without a handler it stays disabled.

**Chart.** Import all parts from `./ui/chart`. Put series labels and colors in `ChartContainer`’s `config`. Use `BarChart data={rows}` with one `Bar dataKey` per series. Add `CartesianGrid`, `XAxis`, `ChartTooltip` and `ChartLegend` as direct children. Select or hover over a group to inspect values. The chart handles positive and negative values, reads up to 48 rows and five distinct series and treats missing or non-finite values as zero. Empty data shows **No data**.

## Conversations and files

**Bubble.** Group messages with `BubbleGroup`. Set `align="end"` on outgoing bubbles. Choose `default`, `secondary`, `muted`, `tinted`, `outline`, `ghost` or `destructive`. Use `BubbleContent onClick` for a button and `BubbleReactions` for separate actions. Include the reason for errors in the message.

**Attachment.** Combine `AttachmentMedia`, `AttachmentContent`, `AttachmentTitle` and `AttachmentDescription`. The full-card `AttachmentTrigger` and individual `AttachmentAction` buttons run separate callbacks. Name each action. Use `orientation="vertical"` for image cards, `size="sm"` or `"xs"` for compact rows and `AttachmentGroup` for horizontal scrolling. The host supplies `idle`, `uploading`, `processing`, `error` or `done` and handles file transfers.

**Marker.** Use `MarkerIcon` and `MarkerContent` for a status, `variant="border"` for a row or `variant="separator"` for a labeled divider. Pass `onClick` to make it a button. Use visible text to explain what changed.

## Context menu

A `ContextMenuTrigger` responds to right-click and button activation. Inside `ContextMenuContent`, give each `ContextMenuItem` an `onSelect` callback. Use `ContextMenuCheckboxItem` with `checked` and `onCheckedChange` for toggles. Use `ContextMenuRadioGroup` with `value` and `onValueChange` for exclusive choices. A `ContextMenuSub` can contain its own trigger and content. Shortcut labels are hints.

## Questionnaire

Give each `QuestionnaireItem` a unique `name`. The `items` list defines order, and each item can be `required`, `multiple` or `disabled`. Use `QuestionnaireChoices` to combine fixed choices and a labeled `QuestionnaireInput`. Keep `QuestionnaireProgress` and `QuestionnaireActions` outside the individual items.

Use **Previous** to revisit an answer and **Skip** to explicitly leave an optional question blank. On the final step, use **Submit**. `onSubmit` receives an object keyed by question name. Single answers are strings, multiple answers are arrays and skipped answers are omitted. The app owns saving, sending and cancellation. Use `item` and `onItemChange` for controlled navigation. Restore answers with `defaultChecked` on choices and `defaultValue` on inputs. Use `defaultItem` to resume a particular step.

## Platform limits

These controls implement a Roblox subset of the examples. Hula uses native activation, focus and text input. Web packages, DOM form submission, browser accessibility APIs and third-party carousel plugins do not run here. Test your actual key bindings, selection order, touch targets and long translations in Studio. See the [supported CSS and markup](WEB_PARITY_SPEC.md).
