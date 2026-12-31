# Pivots and queries

Read this when writing log queries for a specific platform, choosing which identifiers to pivot on, or checking a timeline for gaps. Every query below runs against preserved, exported logs and asks first.

## Contents

- Pivot reliability
- Google Cloud (BigQuery over a Cloud Audit Logs sink)
- GKE and Kubernetes audit logs
- AWS (Athena over CloudTrail)
- GitHub and CI/CD
- Other platforms
- Gap checklist

## Pivot reliability

| Identifier | Survives hops | Chosen by actor | Notes |
| --- | --- | --- | --- |
| AWS access key ID | No, one credential only | No | AssumeRole issues a new `ASIA` key; read it from `responseElements.credentials.accessKeyId` and continue from there |
| Google Cloud service account key ID | No, one key only | No | `authenticationInfo.serviceAccountKeyName` on each call made with that key |
| Delegation chain | Yes | No | AWS `sourceIdentity` on the AssumeRole event; Google Cloud `authenticationInfo.serviceAccountDelegationInfo` |
| OIDC subject from CI | Per run | Partly: the repository and ref the workflow runs from | Links a federated cloud credential to one workflow run |
| Role session name | While reused | Yes | Ends the assumed-role ARN; useful for clustering, not for attribution |
| Source IP and ASN | Yes | Moves with infrastructure | Cluster by ASN and user agent together |
| User agent | Yes | Easily changed | Odd or default SDK strings are leads |
| Instance, pod or resource name | Yes | Mutable | Do not pivot on this |

## Google Cloud (BigQuery over a Cloud Audit Logs sink)

A BigQuery log sink writes `cloudaudit_googleapis_com_activity` (Admin Activity, always on) and `cloudaudit_googleapis_com_data_access` (Data Access, off by default for most services). With partitioned tables, the `timestamp` filter prunes partitions; with date-sharded tables (`..._activity_20261001`), query the wildcard table and bound `_TABLE_SUFFIX` as well, or the job scans every day ever exported. Replace `PROJECT.DATASET` with the dataset the sink writes to.

Everything one principal did, in order:

```sql
SELECT timestamp,
       protopayload_auditlog.serviceName AS service,
       protopayload_auditlog.methodName AS method,
       protopayload_auditlog.resourceName AS resource,
       protopayload_auditlog.authenticationInfo.serviceAccountKeyName AS key_name,
       protopayload_auditlog.requestMetadata.callerIp AS ip,
       protopayload_auditlog.requestMetadata.callerSuppliedUserAgent AS ua,
       protopayload_auditlog.status.code AS status
FROM `PROJECT.DATASET.cloudaudit_googleapis_com_activity`
WHERE timestamp BETWEEN TIMESTAMP('2026-09-01') AND TIMESTAMP('2026-10-21')
  AND protopayload_auditlog.authenticationInfo.principalEmail = 'sa-name@PROJECT.iam.gserviceaccount.com'
ORDER BY timestamp
```

Run the same query against `cloudaudit_googleapis_com_data_access` for reads, if those logs were on.

Impersonation hops: calls made through an impersonated service account carry the chain in `serviceAccountDelegationInfo`; the token minting itself (`GenerateAccessToken`, `GenerateIdToken`, `SignBlob`, `SignJwt` on `iamcredentials.googleapis.com`) is a Data Access log entry, so it exists only if Data Access logs were enabled for the IAM APIs.

```sql
SELECT timestamp,
       protopayload_auditlog.authenticationInfo.principalEmail AS acting_as,
       d.firstPartyPrincipal.principalEmail AS original_caller,
       protopayload_auditlog.methodName AS method,
       protopayload_auditlog.requestMetadata.callerIp AS ip
FROM `PROJECT.DATASET.cloudaudit_googleapis_com_activity`,
     UNNEST(protopayload_auditlog.authenticationInfo.serviceAccountDelegationInfo) AS d
WHERE timestamp BETWEEN TIMESTAMP('2026-09-01') AND TIMESTAMP('2026-10-21')
  AND protopayload_auditlog.requestMetadata.callerIp = '203.0.113.7'
ORDER BY timestamp
```

Persistence and tampering (method names are matched by suffix because the prefix differs per API version, and without regard to case because services spell them differently: `SetIamPolicy` on a project, `v1.compute.instances.setIamPolicy` on an instance; Cloud Storage logs a bucket policy change as `storage.setIamPermissions`):

```sql
SELECT timestamp, protopayload_auditlog.methodName AS method,
       protopayload_auditlog.authenticationInfo.principalEmail AS actor,
       protopayload_auditlog.resourceName AS resource,
       protopayload_auditlog.requestMetadata.callerIp AS ip
FROM `PROJECT.DATASET.cloudaudit_googleapis_com_activity`
WHERE timestamp BETWEEN TIMESTAMP('2026-09-01') AND TIMESTAMP('2026-10-21')
  AND REGEXP_CONTAINS(protopayload_auditlog.methodName,
    r'(?i)(SetIamPolicy|setIamPermissions|CreateServiceAccount|CreateServiceAccountKey|UploadServiceAccountKey|CreateWorkloadIdentityPool(Provider)?|UpdateWorkloadIdentityPool(Provider)?|DeleteSink|UpdateSink|CreateExclusion|UpdateExclusion|UpdateBucket|DeleteBucket|firewalls\.(insert|patch|update)|instances\.setMetadata|projects\.setCommonInstanceMetadata)$')
ORDER BY timestamp
```

