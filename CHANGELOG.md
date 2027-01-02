# Changelog

Security Toolbox releases use Semantic Versioning. Each release uses an
annotated Git tag in the form `vX.Y.Z`. See [releasing a version](docs/ci.md#releasing-a-version).

## [Unreleased]

### Added

- Add a learning path by starting level, weekly goals, matching lab links, a
  security courses section and a general security certifications table to the
  security engineering practice guide.

## [0.5.0] - 2027-01-01

### Added

- Attach `stb` archives for Linux and macOS (x86_64 and arm64), with
  `SHA256SUMS` and build attestations, to each new release.
- Add GitHub Actions and GitLab CI examples that run the GKE report as a gate.
- Run the README offline quick start on Linux and macOS in CI.
- Add issue and pull request templates and a root contributing guide.

### Changed

- Update Wrangler to 4.177.0, `markdown-it` to 15.2.2, `actions/setup-node` to
  7.2.0, `github/codeql-action` to 4.39.7 and the test-only `jsonschema` crate to
  0.67.0.
- On small screens the navigation opens from a menu icon as a panel over the
  page. Cards answer a tap, and home page sections ease in while scrolling in
  browsers that support it. Reduced motion turns the movement off.
- Guide pages on small screens show the floating back to top button too.
- The home page groups the guides under subheadings with a "Start here" link,
  and the introduction says what the site offers.
- Serif headings use a self-hosted Instrument Serif font, so they look the same
  on every platform.
- On small screens the back to top button shows only while scrolling up or when
  focused, and the theme switch in the menu is a plain row.

### Fixed

- The Kubernetes workload report no longer pads its finding count on macOS.

## [0.4.0] - 2026-12-31

### Added

- Add an AI assistants and agents guide: ten vendor-neutral design rules for
  assistants with tools, a harmless test for each, a marker test for prompt
  injection and a stop list for a suspected compromise.
- Add a worked security examples guide: ten common mistakes in application code
  and operations, each with corrected code, a check, its limits and a source.

### Security

- Force the `ws` package that Miniflare loads in the deploy tooling to 8.23.4,
  which fixes five denial of service advisories. The pinned Wrangler still asks
  for an older `ws`.

## [0.3.1] - 2026-12-31

### Added

- `Production drift`, a daily job that compares the production `version.txt`
  against the newest release tag.
- `PR footer`, a workflow that removes a trailing tool-attribution footer from
  pull request descriptions.

### Changed

- Replace the placeholder "site HTML is valid enough" CI job and the separate
  docs job with one job that builds the site and checks it.

### Fixed

- Release builds fetch full history, so production pages show their last updated
  date.
- The `intrusion-timeline` Google Cloud persistence query now matches method
  names in any case and includes `storage.setIamPermissions`, so IAM changes on
  Compute Engine resources and Cloud Storage buckets are no longer missed.
- Preview deployment checks of the lab archive, `home.css` and `theme.js` retry
  a few times, so a briefly stale response after an upload no longer fails the
  run. A mismatch that persists still fails.

## [0.3.0] - 2026-12-28

### Added

- Add security engineering guides for pipeline security, release trust, runtime
  controls and remediation, with a practical study plan and certification paths.
- Add offline labs for credential exposure, Kubernetes credential rotation and
  AI tool authorization to the downloadable lab kit.
- Add the `intrusion-timeline` skill with queries and investigation leads for
  Google Cloud, GKE, CloudTrail and GitHub audit logs.
- Publish the full `iac-review`, `image-hardening` and `secret-rotation`
  procedures with their reference files.

### Changed

- Redesign guide navigation for desktop and mobile, with consistent keyboard
  focus and current page indicators in both themes.
- Link search results directly to review steps and prioritise complete workflow
  phrases.

### Security

- Replace the yanked `serde` release and vulnerable `serde_json` release in the
  Rust checks workspace, and update `anyhow` and `clap`.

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
