# Vulnerability remediation

A scanner reports the same vulnerable library in 60 containers. Find the common base image, identify the services that actually run it and decide whether one platform change can remove the exposure across the fleet.

## Decide what needs attention first

| Observation | First action | Owner |
| --- | --- | --- |
| Signs of active compromise | Start incident response, preserve evidence and coordinate containment | Incident lead |
| Known exploitation and an exposed affected workload | Verify the installed version, reduce exposure and prioritise a tested patch | Service owner and platform team |
| Vulnerable dependency in a shared build image | Determine which jobs use it and whether it reaches the runtime image | Build platform owner |
| Scanner flags a backported package | Compare distribution advisory, package release and architecture | Maintainer |
| No vendor fix yet | Reduce reachability, document residual risk and schedule re-evaluation | Risk owner |

Use [CISA KEV](https://www.cisa.gov/known-exploited-vulnerabilities-catalog) for known exploitation and [FIRST EPSS](https://www.first.org/epss/) for estimated exploitation probability over the next 30 days. CVSS describes severity. Neither a low probability nor absence from KEV clears an exposed service. Include data sensitivity, privileges, blast radius and confidence in compensating controls.

## Group repeat findings safely

This Python 3 exercise consumes synthetic records only. A shared fix can cover many deployments, but each affected service still needs verification. Group by package ecosystem, version, advisory and base revision. Track the original artifact identities separately.

```python
from collections import defaultdict

rows = [
    ("api", "build-31", "os", "libdemo", "1.0", "ADV-DEMO", "base-8"),
    ("jobs", "build-65", "os", "libdemo", "1.0", "ADV-DEMO", "base-8"),
    ("admin", "build-19", "os", "libdemo", "1.0", "ADV-DEMO", "base-9"),
]
groups = defaultdict(set)
for service, artifact, ecosystem, package, version, advisory, base in rows:
    groups[ecosystem, package, version, advisory, base].add((service, artifact))
for key, affected in sorted(groups.items()):
    print(key[-1], len(affected), "deployments to verify")
```

Expect two deployments for base-8 and one for base-9. In a real importer, use package URLs, distribution releases and immutable digests. Reject missing identifiers. Test duplicate rows, malformed JSON and a reintroduced old image before writing to a ticket system.

## Give the developer a decision

A useful private ticket includes the affected digest, observed version, advisory, exposure, service owner, proposed fixed version, test plan and due date. Link restricted evidence instead of pasting raw scan logs. Start the clock at first confirmation and preserve it across rescans.

For the shared image example, the platform team publishes a patched base. Each service rebuilds, tests and deploys its own new digest. Retest the original finding, verify the running revision and check background jobs and autoscaling templates for the old digest. Reopen if it returns. A merged dependency update is only an intermediate state.

## Automate the evidence

For each release, capture the change approval, commit, digest, policy revision, scan time, advisory database date, deployment result and independent verification. Store evidence with access controls, integrity protection and a retention policy. Record skipped checks explicitly.

| Review | Evidence to sample | Failure to catch |
| --- | --- | --- |
| SOC 2 change management | Approved change linked to the deployed digest | A manual release missing from the normal pipeline |
| ISO 27001 vulnerability management | Risk decision, treatment, owner, deadline and retest | An exception that silently renewed |
| PCI DSS in-scope services | Inventory, applicable scan records, patch evidence and retests | A payment component excluded from the asset list |

Agree scope, control mappings and required evidence with the control owner and assessor. A successful pipeline cannot establish compliance by itself. Test completeness by sampling deployments from the runtime inventory back to CI and comparing the reverse direction.

## Report outcomes

Track time from first confirmation to verified remediation, overdue exposed services, recurrence and the proportion of deployed digests with current evidence. Report open items separately so closed-ticket metrics do not hide aging work. Exceptions need a named approver, narrow scope, compensating control, expiry and automatic recheck.

See [GitLab's published resolution process](https://handbook.gitlab.com/handbook/security/product-security/vulnerability-management/sla/), [security operations flow](/start/) and [release verification](/release-trust/).
