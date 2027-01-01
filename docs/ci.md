# CI and deploy

> This document is not published on the site. It is the internal runbook for
> building, previewing and releasing it, and it names the credentials and
> environment settings behind those paths, so it stays in the repository.

The website uses a hand-written homepage, shared styles and a small first-party Markdown renderer. Guide source stays in `docs/`, checks and policies stay beside their code, and skill procedures are published straight from `plugins/security/skills/<name>/SKILL.md` with each `references/*.md` as a sub-page. `node scripts/build_site.cjs` renders all of it into `site/`; the generated routes are gitignored, so a local build leaves a clean tree. The renderer disables raw HTML and fails on an unresolved Markdown link, relative or absolute. A local search index supports a keyboard-accessible search dialog on the homepage and guides, and the build also writes `sitemap.xml`. Install the pinned parser with `npm ci --ignore-scripts`. The pull request dry-run builds the site and checks the Wrangler config without Cloudflare credentials.

`python scripts/check_site.py site` verifies the rendered tree: every local file and anchor resolves, and every page has one `<h1>`, a `<main>` landmark, a title, a description, a canonical link and no duplicate ids. The `site check` CI job builds and runs it, so a renamed route or a heading that a table of contents links to cannot ship.

## Deployment paths

| Branch | Worker | Address | Trigger |
| --- | --- | --- | --- |
| `dev` | `security` preview `dev` | https://dev.security.szolotov.com | Push to `dev` |
| `stage` | `security` preview `stage` | https://stage.security.szolotov.com | Push to `stage` |
| `main` | `security` | https://security.szolotov.com | Verified release tag after a same-repository `stage` to `main` promotion |

Development and staging upload named previews of `security`, write a commit SHA to `version.txt`, and set `X-Robots-Tag: noindex` through the static asset `_headers` file. Smoke checks verify the expected revision, guide content and noindex header on the reported named `workers.dev` preview URL. The job requires Wrangler to report the expected custom preview hostname and publishes it as the environment URL. The custom hostname's version marker must return HTTP 200 directly, without redirects, and match the expected revision exactly; the job retries the check a bounded number of times. A stale response, network error, or access challenge fails the check; the hostname remains unverified until runner access and routing work. Custom hostnames require previews enabled on the production custom domain and DNS readiness; existing direct records can shadow the preview route. Verify the cutover independently before relying on these hostnames. Noindex is not access control: use Cloudflare Access if content must be private.

A push to `main` runs Cut release. It requires the pushed SHA to be current `main` HEAD and the exact merge commit of a merged same-repository promotion PR. The PR source must be `stage` or `promotion/stage-to-main-<full-stage-sha>`. The recorded stage commit must remain reachable from `stage`, and the source and merged trees must equal that commit's tree. It derives the newest version and notes from `CHANGELOG.md`, creates an annotated `vX.Y.Z` tag, and explicitly dispatches Release on that tag because tags created with `GITHUB_TOKEN` do not trigger tag-push workflows. A manual Cut release dispatch on `main` follows the same checks; an optional version must match the newest changelog entry. A retry accepts an existing annotated tag only at the same SHA and never moves it. A newer version tag blocks an older release.

Release also accepts a manually pushed tag or manual dispatch on a tag, validates the same exact promotion and current `main` HEAD, publishes a GitHub Release with changelog notes, then enters the protected `production` environment for deployment. The Worker job repeats provenance verification and checks that `main` has not moved immediately before deployment. Serialize promotions: a newer push can race the final check. The job builds the site and guides, records the active Worker version, deploys, verifies the commit and contents on `workers.dev`, confirms the custom domain and checks the new version serves 100% of traffic. If a later step fails after deployment begins, it attempts rollback to the recorded version. Custom-domain requests from GitHub runners may be blocked by Bot Fight Mode, so they are informational. Cut and release publication do not use Cloudflare credentials.

