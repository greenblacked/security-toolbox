# Security engineering practice

Take one service from a proposed change to a verified release. Keep a short record of each decision, the evidence behind it and how another engineer could reproduce it with synthetic data.

Who this is for: people new to security, DevOps and cloud engineers taking on security work, and practitioners who want to go deeper. You get a learning path, four weeks of exercises, a short list of courses and a guide to choosing a general security, cloud, Kubernetes or Terraform certification.

## Where to start

Pick the row that sounds like you and work through it in order. You do not need a certification to begin the exercises, and you can change rows at any point. Keep the [glossary](/glossary/) open for unfamiliar terms.

| Starting level | First | Then | Ready to move on when |
| --- | --- | --- | --- |
| New to security | [Free courses](#security-courses): secure development, then a practice application | [Week 1](#week-1-model-a-change-and-review-the-code) and the [threat model lab](/labs/threat-model/) | You can explain a trust boundary and write a test for a request that must be denied |
| DevOps or cloud engineer | [Week 1](#week-1-model-a-change-and-review-the-code) on a service you know, using synthetic data | Weeks 2 to 4, then [a certification](#choose-a-certification) if you need one | A check rejects a bad change and you have verified a fix in the running revision |
| Going deeper | [Hands-on labs](/labs/) and [worked examples](/worked-examples/) for your weakest area | A [certification track](#choose-a-certification) for the system you operate | You can reproduce your evidence and state what it does not prove |

## What engineering teams need

These examples illustrate different responsibilities. They are not universal hiring requirements.

| Public example | Skill to practise | Evidence to produce |
| --- | --- | --- |
| [OpenAI infrastructure security](https://openai.com/careers/security-engineer-infrastructure-security-us-remote/) | Protect a workload across network, compute and sensitive storage boundaries | A data-flow diagram and one tested control at each boundary |
| [OpenAI agent identity](https://openai.com/careers/software-engineer-agent-identity-san-francisco/) | Distinguish the requesting user, acting service and delegated permissions | A test showing access expires or is revoked without affecting other users |
| [Airbnb detection and response](https://careers.airbnb.com/fr/positions/10518610/) | Turn an incident lesson into a detection and a preventative fix | A synthetic event, a routed alert and a regression test |
| [GitLab vulnerability management](https://handbook.gitlab.com/handbook/security/product-security/vulnerability-management/sla/) | Coordinate remediation with engineers against explicit deadlines | A private ticket with owner, due date, rollout and verified closure |

## Week 1. Model a change and review the code

Goal: find where identity or data changes hands and test each assumption there.

Consider an export service that accepts a customer request, queues a job and writes a report to object storage. Draw the caller, API, queue, worker and bucket. Mark the boundaries where identity or data changes hands.

Review the code at each transition. Where is tenant membership checked? Does the worker revalidate access if it changes after enqueue? Who determines the destination? Can a retry duplicate a report? Which fields reach logs? Record the owner and test for each assumption.

Use two synthetic tenants in unit tests. A permitted export should succeed. A revoked membership should stop a queued export before writing data. A repeated job should not create a second disclosure. Confirm logs contain a correlation ID without including report contents.

Matching labs: [threat model to backlog](/labs/threat-model/) turns an order service diagram into owned backlog items; [API authorization](/labs/api-authorization/) tests owner and tenant access on an in-memory order service.

## Week 2. Make checks repeatable

Goal: turn a review finding into an automated check that cannot mistake its own failure for a pass.

Use [pipeline security gates](/pipeline-security/) in one CI system first. Write a Bash wrapper for exit codes, a Python parser for structured findings or a Go command for a typed policy result. Include tests for clean, rejected, malformed, missing and timed-out inputs. Keep scanner failure distinct from a policy rejection.

For infrastructure, compare the proposed IAM change with the previous effective permissions. Add one accepted and one rejected fixture to a [Terraform](/terraform/) policy. Review the rendered plan privately and record only the rule and result.

Matching labs: the [Terraform policy gate](/labs/terraform-policy/) runs accepted and rejected GCP plan fixtures through Conftest; [CI identity claims](/labs/ci-identity/) evaluates synthetic GitHub and GitLab trust conditions.

## Week 3. Ship and observe

Goal: show that what runs is what you reviewed, and that a denial is visible to a teammate.

Use [release verification](/release-trust/) to connect the reviewed source, signature, SBOM and deployed digest. Run the [Kubernetes checks](/runtime-controls/) in a sandbox. Verify one permitted action and one denial. Have a teammate identify the workload from the resulting event and explain when to escalate.

Matching labs: the [artifact provenance gate](/labs/artifact-provenance/) verifies signatures and digests with disposable local keys; [Pod Security Admission](/labs/pod-security-admission/) shows one Pod admitted and one denied in a temporary local cluster.

## Week 4. Prove the fix

Goal: verify a fix in running workloads and practise restoring the previous release.

Use the [remediation exercise](/remediation/) to assign a shared dependency fix. Rebuild two consumers, verify their running revisions and practise restoring the prior compatible release. Record how long verification took and which step required manual investigation.

Matching lab: the [dependency remediation queue](/labs/dependency-triage/) ranks fictional findings by exploitation evidence, reachability, exposure and ownership.

## Security courses

Free material comes first. Course content and access terms change, so check the current objectives and terms with the provider before you start.

### Secure development and web applications

| Course or practice app | What is free | Use it to |
| --- | --- | --- |
| [Developing Secure Software (LFD121)](https://training.linuxfoundation.org/training/developing-secure-software-lfd121/), from OpenSSF through Linux Foundation Training | The course and its certificate of completion | Learn secure development basics before reviewing code in Week 1 |
| [PortSwigger Web Security Academy](https://portswigger.net/web-security) | The learning materials and interactive labs | Practise specific web vulnerability classes in the provider's labs |
| [OWASP Juice Shop](https://github.com/juice-shop/juice-shop) | The open-source application and its challenges | Practise finding web application flaws |
| [OWASP WebGoat](https://github.com/WebGoat/WebGoat) | The application and its lessons, run by you | Study web application flaws lesson by lesson |

Juice Shop and WebGoat are insecure on purpose. Run them only on your own machine or an isolated lab network, never on a public address or next to real data. WebGoat's maintainers also advise disconnecting from the internet while it runs.

### AWS

| Course | What is free | Use it to |
| --- | --- | --- |
| [AWS Skill Builder digital training](https://aws.amazon.com/training/digital/) | Many self-paced digital courses; some content needs a paid subscription | Fill gaps in the AWS services your workload uses |
| [AWS Security Fundamentals](https://aws.amazon.com/training/learn-about/security/) (2 hours) | The linked page lists it as on demand on AWS Skill Builder and states no price; check access terms there | Get a short introduction before the AWS security track |

## Choose a certification

Pick the track that matches the system you operate. Verify current objectives and eligibility with the provider before booking. These exercises are suggested practice, separate from official prerequisites. The first table covers Kubernetes, cloud and Terraform; [general security certifications](#general-security-certifications) follow. CNCF publishes its current exam outlines in the [curriculum repository](https://github.com/cncf/curriculum).

| Track | When to choose it | Practical readiness check |
| --- | --- | --- |
| [CKA](https://training.linuxfoundation.org/certification/certified-kubernetes-administrator-cka/) then [CKS](https://training.linuxfoundation.org/certification/certified-kubernetes-security-specialist/) | Kubernetes platform and runtime security. Pass CKA before attempting CKS. | Diagnose a denied workload and demonstrate a minimal correction while retaining the negative test. |
| [Google Professional Cloud Security Engineer](https://cloud.google.com/learn/certification/cloud-security-engineer) | GCP, GKE, IAM and organisation controls | Explain a federated workload's effective access and locate the corresponding audit event. |
| [AWS Certified Security – Specialty](https://docs.aws.amazon.com/aws-certification/latest/security-specialty-03/security-specialty-03.html) | AWS identity, data protection and response | Separate role trust from permissions and explain a denied operation using audit evidence. |
| [Microsoft Cloud and AI Security Engineer Associate, SC-500](https://learn.microsoft.com/en-us/credentials/certifications/cloud-and-ai-security-engineer-associate) | Azure, cloud identity and AI security | Review a managed identity, its resource scope and data access for an AI workload. |
| [Terraform Associate (004)](https://developer.hashicorp.com/certifications/terraform-associate) | Infrastructure provisioning and state fundamentals | Review a replacement plan, protect state and explain why a policy blocked a change. |

Microsoft [retired AZ-500](https://learn.microsoft.com/en-us/certifications/resources/study-guides/az-500) on 31 August 2026. Use SC-500 objectives for a new Microsoft study plan. For an experienced GKE engineer, start with the Google security track or CKS if the CKA prerequisite is already met. Add another cloud when the work requires it.

### General security certifications

These are not tied to one platform. Exam versions, content and eligibility change, so check the current version with the provider before you study or book.

| Certification | When to choose it | Know before booking |
| --- | --- | --- |
| [ISC2 Certified in Cybersecurity (CC)](https://www.isc2.org/certifications/cc) | You are starting out and want an entry-level credential | No work experience is required |
| [CompTIA Security+](https://www.comptia.org/en-us/certifications/security/) | You want a broad, vendor-neutral security baseline | Multiple-choice and performance-based questions; check the recommended experience for the current version |
| [CompTIA CySA+](https://www.comptia.org/en-us/certifications/cybersecurity-analyst/) | Your work is security operations or vulnerability management | Multiple-choice and performance-based questions; aimed at people with hands-on security experience, so check the recommended level |
| [OffSec OSCP and OSCP+](https://www.offsec.com/courses/pen-200/) | You want to prove hands-on penetration testing skill | Practical exam followed by a written report. OSCP+ expires after three years unless renewed; OSCP does not expire |
| [ISC2 CISSP](https://www.isc2.org/certifications/cissp/cissp-experience-requirements) | You have broad security experience and lead design or programme work | Requires five years of experience in at least two of its eight domains, with a waiver of up to one year. You can pass first and become an Associate of ISC2 while gaining it |
| [ISACA CISM](https://www.isaca.org/credentialing/cism) | You manage, or are moving into managing, an information security programme | Certification requires five years of verified experience, including security management; you can sit the exam first. Check the current rules and waivers |
