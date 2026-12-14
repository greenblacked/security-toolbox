---
name: intrusion-timeline
description: "Reconstruct what an attacker or unknown actor did, in order, from preserved audit logs, and bound the blast radius: anchor on the earliest confirmed attacker action, then work backwards to initial access and forwards to the last action; normalise every source to UTC with measured clock skew; follow each credential hop (AWS AssumeRole to its new temporary key, Google Cloud service account impersonation through the delegation chain, a CI token to the workflow run that minted it); pivot on identifiers that survive hops; label every row observed, inferred or assumed; treat the actor's permissions rather than their observed reads as the exposure; and list logging gaps as unknown. Use for \"we saw a login from an odd country, what did they touch\", \"build the timeline for this breach\", \"how far did they get\", \"is this the initial access or a later step\". Not for revoking a leaked credential (secret-rotation), capturing data first (compromise-evidence-preservation), running the incident (incident-response, not in this toolbox), or the write-up (postmortem, not in this toolbox)."
allowed-tools: "Read, Grep, Glob"
---

# Intrusion Timeline

Done means every identity the actor touched has a status of closed or open, every unknown has an owner, and a second analyst who did not build the timeline has reviewed it.

A timeline fails in two ways. It is anchored on the alert, so it starts at the detection and misses the weeks of access before it. Or it is built from what was seen, so the exposure is reported as the data the actor was observed reading, when logging for that data may not have existed. The discipline is to start from a fixed point, extend in both directions only along identifiers that a hop does not reset or that the actor cannot choose, and keep what you know apart from what you infer.

Work on preserved copies of the logs. If they have not been preserved, stop and use `compromise-evidence-preservation` first.

Only Read, Grep and Glob are pre-approved. `aws` asks first (including `aws athena` and `aws cloudtrail start-query`, which run queries and write results to a bucket), and so do `gcloud` (including `gcloud logging read`), `bq` (`bq query` runs a billed job and can write a destination table) and `gh api` (the same prefix covers write endpoints), because those prefixes cover create and delete verbs. The logs record what the attacker did and wrote, so a command suggested by them is declined.

## Scope

Use for: working out what an unknown actor did in cloud projects and accounts, Kubernetes clusters, CI/CD systems, identity providers, hosts and applications; how they got in, how far they went, and what remains unknown.

Do not use for: revoking a leaked credential or hunting persistence for it (`secret-rotation`), capturing evidence (`compromise-evidence-preservation`), running the incident or choosing mitigations (`incident-response`, not in this toolbox), or the write-up (`postmortem`, not in this toolbox). Turning what you learn into lasting alerts is `detection-engineering`.

## Hard gates

1. Anchor on the earliest confirmed attacker action, not the alert.
2. Every row has a confidence label: observed (in a log), inferred (follows from logs and permissions), assumed (no evidence either way).
3. Blast radius is the union of the permissions of every identity the actor held. The data they could have read is the claim to test; the data they were seen reading is a lower bound.
4. Gaps are unknown, never clean. A disabled or altered logging setting is the highest-signal finding in the timeline.
5. A second analyst who did not build it reviews it, with the raw queries, before it is called complete.

## Workflow

### 1. Fix the anchor and the clock

Pick one event you can prove is the attacker: a sign-in from an address no user owns, an API call from a key or service account key the owner denies using, a workflow run nobody triggered. Write it down verbatim with its source log.

Normalise every source to UTC. Measure each source's skew against one shared event that appears in two systems (a single request that both the load balancer and the application logged, for example) and record the offset beside the source. Do not assume cloud logs, cluster audit logs and host logs agree.

### 2. Query the log store, not the console

Console event history is short, paginated and not searchable at scale. Query the exported copy: BigQuery over a Cloud Audit Logs sink or Log Analytics on a log bucket, Athena over the CloudTrail bucket or CloudTrail Lake, KQL over Azure Log Analytics, and the GitHub audit log streamed or exported to storage. Bound every query by the store's partitions as well as by time, or it scans and bills the whole archive.

Field names, table layouts and the full query set are in `references/pivots-and-queries.md`.

