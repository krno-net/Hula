# Verification and release

[CI](ci.yml) and [Release](release.yml) run the [architecture and Studio checks](../../docs/ARCHITECTURE.md#verification) before building core and the starter. The runner needs `luau-compile`, `luau` and `rojo` on PATH. If a tool is missing, validation stops before packaging.

Release checks out the selected tag. It stamps the CLI and core manifests with the tag version and packs the initializer from the same CLI. The three tarballs and the checked Studio plugin are covered by `SHA256SUMS.txt`. A release is created only after verification succeeds.
