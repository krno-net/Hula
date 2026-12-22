# CSS engine

[parse.ts](parse.ts) reads rules and declarations. [selector.ts](selector.ts) matches selectors against Hula elements. [cascade.ts](cascade.ts) resolves the final properties using [values.ts](values.ts). Studio inspection can retain a short list of matched author rules on the computed style. Gameplay leaves this off.
