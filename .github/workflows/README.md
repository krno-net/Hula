# Verification and release

## Check the source

[CI](ci.yml) and [Release](release.yml) run the [architecture and Studio checks](../../docs/ARCHITECTURE.md#verification) before building core and the starter.

The [Studio setup script](../../scripts/ci-studio.sh) fetches Luau 0.751 and Rojo 7.7.1 into temporary Linux runner storage. It checks both SHA-256 digests before extraction. A failed download, checksum or test stops packaging.

## Package a tag

Release checks out the selected tag. It stamps the CLI and core manifests with the tag version and packs the initializer from the same CLI.

The three tarballs and the checked Studio plugin are covered by `SHA256SUMS.txt`. A release is created only after verification succeeds.
