# Release verification

A green build produced a container. Before promotion, establish which bytes will run, who built them, which source revision they came from and what authority the deploy job receives.

## Verify the exact image

Use a trusted verifier job with registry read access. Obtain IMAGE from the build output and the expected workflow identity and issuer from protected release configuration. Never learn the expected signer from the image being checked. The following Bash check requires an existing keyless signature, Cosign, Trivy and Python 3. It writes only to a temporary directory.

```bash
set -euo pipefail
umask 077
: "${IMAGE:?Supply the registry image by digest}"
: "${SIGNER:?Supply the approved workflow certificate identity}"
: "${ISSUER:?Supply the approved OIDC issuer URL}"
[[ "$IMAGE" =~ ^[^[:space:]]+@sha256:[0-9a-f]{64}$ ]] || exit 2
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cosign verify --certificate-identity "$SIGNER" \
  --certificate-oidc-issuer "$ISSUER" "$IMAGE" > "$work/signature.json"
trivy image --format cyclonedx --output "$work/bom.json" "$IMAGE"
python3 - "$work/bom.json" <<'PY'
import json, sys
with open(sys.argv[1], encoding="utf-8") as stream:
    bom = json.load(stream)
items = bom.get("components")
if bom.get("bomFormat") != "CycloneDX" or not isinstance(items, list) or not items:
    sys.exit("Review missing or empty inventory before release")
print("Inventoried components:", len(items))
PY
trivy image --scanners vuln --severity HIGH,CRITICAL --exit-code 1 "$IMAGE" >/dev/null
```

An empty inventory may be legitimate for a minimal binary. Require separate build evidence for that exception. This sample discards temporary evidence. A production job should archive the SBOM and verification result under restricted access before cleanup. Use the registry digest as the lookup key.

## Check provenance independently

A signature establishes a signer for an artifact. An SBOM lists components. Neither proves the release used the approved source. Use a verifier that supports your builder's [SLSA provenance](https://slsa.dev/spec/). Validate the attestation signature before reading its claims.

1. Match the subject digest to the exact image or multi-platform index you will promote. Check each deployed architecture has scan coverage.
2. Allow only the approved builder and build type. Compare repository, resolved commit and external parameters against the release record.
3. Reject an unsigned statement, an unexpected builder, an unreviewed ref or a missing source revision. Exercise each rejection with a saved test fixture.
4. Promote by digest without rebuilding. Compare the rollout's observed platform image with the expected manifest. A platform manifest digest may differ from the index digest.

## Limit the deployer's authority

For [Google Cloud](https://docs.cloud.google.com/iam/docs/workload-identity-federation-with-deployment-pipelines), use a workload identity pool provider with a restricted audience and attribute conditions. Match stable organisation and repository IDs, then constrain the job to the protected ref or environment. A shared issuer alone admits other tenants.

| Boundary | Grant | Negative test in a sandbox |
| --- | --- | --- |
| CI to registry | Build identity writes one image repository | A pull request job has no registry write authority |
| CI to deploy | Federated release identity updates the intended workload only | A staging subject cannot deploy to production |
| Application to secrets | Workload identity reads a single required secret version | Reading an unrelated test secret is denied |
| Agent to external tool | Short-lived delegated authority scoped to a user and task | A revoked grant stops working within the documented token lifetime |

For AWS, constrain the role trust policy by audience and subject and use a separate permissions policy. For Azure, match the federated credential's issuer, subject and audience and scope RBAC to the target resource. For Vault, bind the JWT role to audience and claims, grant only the required path, and test lease renewal and revocation. Never print a token to diagnose a claim mismatch.

## Recover from a failed promotion

Stop the rollout and retain the digest, policy version and reason. If a new release causes errors, restore the last verified compatible digest after checking schema compatibility. If the signer is suspect, freeze promotion and investigate the signing identity before considering a rollback signed by it.

See [supply chain](/supply-chain/), [secrets](/secrets/), [Cosign verification](https://docs.sigstore.dev/cosign/verifying/verify/) and [Trivy SBOM](https://trivy.dev/docs/latest/guide/supply-chain/sbom/).
