# HTML element rendering

[element.tsx](../element.tsx) uses [layout](../../layout/README.md) to compute sizes and paint properties. It delegates subscriptions and native rendering to two modules.

## Where to make a change

- [hooks.ts](hooks.ts) manages behavior registrations, light dismissal, anchor tracking, exit transitions, host subscriptions and keyframe plans.
- [parts.tsx](parts.tsx) builds strokes, native controls, progress indicators, select menus and wrappers for margins and portals.

## Follow a moving element

Roblox layouts own the position of a flex or grid child. To move one with `translate`, [parts.tsx](parts.tsx) wraps it and shifts the wrapper’s padding. Margins keep their own frame, so both can apply. An exiting element stays mounted with its last layout until its transition ends. Run the [motion tests](../../../tests/roblox-emulator/motion.test.ts) after changing either rule.

## Check text fields

[parts.tsx](parts.tsx) takes font metrics from [layout](../../layout/README.md#trace-a-text-style). It keeps `input` on one line and enables native multiline editing for `textarea`. Compare a long value in `input` and `textarea` with the [text fit checklist](../../../../../docs/TYPOGRAPHY.md#check-the-result-in-studio).
