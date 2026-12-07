# Supply Chain: SBOM, Scanning, VEX, Signing, Admission

The machinery behind steps 5 through 7 of `SKILL.md`. Read when wiring the pipeline rather than when writing the Dockerfile.

## Contents

- [SBOM generation](#sbom-generation)
- [Scanners and the flags that matter](#scanners-and-the-flags-that-matter)
- [The gate policy, in CI](#the-gate-policy-in-ci)
- [Exceptions with an expiry](#exceptions-with-an-expiry)
- [VEX: asserting non-exploitability](#vex-asserting-non-exploitability)
- [Continuous re-scanning](#continuous-re-scanning)
- [Signing and attestation](#signing-and-attestation)
- [Verification, with a pinned identity](#verification-with-a-pinned-identity)
- [Admission control](#admission-control)
- [SLSA levels, honestly](#slsa-levels-honestly)
- [What to record for an audit](#what-to-record-for-an-audit)

## SBOM generation

Two paths, and you generally want both.

**In-band, from buildx.** `--sbom=true` attaches an SPDX attestation to the image index at push time, so the SBOM travels with the artifact and cannot be separated from it:

```bash
docker buildx build --sbom=true --provenance=mode=max -t IMAGE --push .
docker buildx imagetools inspect IMAGE --format '{{ json .SBOM }}'
docker buildx imagetools inspect IMAGE --format '{{ json .Provenance }}'
```

**Out-of-band, from syft**, which gives you formats the buildx SBOM generator does not and a file you can archive:

```bash
syft IMAGE -o cyclonedx-json=sbom.cdx.json -o syft-json=sbom.syft.json
```

- **CycloneDX** is what you attest and what downstream consumers, VEX tooling, and most compliance workflows expect.
- **syft-json** is the rescanning format: it preserves syft's full package metadata, so `grype sbom:./sbom.syft.json` months later gives the same results as scanning the image, without pulling anything. Keep it as a build artifact with the same retention as the image.

Buildx's SBOM covers the final image's filesystem, so build-time-only dependencies are absent by design. If an auditor wants them too, either run syft against the named build stage (`docker buildx build --target build --load`, then scan) or opt intermediate stages in with BuildKit's `BUILDKIT_SBOM_SCAN_STAGE` / `BUILDKIT_SBOM_SCAN_CONTEXT` build args — confirm the exact behaviour against your BuildKit version before relying on it.

## Scanners and the flags that matter

```bash
# Grype, against the stored SBOM.
grype sbom:./sbom.syft.json --fail-on high --only-fixed --output sarif --file grype.sarif

# Trivy, against the image: vulnerabilities and misconfigurations, gated by severity.
trivy image \
  --severity HIGH,CRITICAL \
  --ignore-unfixed \
  --scanners vuln,misconfig \
  --image-config-scanners misconfig \
  --exit-code 1 \
  --format sarif --output trivy.sarif \
  IMAGE

# Trivy, secrets: a separate scan with no --severity, so every detected secret blocks.
# --scanners secret covers filesystem layers; --image-config-scanners secret covers ENV,
# labels and history (disabled by default — --scanners secret does not enable it).
trivy image --scanners secret --image-config-scanners secret --exit-code 1 IMAGE
```

- `--only-fixed` (grype) and `--ignore-unfixed` (trivy) restrict the result to vulnerabilities someone can actually act on. Use them **in the gate command**, and run a second, un-gated scan that reports everything so the unfixable set stays visible. A blanket `--ignore-unfixed` as the only scan is how an unfixable critical goes unnoticed for a year.
- `--scanners secret` is not optional, and it needs its own scan. `--severity` filters secret findings as well as vulnerabilities, and Trivy's built-in rules rate many credentials MEDIUM or LOW, so a `--severity HIGH,CRITICAL` gate lets those through. Run the secret scan with no `--severity` (the default includes every level). Add `--image-config-scanners secret` on the same command: Trivy scans image configuration (ENV, labels, history) for secrets only when that flag is set, and it is disabled by default. A leaked credential in a layer or in `ENV` is a different class of problem from a CVE and needs a block plus a rotation, not a ticket.
- `--scanners misconfig` checks IaC files embedded in the image (Kubernetes manifests, Terraform, Dockerfiles shipped in a layer). Image-configuration defects in the image itself (root user, missing `USER`, `ADD` from a URL in the build history) are checked only with `--image-config-scanners misconfig`, which is disabled by default; an image with no embedded IaC files gets no misconfiguration result at all without it. Put both flags on the gate commands.
- SARIF output uploads to GitHub code scanning via `github/codeql-action/upload-sarif`, which puts findings on the PR diff rather than in a job log nobody opens.
- Trivy and grype disagree regularly, because their vulnerability database merges and their package-to-CPE matching differ. Running both and taking the union is defensible; running both and gating on the intersection is not.

## The gate policy, in CI

Two gates, deliberately at different strictness.

```yaml
# .github/workflows/pr.yml — fast, blocks only on fixable CRITICAL and any secret
- name: Lint Dockerfile
  run: hadolint --failure-threshold warning Dockerfile

- name: Scan (PR gate)
  run: |
    trivy image --severity CRITICAL --ignore-unfixed --exit-code 1 \
      --scanners vuln,misconfig --image-config-scanners misconfig \
      --ignorefile .trivyignore.yaml \
      --vex ./app.openvex.json "$IMAGE"
    # every secret blocks, whatever its severity: no --severity on this scan.
    # --image-config-scanners secret covers ENV, labels and history; --scanners secret covers layers.
    trivy image --scanners secret --image-config-scanners secret --exit-code 1 \
      --ignorefile .trivyignore.yaml "$IMAGE"

- name: Report everything without blocking
  run: |
    # no --severity and no --ignore-unfixed: this scan must show what the gate leaves out,
    # including unfixed CRITICAL findings, so they are tracked rather than hidden.
    trivy image --exit-code 0 \
      --format sarif --output trivy.sarif "$IMAGE"
- uses: github/codeql-action/upload-sarif@v3
  with: { sarif_file: trivy.sarif }
```

```yaml
# .github/workflows/release.yml — fixable HIGH+CRITICAL, any secret, signature
- name: Scan (release gate)
  run: |
    trivy image --severity HIGH,CRITICAL --ignore-unfixed --exit-code 1 \
      --scanners vuln,misconfig --image-config-scanners misconfig \
      --ignorefile .trivyignore.yaml \
      --vex ./app.openvex.json "$IMAGE@$DIGEST"
    # every secret blocks, whatever its severity: no --severity on this scan.
    # --image-config-scanners secret covers ENV, labels and history; --scanners secret covers layers.
    trivy image --scanners secret --image-config-scanners secret --exit-code 1 \
      --ignorefile .trivyignore.yaml "$IMAGE@$DIGEST"

- name: Sign and attest
  env: { COSIGN_YES: "true" }
  run: |
    cosign sign "$IMAGE@$DIGEST"
    cosign attest --predicate sbom.cdx.json --type cyclonedx "$IMAGE@$DIGEST"

- name: Verify what we just published
  run: |
    cosign verify \
      --certificate-identity-regexp "^https://github\.com/${GITHUB_REPOSITORY}/\.github/workflows/release\.yml@refs/tags/" \
      --certificate-oidc-issuer 'https://token.actions.githubusercontent.com' \
      "$IMAGE@$DIGEST"
```

The release job needs `permissions: { contents: read, packages: write, id-token: write }`; `id-token: write` is what makes keyless signing possible.

Why the asymmetry. A PR gate that blocks on every fixable HIGH fires on base-image CVEs that have nothing to do with the change under review, several times a week. Within a month someone adds a bypass label, and then the gate is decorative — worse than absent, because dashboards now show a control that is not operating. Blocking releases on fixable HIGH is tolerable because releases are less frequent, the fix is usually a base digest bump, and there is a human in the loop already.

## Exceptions with an expiry

`.trivyignore.yaml`, passed explicitly with `--ignorefile` (the YAML form is still marked experimental; the legacy plain-text `.trivyignore` is loaded automatically but supports no expiry, which is exactly the feature you need):

```yaml
vulnerabilities:
  - id: CVE-2024-12345
    statement: "Vulnerable code path is the admin CLI, not built into this image. Tracked in PLAT-4412."
    expired_at: 2026-09-30
  - id: CVE-2024-23456
    purls:
      - "pkg:deb/debian/libssl3"
    statement: "Awaiting Debian 12 security update; no upstream fix as of 2026-08-01."
    expired_at: 2026-08-31

secrets:
  - id: generic-api-key
    paths:
      - "testdata/fixtures/fake-key.txt"
    statement: "Deliberate fixture, not a live credential."
    expired_at: 2027-01-01

misconfigurations:
  - id: AVD-DS-0002
    paths:
      - "test/Dockerfile.debug"
    statement: "Debug image, never published."
    expired_at: 2026-12-31
```

Rules that keep this from decaying into an allowlist:

- Every entry has `expired_at`. Without it the ignore is permanent and nobody revisits it.
- Every entry has `statement` with a reason and a tracking reference. "Accepted risk" alone is not a reason.
- Entries are scoped with `paths` or `purls` where possible, so the suppression cannot silently cover a second occurrence of the same CVE in a different component.
- Expiry is short for "waiting on an upstream fix" (30-60 days) and longer only for a genuine non-exploitability finding — and that case belongs in VEX instead.

Grype's equivalent lives in `.grype.yaml` under `ignore:` and supports matching on vulnerability, package, and fix state, but has no expiry field. If you use grype as the gate, enforce expiry with a small CI check over the file's comments, or keep the expiring exceptions in trivy.

## VEX: asserting non-exploitability

VEX answers a different question from an ignore file. An ignore says "do not show me this". A VEX statement says "we analysed this and our product is not affected, here is the justification" — a claim you publish, that downstream consumers can consume, and that survives a change of scanner.

OpenVEX, keyed by PURL:

```json
{
  "@context": "https://openvex.dev/ns/v0.2.0",
  "@id": "https://example.com/vex/REPO-2026-08-04",
  "author": "Platform Security <security@example.com>",
  "timestamp": "2026-08-04T10:00:00Z",
  "version": 1,
  "statements": [
    {
      "vulnerability": { "name": "CVE-2024-12345" },
      "products": [
        {
          "@id": "pkg:oci/app@sha256:IMAGE_DIGEST",
          "subcomponents": [
            { "@id": "pkg:golang/github.com/example/lib@v1.2.3" }
          ]
        }
      ],
      "status": "not_affected",
      "justification": "vulnerable_code_not_in_execute_path",
      "impact_statement": "The affected parser is only reachable from the CLI entrypoint, which this image does not include."
    }
  ]
}
```

```bash
# --vex takes a file, not a directory. Repeat the flag for each document.
trivy image --vex ./app.openvex.json IMAGE
trivy image --vex ./app.openvex.json --vex ./base.openvex.json IMAGE
trivy sbom sbom.cdx.json --vex vex.cdx.json
```

The `not_affected` justification codes are a fixed vocabulary; use the one that is true:

| Justification | Means |
| --- | --- |
| `component_not_present` | The vulnerable component is not in the product at all |
| `vulnerable_code_not_present` | The component is there, the vulnerable code is not (e.g. removed at build) |
| `vulnerable_code_not_in_execute_path` | Present but never called |
| `vulnerable_code_cannot_be_controlled_by_adversary` | Callable, but not with attacker-influenced input |
| `inline_mitigations_already_exist` | A compensating control in the product blocks exploitation |

Other statuses are `affected` (with an `action_statement`), `fixed`, and `under_investigation`. Publishing `under_investigation` promptly is better practice than silence; it is what downstream consumers are actually asking for during an incident.

`--vex` takes a file path (`--vex /path/to/vex-document.json`), and may be repeated. It also accepts `repo` (a VEX repository), `oci` (an attestation attached to the image), or `sbom-ref` (a VEX file referenced from an SBOM). A directory is not accepted: Trivy opens and decodes the path as a single document. Trivy also supports CSAF documents (`--vex csaf.json`) and CycloneDX VEX. CycloneDX VEX requires the scan target to be a CycloneDX SBOM; OpenVEX works against any target.

Attach the VEX to the image so consumers get it automatically:

```bash
cosign attest --predicate app.openvex.json --type openvex IMAGE@DIGEST
```

## Continuous re-scanning

The one most teams skip, and the one that catches the most real exposure. Build-time scanning covers the CVEs known at build time; everything disclosed afterwards affects a running image nobody is looking at.

```yaml
# .github/workflows/rescan.yml
on:
  schedule: [{ cron: "0 6 * * *" }]
jobs:
  rescan:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Scan every tag currently deployed
        run: |
          set -euo pipefail
          for ref in $(cat deployed-images.txt); do
            trivy image --severity HIGH,CRITICAL --ignore-unfixed \
              --ignorefile .trivyignore.yaml --vex ./app.openvex.json \
              --format json --output "scan-$(echo "$ref" | tr '/:@' '_').json" "$ref" || true
          done
      - name: Page on new fixable findings
        run: ./ci/diff-and-alert.sh   # compares against yesterday, alerts only on new IDs
```

Design points:

- **Scan what is deployed, not what is in the registry.** The list of live digests comes from the cluster (`kubectl get pods -o jsonpath` over `.status.containerStatuses[*].imageID`) or from your deployment records. Scanning 400 abandoned tags produces noise nobody reads.
- **Alert on the delta**, not the total. A daily "you have 37 vulnerabilities" message is ignored within a week; "CVE-2026-XXXX, fixable, appeared today in payments-api" is actioned.
- **Route to on-call**, not to a dashboard or a shared inbox. If the finding cannot page someone, the re-scan is a compliance artifact rather than a control.
- Scanning stored `sbom.syft.json` files with grype is a cheaper variant that also works for images already evicted from the builder cache and for registries you cannot pull from in CI.
- Also re-scan **base images** on a schedule and open a digest-bump PR when a fix lands. Renovate does most of this if the base is digest-pinned.

## Signing and attestation

Keyless, using the CI job's OIDC identity:

```bash
export COSIGN_YES=true
DIGEST=$(docker buildx imagetools inspect "$IMAGE:$TAG" --format '{{.Manifest.Digest}}')

cosign sign "$IMAGE@$DIGEST"
cosign attest --predicate sbom.cdx.json --type cyclonedx "$IMAGE@$DIGEST"
cosign attest --predicate app.openvex.json --type openvex "$IMAGE@$DIGEST"
```

Always sign the **digest**, never the tag. Signing `IMAGE:v1.2.3` binds the signature to whatever that tag pointed at when the command ran; the tag can be moved afterwards and the signature will appear to cover the new content only if verification also resolves through the tag, which is precisely the gap.

For a multi-arch index, `cosign sign` covers the index. Add `--recursive` to additionally sign each per-architecture manifest, which is what admission controllers that resolve to a platform-specific digest will look for.

`--type` accepts `slsaprovenance`, `slsaprovenance1`, `spdx`, `spdxjson`, `cyclonedx`, `vuln`, `openvex`, `link`, `custom`, or a predicate-type URI.

The GitHub-native alternative, which stores the attestation in GitHub rather than the registry:

```yaml
permissions: { id-token: write, attestations: write, contents: read }
steps:
  - uses: actions/attest-build-provenance@v1
    with:
      subject-name: ghcr.io/OWNER/REPO
      subject-digest: ${{ steps.push.outputs.digest }}
      push-to-registry: true
```

```bash
gh attestation verify oci://ghcr.io/OWNER/REPO@"$DIGEST" --repo OWNER/REPO
```

## Verification, with a pinned identity

```bash
cosign verify \
  --certificate-identity-regexp '^https://github\.com/OWNER/REPO/\.github/workflows/release\.yml@refs/tags/v' \
  --certificate-oidc-issuer 'https://token.actions.githubusercontent.com' \
  ghcr.io/OWNER/REPO@"$DIGEST"

cosign verify-attestation \
  --type cyclonedx \
  --certificate-identity-regexp '^https://github\.com/OWNER/REPO/\.github/workflows/release\.yml@refs/tags/v' \
  --certificate-oidc-issuer 'https://token.actions.githubusercontent.com' \
  ghcr.io/OWNER/REPO@"$DIGEST"
```

A `cosign verify` without `--certificate-identity`/`--certificate-identity-regexp` and `--certificate-oidc-issuer` is rejected for keyless flows precisely because it would prove nothing: Fulcio issues certificates to any authenticated identity, so "this image is signed" is true of anything an attacker publishes. What you are asserting is "signed by *that* workflow, in *that* repository, on a tag ref, via *that* issuer".

Anchor the regexp with `^` and escape the dots. `--certificate-identity-regexp 'github.com/OWNER/REPO'` matches `evil-github.com/OWNER/REPO-fork` because `.` is a wildcard and the pattern is unanchored — a real and easily-made mistake.

## Admission control

Signing without cluster-side verification produces an artifact nobody checks. Enforce at admission with one of:

**Sigstore Policy Controller:**

```yaml
apiVersion: policy.sigstore.dev/v1beta1
kind: ClusterImagePolicy
metadata:
  name: ghcr-signed-by-release-workflow
spec:
  images:
    - glob: "ghcr.io/OWNER/**"
  authorities:
    - keyless:
        url: https://fulcio.sigstore.dev
        identities:
          - issuer: https://token.actions.githubusercontent.com
            subjectRegExp: "^https://github\\.com/OWNER/[^/]+/\\.github/workflows/release\\.yml@refs/tags/v.*$"
        ctlog:
          url: https://rekor.sigstore.dev
```

**Kyverno:**

```yaml
apiVersion: kyverno.io/v1
kind: ClusterPolicy
metadata:
  name: verify-images
spec:
  validationFailureAction: Enforce
  webhookTimeoutSeconds: 30
  rules:
    - name: verify-ghcr
      match:
        any: [{ resources: { kinds: [Pod] } }]
      verifyImages:
        - imageReferences: ["ghcr.io/OWNER/*"]
          mutateDigest: true
          required: true
          attestors:
            - entries:
                - keyless:
                    issuer: https://token.actions.githubusercontent.com
                    subject: "https://github.com/OWNER/*/.github/workflows/release.yml@refs/tags/*"
                    rekor: { url: https://rekor.sigstore.dev }
```

`mutateDigest: true` rewrites the pod spec's tag to the resolved digest, which closes the tag-mutation gap at admission time. **Connaisseur** is the third option, useful when you want a standalone webhook without adopting a general policy engine.

Roll out in audit mode first (`validationFailureAction: Audit`, or Policy Controller's `warn` mode) for at least one full release cycle. An enforcing image policy that misfires blocks every deployment in the namespace, including the one that would fix it.

Pair the signature policy with the `restricted` Pod Security Standard on the namespace, since a verified image running as root is still a verified image running as root:

```bash
kubectl label namespace prod \
  pod-security.kubernetes.io/enforce=restricted \
  pod-security.kubernetes.io/enforce-version=latest
```

## SLSA levels, honestly

| Level | Requirement | How you get it |
| --- | --- | --- |
| L1 | Provenance exists and is published | `--provenance=mode=min` or `mode=max`, any builder; the attestation may be unsigned |
| L2 | Provenance is generated by a hosted build platform and is authentic (signed, or otherwise verifiable as coming from that platform), and consumers verify it | A hosted builder plus a signing step, for example `actions/attest-build-provenance`; `--provenance=mode=max` alone does not sign |
| L3 | L2, plus Unforgeable provenance (signing keys inaccessible to user-defined build steps) and isolated builds | `slsa-framework/slsa-github-generator` reusable workflows, or a hardened self-hosted builder with enforced isolation and out-of-band signing |

The distinction that gets misstated: `--provenance=mode=max` produces detailed provenance, but it does not sign it, so a hosted run of that flag is still L1 until the provenance is made authentic and verified. L3's extra requirements are properties of the *build platform*, not of a flag on the build command. A self-hosted runner with a persistent workspace and repository secrets exposed to build steps does not reach L3 no matter what `--provenance` is set to. If someone needs a defensible L3 claim, the reusable-workflow route is the practical answer.

Inspect what you actually produced before claiming anything:

```bash
docker buildx imagetools inspect IMAGE --format '{{ json .Provenance }}' | jq '.SLSA.buildType, .SLSA.invocation.configSource'
```

`mode=max` includes the full materials list, build arguments, and source of every step; `mode=min` includes only the build definition and the top-level materials. Use `max` unless a build argument would leak something — and if one would, that is the bug to fix.

## What to record for an audit

Keep these per release, with the same retention as the image itself:

- Image reference **by digest**, plus the git commit it was built from.
- The Dockerfile as built, and the resolved base image digests.
- `sbom.cdx.json` and `sbom.syft.json`.
- Scanner output at gate time, including which findings were suppressed and by which `.trivyignore.yaml` entry or VEX statement.
- The provenance attestation and the verification command that succeeded, with its identity constraints.
- The rescan history for the image, so "when did we learn about this CVE" has an answer.
