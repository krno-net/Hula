# CSS engine

Trace a declaration from stylesheet to computed style.

1. [parse.ts](parse.ts) reads rules and declarations.
2. [selector.ts](selector.ts) matches selectors against Hula elements.
3. [cascade.ts](cascade.ts) resolves inheritance and the winning values with [values.ts](values.ts).

For a font size issue, check the inherited size and the resolved `rem` or `em` value before tracing the [native text mapping](../layout/README.md).

Studio inspection can retain a short list of matched author rules. Gameplay leaves this off.
