# Editable TSX controls

Each TSX file belongs to one [registry](../README.md) item. Import Hula through `@hula/core` and keep input subscriptions local to the mounted component. A component should work without copying other TSX files.

For example, [sidebar.tsx](sidebar.tsx) owns open state and keyboard handling. Its [stylesheet](../components/sidebar.css) controls layout and tokens. Keep the starter copy identical.
