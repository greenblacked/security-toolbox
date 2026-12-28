# Decide when to retire a Kubernetes credential

The orders API, its canary and a nightly export share a database login. During a planned rotation the database accepts both credential IDs, K1 and K2. You own the decision to disable K1. Budget 20 minutes. Use Python 3 and the [offline lab kit](/labs/#get-the-lab-kit).

## Inspect the evidence

From the extracted kit, read the first two snapshots before grading your decision.

```bash
python3 labs/credential-evidence.py rotation before-midnight
python3 labs/credential-evidence.py rotation first-export
```

Each snapshot lists the complete exercise inventory and the latest attempt observed for each consumer after rollout. A fresh attempt opens a new connection. Success means the provider accepted a read-only authenticated operation. The credential field is a synthetic ID. A healthy connection pool can continue working after a credential change.

## Decide and retest

For each snapshot record the consumer, credential ID, decision and next check. Choose **hold** when a fresh operation fails or uses the old credential. Choose **insufficient-evidence** when a consumer has only a pooled connection or has yet to run. Choose **ready** when every listed consumer succeeds on K2 through a fresh connection.

```bash
python3 labs/credential-evidence.py rotation first-export --answer hold
python3 labs/credential-evidence.py rotation pooled-retry
python3 labs/credential-evidence.py rotation failed-login
python3 labs/credential-evidence.py rotation after-restart
```

The export reads its password from an environment variable at startup. Replace its pod, run the job on a safe input and inspect a fresh operation before retiring K1. For a native Secret volume, allow propagation and verify the process reopens the file. A subPath mount requires pod replacement to pick up changes. For CSI, establish whether driver rotation is enabled and how the consumer reloads.

Record which snapshot first supports retirement. In production, verify the inventory also covers infrequent jobs and allow for telemetry lag. During planned overlap a failed canary can use the still-valid previous configuration. During an exposure incident recover with a fresh credential. See [Secrets](/secrets/) and [Kubernetes hardening](/kubernetes/).