`Production drift` runs daily on the default branch and compares `/version.txt` against the newest release tag, so a release that never ran cannot leave production silently stale. A 403 from the zone is reported as a notice rather than a failure, for the same Bot Fight Mode reason.

## Quick start and release binaries

CI runs the README offline quick start on Ubuntu and macOS, and builds the `stb` archives through `stb binaries`. Release calls the same workflow, then attaches the archives and `SHA256SUMS` to the release with build attestations. The release is visible before the archives arrive. If a build fails, rerun the failed jobs within seven days, while the build artifacts exist.

## Pull request descriptions

The `PR footer` workflow removes a trailing tool-attribution footer from a same-repository pull request description when it is opened or changed. A push to `dev`, `stage` or `main` sweeps the 30 most recently updated pull requests in any state.

## Verified preview artifacts

The preview build job signs the final site archive after writing the revision
marker and adding noindex. The deploy job downloads that run's artifact by ID
and verifies its digest, repository, signer workflow, expected branch and commit
before extraction. The named preview must serve the exact CSS and theme script
bytes from the verified archive and include `X-Content-Type-Options: nosniff` on
both responses. The custom domain must serve the expected revision.

For rollback after two successful signed deployments, pick the known-good run
for the same branch and re-run its deploy job only. The original signed archive
must still be available within its seven-day retention window. Verify the
reported archive digest, the named preview assets and the custom domain
revision after the replay. During initial rollout or after artifact expiration,
recover through a reviewed source revert and a new signed build.

## Static headers and caching

