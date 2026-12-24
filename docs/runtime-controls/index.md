# Kubernetes runtime checks

A release passed image scanning. Verify what the workload can actually do after admission, which connections it can make and whether the response team can distinguish a policy denial from missing telemetry.

## Review a service account without reading secrets

Use a dedicated test namespace. Set EXPECTED_CONTEXT, NS and SA to the reviewed kubeconfig context, namespace and workload service account. This Bash check requires permission to impersonate the account and its groups. It asks for authorisation decisions without retrieving any Secret data.

```bash
set -eu
: "${EXPECTED_CONTEXT:?Set the sandbox context}"
: "${NS:?Set the test namespace}"
: "${SA:?Set the workload service account}"
test "$(kubectl config current-context)" = "$EXPECTED_CONTEXT"
identity="system:serviceaccount:$NS:$SA"
as=(--as="$identity" --as-group=system:authenticated
    --as-group=system:serviceaccounts --as-group="system:serviceaccounts:$NS")
for verb in get list watch; do
  status=0
  answer=$(kubectl --context "$EXPECTED_CONTEXT" auth can-i "$verb" secrets \
    -n "$NS" "${as[@]}") || status=$?
  if [[ "$answer" == no && "$status" == 1 ]]; then
    printf '%s secrets denied as expected\n' "$verb"
  else
    printf '%s secrets needs review (exit %s)\n' "$verb" "$status" >&2
    exit 2
  fi
done
```

For this service the expected result is three denials. An impersonation error is inconclusive. Check named-resource grants separately, plus permission to create pods, bind roles or impersonate identities. A general denial does not rule out a narrower grant. Confirm a documented allowed action too, or a broken identity may appear safe.

## Test admission before enforcing it

Choose Gatekeeper when the team already maintains Rego and wants reusable constraint templates. Choose Kyverno when the cluster team wants Kubernetes-shaped policies and image verification. Keep a single owner for each rule.

| Fixture | Expected result | Evidence |
| --- | --- | --- |
| Non-root workload with the approved digest, dropped capabilities and a runtime-default seccomp profile | Accepted | Policy name, revision and admission decision |
| Same workload with privileged mode enabled | Rejected by the intended rule | Rule identifier and denial reason |
| Same workload with a mutable image tag | Rejected when digest pinning is required | Specific image constraint |
| Policy engine unavailable in an isolated test | Behaviour matches the reviewed failure policy | Timeout, admission outcome and recovery time |

Start with audit mode, fix existing violations and canary enforcement in a noncritical namespace. Test both controllers and resulting Pods. Check namespace exclusions and webhook selectors. An unrelated schema error is not proof of enforcement. Restore the previous reviewed policy revision if valid workloads are denied.

## Validate traffic and telemetry

A [NetworkPolicy](https://kubernetes.io/docs/concepts/services-networking/network-policies/) only works when the network implementation enforces it. In a disposable namespace, record a baseline with an existing test client and service. Permit the intended client, destination port and DNS path. Check both source egress and destination ingress. Policies are additive, so inspect every applicable allow rule.

Test the permitted client, a second unapproved client and an unapproved port with fresh connections. Compare policy verdicts with service endpoints and DNS resolution. A timeout alone could mean the service was down. Revert the last policy change if the positive control fails.

## Investigate a runtime alert

Falco can surface runtime events such as an unexpected interactive process. A CNAPP such as Wiz can supply asset, exposure and cloud identity context depending on enabled integrations. Check sensor health, coverage and dropped events before treating silence as evidence.

Correlate the UTC event with the pod UID, image digest, Kubernetes audit record, service account and deployment window. Compare it with authorised maintenance. Route unexpected activity to the incident lead. Preserve restricted evidence before replacing the workload. Test alert delivery with an approved synthetic event and confirm receipt in the intended queue.

Further reading: [Kubernetes / GKE](/kubernetes/), [RBAC checks](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_auth/kubectl_auth_can-i/), [Gatekeeper](https://open-policy-agent.github.io/gatekeeper/website/docs/), [Kyverno](https://kyverno.io/docs/) and [Falco](https://falco.org/docs/).
