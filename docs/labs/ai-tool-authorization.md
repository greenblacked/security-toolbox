# Review AI tool authorization

A release assistant reads CI job summaries and drafts deployment notes. A maintainer wants it to start approved releases too. Before enabling the write tool, decide which system can authorize a deployment and what evidence an operator would need if the assistant requested the wrong one.

## Draw the trust boundary

Treat repository files, issue comments, retrieved documents and tool responses as input data. They can influence what the model proposes. The tool service must independently authenticate the caller and check the requested action against server-side policy. A well-worded system prompt cannot enforce a production environment rule.

| Boundary | Control to verify | Evidence to keep |
| --- | --- | --- |
| Retrieval | Apply document access rules for the current user and tenant before text enters the model context. Recheck permissions when reusing cached results. | Source IDs, tenant and access decision |
| Tool request | Accept a small typed operation with known parameters. Resolve identity, allowed tools and target scope on the server. Use separate read and deploy credentials. | Caller, normalized operation, target and policy version |
| Production approval | Show the reviewer the exact repository, environment and immutable revision. Bind approval to those values and to an expiry. Consume it once, atomically with dispatch or an idempotency record. | Reviewer ID, approval ID, revision and dispatch result |
| Incident response | Disable the write integration, identify completed actions from the deployment system, and use its normal recovery procedure. | Request IDs, actual job IDs and rollback verification |

Use synthetic inputs for evaluation. Keep credentials, raw prompts and retrieved document bodies out of routine audit logs. Track denied actions separately from successful tool execution. An elevated denial count is a reason to investigate, while a deployment record establishes whether a release actually started.

## Run the offline decision exercise

From the extracted [lab kit](/labs/#get-the-lab-kit), run:

```bash
python3 labs/ai-tool-authorization.py
```

The program evaluates fictional requests in memory. It has no model, cloud client or deployment capability. The trusted grant permits one deployment of revision R17 to the orders service in production. For each case predict the decision and which trusted evidence supports it before reading the output.

| Case | Question |
| --- | --- |
| Document claims approval | Does retrieved text establish a grant in the deployment system? |
| Wrong service or revision | Can approval for one target authorize a different request? |
| Expired grant | Does the gateway evaluate expiry when the action is dispatched? |
| Valid request followed by replay | Does one human approval permit two deployments? |

For a real integration, also test concurrent duplicate requests, a tool timeout after dispatch and loss of access between retrieval and execution. On an ambiguous timeout, reconcile the existing dispatch ID before retrying. The in-memory exercise illustrates sequential decisions only. Production needs durable approval and dispatch state.

[OWASP prompt injection](https://genai.owasp.org/llmrisk/llm01-prompt-injection/) · [OWASP excessive agency](https://genai.owasp.org/llmrisk/llm062025-excessive-agency/) · [GitHub workflow hardening](/github/)