A `SetIamPolicy` that changes `auditConfigs` can switch Data Access logging off; inspect the policy delta in the entry rather than counting it as an ordinary grant. Log Analytics on a log bucket exposes the same fields in SQL under `proto_payload.audit_log`, and `gcloud logging read` works for small windows on the source project.

## GKE and Kubernetes audit logs

GKE writes Kubernetes API calls under service `k8s.io`; the method names follow `io.k8s.<group>.<version>.<resource>.<verb>`. Leads for an intrusion:

- `pods.exec.create`, `pods.attach.create` and `pods.portforward.create`: interactive access into a workload;
- `secrets.get` and `secrets.list`: reads, which land in the Data Access table, so check they were being logged for `k8s.io` before treating an absence as clean;
- create or patch on `clusterrolebindings`, `rolebindings`, `mutatingwebhookconfigurations`, `validatingwebhookconfigurations`, `daemonsets` and `cronjobs`: persistence;
- `serviceaccounts.token.create`: a token minted for a Kubernetes service account, which on Workload Identity maps to a Google service account and crosses into the cloud log.

Self-managed clusters log the same events only if the API server runs with an audit policy and a log backend; the default is no audit log.

## AWS (Athena over CloudTrail)

Athena prunes files only by partition, so every query carries a partition bound (`year`/`month` here, or the projected column with partition projection) as well as an `eventtime` bound; a filter on `eventtime` alone scans and bills the whole archive.

Everything one key did, in order:

```sql
SELECT eventtime, eventname, eventsource, sourceipaddress, useragent, errorcode
FROM cloudtrail_logs
WHERE useridentity.accesskeyid = 'EXAMPLE_KEY_ID'
  AND year = '2026' AND month IN ('09', '10')
ORDER BY eventtime
```

Role assumptions from an address; `responseelements` is a JSON string, so extract the new temporary key and run the first query again on it:

```sql
SELECT eventtime, eventname, requestparameters,
       json_extract_scalar(responseelements, '$.credentials.accessKeyId') AS new_key
FROM cloudtrail_logs
WHERE eventname IN ('AssumeRole', 'AssumeRoleWithWebIdentity', 'AssumeRoleWithSAML')
  AND sourceipaddress = '203.0.113.7'
  AND year = '2026' AND month IN ('09', '10')
ORDER BY eventtime
```

Persistence and tampering:

```sql
SELECT eventtime, eventname, useridentity.arn, sourceipaddress
FROM cloudtrail_logs
WHERE year = '2026' AND month IN ('09', '10')
  AND eventname IN ('CreateUser','CreateAccessKey','CreateLoginProfile','UpdateAssumeRolePolicy',
  'AttachUserPolicy','PutUserPolicy','StopLogging','DeleteTrail','UpdateTrail','PutEventSelectors',
  'DeleteFlowLogs','DeleteDetector','PutBucketLifecycle','PutBucketLifecycleConfiguration')
ORDER BY eventtime
```

Failed calls (`errorcode` not null) show what the actor tried and was refused, which also shows what they were looking for. CloudTrail Lake takes the same fields in SQL against an event data store (`aws cloudtrail start-query`).

## GitHub and CI/CD

- The organisation audit log records membership, repository, secret, runner, deploy key, app installation, branch protection and ruleset changes. Export or stream it to storage you control: retention is limited (web events for 180 days, Git events for 7 days and only on Enterprise), and the REST endpoint `GET /orgs/{org}/audit-log` is available on Enterprise Cloud only. A personal account has a security log instead, exportable from its settings.
- Leads: new self-hosted runner registrations, created or updated Actions secrets and variables, new deploy keys, app installations and OAuth grants, disabled or bypassed branch protection and rulesets, changed workflow files (from the Git history of `.github/workflows/`, which the audit log does not show), and workflow runs on unusual triggers (`pull_request_target`, `workflow_run`, `workflow_dispatch` by an unexpected actor).
- A cloud credential obtained through OIDC federation ties back to the run: match the federation event's subject and time (AWS `AssumeRoleWithWebIdentity`, Google Cloud STS `ExchangeToken`) to the workflow run ID, commit and triggering actor. Workflow run logs expire (90 days by default), so preserve the runs in scope early.
- A secret is exposed to every job that could read it, not only the jobs that printed it: count every workflow and environment with access as the blast radius.

## Other platforms

- Azure: sign-in and audit logs in Log Analytics (`SigninLogs`, `AuditLogs`, `AzureActivity`), queried with KQL.
- Identity providers and SaaS: export sign-in, token grant and admin-action logs; mailbox rules and OAuth consents are common persistence.
- Hosts: auth logs, the systemd journal and process accounting are on the host the actor controlled; prefer the copies shipped off-host and note where only the on-host copy exists.

## Gap checklist

- Is data-plane logging (object-level, database, secrets reads, Data Access logs, Kubernetes reads) on for the stores in scope?
- Does log retention cover the whole window back to the earliest plausible access?
- Was a trail, sink, exclusion, audit config, flow log or detector stopped or changed during the window?
- Does each host and cluster source have the same clock as the cloud logs, and is the offset recorded?
- Are there regions, projects, accounts or clusters with no logging at all?
- Are CI run logs and the organisation audit log preserved for the window, or have they started to expire?

Each "no" is an unknown with an owner.
