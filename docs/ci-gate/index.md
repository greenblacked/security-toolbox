# Run a check as a CI gate

These examples run the GKE hardening report on an exported cluster description and fail the pipeline when a control fails. They build `stb` from the v0.3.1 commit, so they need no release download and no cloud credentials.

## Export the cluster

Use an account with `container.clusters.get`. Set the three variables to your cluster, then commit the file or pass it to the job as an artifact. The export describes your infrastructure, so do not commit it to a public repository.

```bash
gcloud container clusters describe "${GKE_CLUSTER:?}" \
  --project "${GCP_PROJECT:?}" --location "${GKE_LOCATION:?}" \
  --format=json > cluster.json
```

## Add the job

| Platform | Example | What to change |
| --- | --- | --- |
| GitHub Actions | [gke-gate.yml](https://github.com/greenblacked/security-toolbox/blob/HEAD/examples/github-actions/gke-gate.yml) | `CLUSTER_JSON` if the file is elsewhere |
| GitLab CI | [gke-gate.gitlab-ci.yml](https://github.com/greenblacked/security-toolbox/blob/HEAD/examples/gitlab-ci/gke-gate.gitlab-ci.yml) | `CLUSTER_JSON`, and `stages` if you already define them |

## Check that it gates

Run the job once with a [passing fixture](https://github.com/greenblacked/security-toolbox/blob/HEAD/checks/gke/fixtures/cluster-good.json) and once with a [failing one](https://github.com/greenblacked/security-toolbox/blob/HEAD/checks/gke/fixtures/cluster-bad.json). The first run passes and the second fails.

## Read the result

| Exit code | Meaning | What to do |
| --- | --- | --- |
| 0 | No failures. Warnings are allowed. | Review warnings and record why each stays. |
| 1 | At least one control failed. | Read the report in the job log (GitHub) or `gke.sarif` (GitLab), fix the cluster, then export again. |
| 2 | Bad input or usage. | Check the file path and that it is the JSON from the command above. |

The GitHub example uploads results to code scanning, which a private repository has only if it is enabled. Without it, remove the upload step. The report is still printed in the job log.

A committed export is only as fresh as its last update. To check the live cluster, export it in the same pipeline using short-lived credentials from workload identity federation, never a stored key.

## Roll back

Delete the job, or set `continue-on-error: true` (GitHub) or `allow_failure: true` (GitLab) to report without blocking while you fix findings.

## Prebuilt binaries

Releases after v0.4.0 attach `stb` archives and a `SHA256SUMS` file. Download the archive for your platform with `SHA256SUMS`, then verify both before use:

```bash
sha256sum --check --ignore-missing SHA256SUMS   # macOS: shasum -a 256 --check --ignore-missing SHA256SUMS
gh attestation verify stb-*.tar.gz --repo greenblacked/security-toolbox
```