`site/_headers` is committed and applies to production. It sets `Content-Security-Policy`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` and `Cross-Origin-Opener-Policy`, plus long-lived caching for the self-hosted font. The policy allows only same-origin scripts and styles, so inline `<script>` and `style=` attributes are not available: put behaviour in a file under `site/` instead. `scripts/prepare_stage_site.py` merges `X-Robots-Tag: noindex` into the existing `/*` block for previews; it does not run for production.

## Credentials and GitHub environments

Create `development` and `staging` GitHub environments restricted to `dev` and `stage`, respectively. The existing repository secret `CLOUDFLARE_API_TOKEN` is used for deployments unless an optional environment-specific secret is set: `CLOUDFLARE_DEV_API_TOKEN`, `CLOUDFLARE_STAGE_API_TOKEN`, or `CLOUDFLARE_PROD_API_TOKEN`. Set `CLOUDFLARE_ACCOUNT_ID` as a repository or environment variable or secret. The `production` environment has no required reviewer, so a release deploys without a manual approval. Treat merging a release into `main` as the production approval. The shared token must have the permissions needed for each deployment. Scope and rotate tokens as narrowly as Cloudflare supports. Tokens in the same account may still have broad Worker script authority; strict provider isolation requires separate accounts or a broker that enforces per-Worker access. Deploying custom domains requires appropriate Workers and zone permissions. Never use the global API key.

Configure the `production` environment deployment branch policy to allow only release tags matching `v*`. An administrator must make this setting; this workflow does not change it. Configure `development` and `staging` for their intended branches. For release tags, configure a GitHub ruleset matching `v*` to prevent tag updates and deletion while allowing the release-cutting actor to create tags. This is a recommended administrative safeguard; the workflows do not configure or verify that ruleset. Protect `stage` and `main` with PR review, required `ci` and `security` checks, and restrictions on direct pushes, deletion and force pushes. Restrict workflow and environment administrators appropriately: a user who can change workflows, branches or environment protection can affect deployments.

## Releasing a version

Prepare a non-empty newest `## [X.Y.Z] - YYYY-MM-DD` section in `CHANGELOG.md` on `stage`, with a version greater than prior tags. Promote tested `stage` through a same-repository PR to `main`. Prefer a temporary branch named `promotion/stage-to-main-<full-stage-sha>` to avoid automatic deletion of `stage`. If history diverges, create a merge commit on that branch with both `main` and the recorded `stage` as parents and exactly the recorded stage tree. Merge only when the resulting main tree equals the recorded stage tree. The resulting push cuts the tag and dispatches the release. The production deploy then starts by itself. If dispatch fails, rerun Cut release on `main` or dispatch Release on the existing tag. If `main` has moved, the older release is refused; prepare and promote the appropriate new version. Never move a release tag. A direct push, a fork PR, a non-promotion merge, or a stale tag is rejected. A tag-triggered deployment requires the workflow to exist on the tagged commit and the default branch for manual dispatch.

## Migration and rollback

Keep `main` as the default branch. Promote reviewed changes through `dev`, `stage`, and `main`. A push to `stage` before production is configured may fail its preview checks; do not rely on that preview during bootstrap. A `main` push runs Cut release from the pushed commit, so the first same-repository `stage` to `main` promotion must include these workflows. Verify their contents, the production tag environment policy and token permissions before merging. Verify the first production deployment before relying on stage or dev previews.

The first release cannot roll back if `security` has no previous production deployment. If the first deployment fails, inspect the live Worker and fix forward. For later releases, the job records the version serving 100% before deployment and attempts to restore that exact version if deployment checks fail. Do not deploy while traffic is split.

Enable preview traffic on the production custom domain and verify DNS and certificate readiness. Then promote reviewed revisions through `dev` and `stage` to upload their named previews. Existing direct domain routes can shadow preview routing; assess and perform any DNS or route cutover separately. Removing obsolete Wrangler config files does not remove Workers, routes, or DNS records. Check the reported named workers.dev URL and each custom hostname directly: `curl -fsS https://stage.security.szolotov.com/version.txt` and `curl -fsS https://dev.security.szolotov.com/version.txt` must each equal the full SHA of the corresponding branch deployment, with no redirects. The workflow also checks HTTP 200 and exact bytes. A blocked or stale hostname is not verified.

After deployment, verify the Worker revision and status in Cloudflare, and check each domain from a client not blocked by Bot Fight Mode. If a production release fails, inspect the workflow rollback result and active version. If automatic rollback fails, use the Cloudflare dashboard or `wrangler rollback VERSION_ID --config deploy/wrangler.json --yes` with an authorised token, then verify the active version and site. Development and staging recovery follows the verified preview artifact procedure above. Do not enable a separate branch-triggered production deployment path.

## Accepted dependency risks

One advisory against `.github/requirements/checkov.txt` is accepted rather
than fixed. It is recorded here because a dismissed alert with no reasoning
is indistinguishable from one nobody read.

**`ecdsa==0.19.2`** — a timing side channel on P-256 (Minerva). There is no
patched release, and the project considers side channels out of scope.

- It is reachable only through checkov's own dependency tree, in the
  policy-tests job, which runs against first-party code and pinned fixtures
  rather than untrusted input.
- The attack needs many timing measurements of ECDSA signing operations. Nothing
  in that job exposes the measurement.

The alert is dismissed in Dependabot as `tolerable_risk`. Revisit when
checkov lifts the pin, or when `ecdsa` ships a constant-time implementation —
its own maintainers recommend the `cryptography` package for exactly that reason.

## Local checks

```bash
npm ci --ignore-scripts
node scripts/build_site.cjs "$(mktemp -d)"
python scripts/test_wrangler_helpers.py
python scripts/test_release_notes.py
export WRANGLER_VERSION=4.177.0
python scripts/check_wrangler_pin.py
node scripts/build_site.cjs
python scripts/check_site.py site
(cd deploy && npm ci --ignore-scripts && ./node_modules/.bin/wrangler deploy --dry-run --config wrangler.json --no-autoconfig --no-install-skills)
```

`WRANGLER_VERSION` must match `deploy/package.json`; the workflow pins the same value and `check_wrangler_pin.py` fails when they drift. Do not run a live Wrangler deploy from a workstation unless that upload is intended.
