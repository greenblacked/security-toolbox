# Scope a credential exposed in a CI artifact

At 09:00 UTC, fictional CI run R42 uploaded artifact A17 with a usable service-account key. Download record D1 shows an unauthorized download at 09:08. At 09:15 the incident lead restricted artifact access and the identity owner disabled the key. Decide which downstream credential owners need to act. Allow 25 minutes with Python 3 and the [offline lab kit](/labs/#get-the-lab-kit).

## Work the case

From the extracted kit, inspect each resource before recording a verdict.

```bash
python3 labs/credential-evidence.py exposure orders
python3 labs/credential-evidence.py exposure billing
python3 labs/credential-evidence.py exposure catalog
python3 labs/credential-evidence.py exposure ledger
```

For each resource, record its evidence ID, effective access of the exposed identity, audit coverage, disposition and owner. Use **confirmed-access** for an attributed unauthorized read, **potential-exposure** for verified reach with inconclusive attribution, **unknown** for missing coverage on a reachable resource, and **outside-scope** for verified absence of effective reach from this credential. A runner permission alone does not expand the leaked identity's permissions.

```bash
python3 labs/credential-evidence.py exposure billing --answer unknown
```

A wrong answer exits with status 1. The program grades the classification. The next actions require a written handoff.

## Close the incident

The CI owner preserves restricted artifact metadata, access history and run IDs. The identity owner checks issued sessions and records the latest credible expiry or verified revocation. Extend the investigation window beyond key disablement if issued credentials could still be used. The service owner prioritizes replacement for the confirmed read, investigates reachable resources and records the reason and follow-up owner for every unknown.

Record the replacement ID and a successful authenticated operation from a fresh connection. Keep secret values out of the incident record. Before closure, repeat the packaging step with synthetic input and verify the sensitive file is excluded. Continue with [CI identity claims](/labs/ci-identity/) or [Secrets](/secrets/).