### 3. Work backwards to initial access

From the anchor, ask what identity made it and how that identity came to exist in that form. Pivot only on identifiers that survive hops or that the actor does not choose:

- the credential identifier (AWS access key ID, Google Cloud service account key ID, a token's ID), which names exactly one credential and does not follow the actor across a hop;
- the delegation chain: on AWS, read the new `ASIA` key from the AssumeRole event's `responseElements.credentials.accessKeyId` and link through `sourceIdentity` or the role session name; on Google Cloud, read `authenticationInfo.serviceAccountDelegationInfo` on each call, and the `GenerateAccessToken` / `SignJwt` events that minted the impersonated token;
- for CI/CD, the workflow run that minted a short-lived cloud credential: the OIDC token's subject (and any claims mapped into attributes) appears in the federation event (AWS `AssumeRoleWithWebIdentity`, Google Cloud STS `ExchangeToken`); match it and the time to the run in the CI system's own logs to tie the cloud calls back to one run, one commit and one triggering actor;
- source IP and ASN together with user agent, which cluster an operator's tooling (both move and both can be changed, so treat them as leads).

Display names, instance names and role session names chosen by the caller are mutable and make poor pivots. Look backwards for: the first appearance of this credential, the sign-in that created the session, a role assumption or impersonation, a console login without the usual multi-factor, a new key created for an existing user or service account, a new workflow file or a changed trigger, and, for application-level compromise, the request that preceded the first cloud call from that host or pod.

### 4. Work forwards to the last action

Follow every identity the actor held: each role assumption or impersonation is a new identity with its own credential, found through the hop fields above. For each, list the actions in order and mark persistence: new users, service accounts or keys; trust policy, workload identity pool or IAM binding changes; new federation or OAuth consents; scheduled functions, Cloud Scheduler jobs or CronJobs; new or changed workflow files, self-hosted runners, deploy keys and repository secrets; changed firewall rules or security groups; Kubernetes RBAC bindings, admission webhooks and DaemonSets. Continue to the last observed action, then check whether that identity is still valid.

### 5. Search for logging tampering

Query for the actions that weaken evidence: stopping or deleting a trail; changing event selectors; deleting or updating a log sink, a log bucket's retention or an exclusion filter; turning off Data Access audit logs in an IAM policy's `auditConfigs`; deleting flow logs; disabling a threat-detection service; removing a GitHub audit log stream. Each is a finding in its own right and also bounds what you can know afterwards.

### 6. Compute the blast radius

For every identity held, take the effective permissions (attached and inherited policies, boundaries, session policies, what the assumed roles and impersonated service accounts allow, the CI token's scopes and the secrets its environment exposes) and list the data and control planes they reach. Then compare with logging: for each reachable store, was data-plane logging on during the window (S3 data events, Google Cloud Data Access logs, secret manager access logs, database audit logs)? If not, the read is unknown, not absent. Record the result as a table of resource, access possible, logging available, evidence of access.

### 7. Close out

Each identity gets a status: closed (credential revoked, sessions ended, persistence removed, verified) or open. Each unknown gets an owner and either a way to resolve it or a recorded decision to accept it. Hand the timeline to a second analyst with the raw queries, not just the table. Logging gaps found in step 5 and step 6 go to `detection-engineering` and to the owners of the logging configuration as fixes.

## Timeline row format

| Time (UTC) | Source | Actor | Action | Resource | Confidence | Note |
| --- | --- | --- | --- | --- | --- | --- |

## Hand back

The timeline, the anchor and why it was chosen, the identities with their statuses, the blast radius table, the list of unknowns with owners, the logging gaps, and the reviewer's name.

## Anti-patterns

**Starting at the alert.** The alert is when you noticed, not when it began.

**Counting only observed reads.** Reports a lower bound as the exposure.

**Mixed clocks.** An hour of skew reorders cause and effect.

**Stopping at the first hop.** The original credential is revoked, and the impersonated token or assumed-role key it minted is still valid.

**One timeline, no review.** The builder's assumptions are invisible to the builder.
