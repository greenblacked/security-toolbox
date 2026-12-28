# Security engineering practice

Take one service from a proposed change to a verified release. Keep a short record of each decision, the evidence behind it and how another engineer could reproduce it with synthetic data.

## What engineering teams need

These examples illustrate different responsibilities. They are not universal hiring requirements.

| Public example | Skill to practise | Evidence to produce |
| --- | --- | --- |
| [OpenAI infrastructure security](https://openai.com/careers/security-engineer-infrastructure-security-us-remote/) | Protect a workload across network, compute and sensitive storage boundaries | A data-flow diagram and one tested control at each boundary |
| [OpenAI agent identity](https://openai.com/careers/software-engineer-agent-identity-san-francisco/) | Distinguish the requesting user, acting service and delegated permissions | A test showing access expires or is revoked without affecting other users |
| [Airbnb detection and response](https://careers.airbnb.com/fr/positions/10518610/) | Turn an incident lesson into a detection and a preventative fix | A synthetic event, a routed alert and a regression test |
| [GitLab vulnerability management](https://handbook.gitlab.com/handbook/security/product-security/vulnerability-management/sla/) | Coordinate remediation with engineers against explicit deadlines | A private ticket with owner, due date, rollout and verified closure |

## Week 1. Model a change and review the code

Consider an export service that accepts a customer request, queues a job and writes a report to object storage. Draw the caller, API, queue, worker and bucket. Mark the boundaries where identity or data changes hands.

Review the code at each transition. Where is tenant membership checked? Does the worker revalidate access if it changes after enqueue? Who determines the destination? Can a retry duplicate a report? Which fields reach logs? Record the owner and test for each assumption.

Use two synthetic tenants in unit tests. A permitted export should succeed. A revoked membership should stop a queued export before writing data. A repeated job should not create a second disclosure. Confirm logs contain a correlation ID without including report contents.

## Week 2. Make checks repeatable

Use [pipeline security gates](/pipeline-security/) in one CI system first. Write a Bash wrapper for exit codes, a Python parser for structured findings or a Go command for a typed policy result. Include tests for clean, rejected, malformed, missing and timed-out inputs. Keep scanner failure distinct from a policy rejection.

For infrastructure, compare the proposed IAM change with the previous effective permissions. Add one accepted and one rejected fixture to a [Terraform](/terraform/) policy. Review the rendered plan privately and record only the rule and result.

## Week 3. Ship and observe

Use [release verification](/release-trust/) to connect the reviewed source, signature, SBOM and deployed digest. Run the [Kubernetes checks](/runtime-controls/) in a sandbox. Verify one permitted action and one denial. Have a teammate identify the workload from the resulting event and explain when to escalate.

## Week 4. Prove the fix

Use the [remediation exercise](/remediation/) to assign a shared dependency fix. Rebuild two consumers, verify their running revisions and practise restoring the prior compatible release. Record how long verification took and which step required manual investigation.

## Choose a certification

Pick the track that matches the system you operate. Verify current objectives and eligibility with the provider before booking. These exercises are suggested practice, separate from official prerequisites.

| Track | When to choose it | Practical readiness check |
| --- | --- | --- |
| [CKA](https://training.linuxfoundation.org/certification/certified-kubernetes-administrator-cka/) then [CKS](https://training.linuxfoundation.org/certification/certified-kubernetes-security-specialist/) | Kubernetes platform and runtime security. Pass CKA before attempting CKS. | Diagnose a denied workload and demonstrate a minimal correction while retaining the negative test. |
| [Google Professional Cloud Security Engineer](https://cloud.google.com/learn/certification/cloud-security-engineer) | GCP, GKE, IAM and organisation controls | Explain a federated workload's effective access and locate the corresponding audit event. |
| [AWS Certified Security – Specialty](https://docs.aws.amazon.com/aws-certification/latest/security-specialty-03/security-specialty-03.html) | AWS identity, data protection and response | Separate role trust from permissions and explain a denied operation using audit evidence. |
| [Microsoft Cloud and AI Security Engineer Associate, SC-500](https://learn.microsoft.com/en-us/credentials/certifications/cloud-and-ai-security-engineer-associate) | Azure, cloud identity and AI security | Review a managed identity, its resource scope and data access for an AI workload. |
| [Terraform Associate (004)](https://developer.hashicorp.com/certifications/terraform-associate) | Infrastructure provisioning and state fundamentals | Review a replacement plan, protect state and explain why a policy blocked a change. |

Microsoft [retired AZ-500](https://learn.microsoft.com/en-us/certifications/resources/study-guides/az-500) on 31 August 2026. Use SC-500 objectives for a new Microsoft study plan. For an experienced GKE engineer, start with the Google security track or CKS if the CKA prerequisite is already met. Add another cloud when the work requires it.
