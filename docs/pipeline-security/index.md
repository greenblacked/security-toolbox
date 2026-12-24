# Pipeline security gates

A dependency update touches a Python service, its Dockerfile and a Terraform module. Which checks should block the merge? Start with what changed, what the scanner actually inspected and who can fix the result.

## Choose the smallest useful toolset

| Question | Start here | What the result misses |
| --- | --- | --- |
| Did the patch expose a credential? | Gitleaks on the relevant Git history with redaction | A shallow checkout cannot clear older history. Rotate a confirmed credential even after deleting the line. |
| Does the code violate a security rule? | Semgrep for repository rules, SonarQube for an existing quality gate or Checkmarx for centrally managed SAST | Rules cannot decide whether access to a particular customer record is legitimate. Review that boundary manually. |
| What shipped with the application? | Snyk or Trivy against resolved dependencies, then Trivy against the final image | A lockfile omits base OS packages. The build stage may contain tools absent from production. |
| Did infrastructure access expand? | Checkov or KICS on source, then a protected [Terraform plan review](/terraform/) | A source scan can miss resolved variables and provider defaults. |
| What does a client observe? | OWASP ZAP baseline against an isolated, authorised preview with synthetic data | Passive analysis still sends requests. Anonymous coverage says little about authenticated routes. |

Choose one primary owner per category. Add a second scanner only after a representative fixture demonstrates a coverage gap worth the extra triage.

## Run a local preflight

Use a disposable checkout without deployment credentials. Install reviewed, pinned CLI versions on a trusted runner image. This Bash example expects a Git checkout with tracked Terraform and a local image already identified by an immutable digest. Run it in a private job. The individual logs can contain source snippets and must stay out of public artifacts.

```bash
set -euo pipefail
umask 077
: "${IMAGE:?Set IMAGE to the built registry reference including its sha256 digest}"
[[ "$IMAGE" =~ ^[^[:space:]]+@sha256:[0-9a-f]{64}$ ]] || exit 2
[[ "$(git rev-parse --is-shallow-repository)" == false ]] || exit 2
git ls-files '*.tf' | grep . >/dev/null || exit 2
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
gate() {
  local name=$1
  shift
  if "$@" >"$work/$name.log" 2>&1; then
    printf '%s completed\n' "$name"
  else
    local status=$?
    printf '%s blocked (exit %s)\n' "$name" "$status" >&2
    return "$status"
  fi
}
gate history gitleaks git --redact=100 .
gate terraform checkov -d . --framework terraform
gate dependencies trivy fs --scanners vuln --severity HIGH,CRITICAL --exit-code 1 .
gate image trivy image --scanners vuln --severity HIGH,CRITICAL --exit-code 1 "$IMAGE"
```

This preflight stops at the first failure and deletes temporary logs. For diagnosis, rerun only the failing command in a restricted workspace. A zero exit alone cannot prove coverage. In CI require the expected manifests, nonempty scan inventory, trusted configuration and fresh advisory data. A missing report, expired database or unrecognised exit code blocks promotion. Never let a patch change its own required rules or ignore list without owner review.

## Add a deterministic SAST test

Save this as `transport.yml` outside the source checkout. The narrow example catches one explicit Python call form. It does not cover sessions, wrappers or variables.

```yaml
rules:
  - id: require-verified-transport
    languages: [python]
    severity: ERROR
    message: Use the trusted CA bundle for this service.
    pattern: requests.get(..., verify=False, ...)
```

Run the fixture from the directory containing the rule. No requests are sent. The scanner parses the files without running them.

```bash
set -eu
testdir=$(mktemp -d ./scan-test.XXXXXX)
trap 'rm -rf "$testdir"' EXIT
printf '%s\n' 'requests.get(url, timeout=5)' > "$testdir/accepted.py"
printf '%s\n' 'requests.get(url, verify=False)' > "$testdir/rejected.py"
semgrep scan --strict --error --config transport.yml "$testdir/accepted.py"
result=0
semgrep scan --strict --error --config transport.yml "$testdir/rejected.py" || result=$?
test "$result" -eq 1
```

Expect the named rule on the rejected line. If both pass, inspect ignored paths and rule loading. If both fail, check configuration and CLI compatibility before changing the policy.

## Wire the same checks into CI

| Platform | Untrusted change | Trusted release |
| --- | --- | --- |
| [GitHub Actions](/github/) | Read-only pull request job, pinned actions, no deployment tokens | Protected environment, restricted OIDC subject, verify the exact approved SHA |
| [GitLab CI](/gitlab/) | Ephemeral unprivileged runner, isolated cache, no protected variables | Protected runner and environment, job ID token with the intended audience |
| Jenkins | Separate disposable agents and controller-managed gate logic, no privileged shared workspace | Protected pipeline definition with narrowly scoped credentials bound only for the deploy step |
| Azure DevOps | Validate through branch policy, isolate agent pools and limit job token scope | Require approval on the environment or service connection outside editable pipeline YAML |

For ZAP baseline, configure a reviewed rules file and allowlist the preview target. Disable outbound access to production. Exit 0 means no configured warnings or failures, 1 means a failure, 2 means warnings and 3 means another error. Record the visited URLs privately. Fail the coverage check when the crawler only reached a login screen.

## Roll out without losing coverage

Start in report mode on a representative service. Count new actionable findings per merge and the 95th percentile job time. Require high-confidence rules once the accepted and rejected fixtures behave as expected. If a rule update breaks builds, restore the last reviewed ruleset and re-run both fixtures. Keep release verification enforced.

Continue with [release verification](/release-trust/) and [remediation](/remediation/).

References: [Gitleaks](https://github.com/gitleaks/gitleaks), [Semgrep CLI](https://semgrep.dev/docs/cli-reference), [Checkov CLI](https://www.checkov.io/2.Basics/CLI%20Command%20Reference.html), [Trivy](https://trivy.dev/docs/latest/) and [ZAP baseline](https://www.zaproxy.org/docs/docker/baseline-scan/).
