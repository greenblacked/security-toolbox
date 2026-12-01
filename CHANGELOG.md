# Changelog

Security Toolbox releases use Semantic Versioning. Each release uses an
annotated Git tag in the form `vX.Y.Z`. See [releasing a version](docs/ci.md#releasing-a-version).

## [Unreleased]

## [0.2.0] - 2026-12-01

### Added

- Publish hands-on security labs with a downloadable offline kit, a team guide,
  and an incident response learning path.
- Add a read-only Google Cloud IAM report with good and bad policy fixtures.

### Changed

- Refresh the homepage permission review, mobile navigation, search, and skills directory.
- Tighten GKE and Kubernetes report input validation and verify the published
  lab kit against the signed preview archive.
- Retain the hash-pinned asteval security update in policy CI.

## [0.1.2] - 2026-11-23

### Changed

- Audit Kubernetes cluster-admin bindings by subject, including system-prefixed bindings.
- Isolate test output and verify CI lint tool packages against pinned hashes.

## [0.1.1] - 2026-11-20

### Changed

- Refresh the documentation site with platform guide navigation, a copyable
  read-only Kubernetes quickstart, warm Light and Dark themes, and responsive layouts.
- Add a self-hosted Instrument Sans font and license, stronger control borders,
  and underlined links in guides.
- Promote tested changes from development through staging to production on main,
  with exact promotion and release tree verification.

## [0.1.0] - 2026-11-20

### Added

- Initial Security Toolbox release with read-only GKE and Kubernetes workload
  reports, Terraform and Kubernetes Conftest policies, and custom Checkov rules
  for Google Cloud.
- Hardening guides for Kubernetes and GKE, Google Cloud, Terraform, GitHub
  Actions, and secrets, with searchable documentation.
- A redesigned homepage with a Kubernetes quickstart, guide navigation, a
  checks and policies index, and access to the security skills catalog.
- Cloudflare staging previews and tagged production deployments with revision
  verification and rollback when a previous production version is available.

### Fixed

- Package the generated documentation with the homepage so all guide links
  resolve, including `/kubernetes/`.
- Wait for the new Worker revision to propagate before smoke-testing the
  homepage, documentation routes, search index, stylesheet, and theme script.
