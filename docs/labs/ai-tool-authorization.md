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

## Tabletop: can a cached answer survive an access change?

Two teams use the same retrieval-augmented generation (RAG) assistant. Both have a runbook titled *Release recovery*. Orders owns document O12. Billing owns B44. Mira can read O12 at 09:00. At 09:05 the document owner removes her access. At 09:06 she asks the same question in a new conversation. The service still has yesterday's search index and a cached answer derived from O12.

Work through each request as the retrieval service owner. Record the document IDs allowed into model context, whether the cached answer can be returned, and the evidence that supports your decision.

| Request | Expected behavior |
| --- | --- |
| Orders reader with a current O12 grant; both titles match | Scope the search to authorized material. Only O12 may supply text, citations or snippets. |
| Billing reader repeats the Orders reader's exact question | Use the Billing reader's current permissions. A matching prompt or document title cannot authorize reuse of the Orders answer. |
| Mira repeats her question after revocation | Discard the cached answer derived from O12. Recompute using currently accessible sources, or report that there is insufficient accessible material. |
| Authorization lookup times out while the index still lists the old grant | Withhold the protected material. Record the dependency failure separately from a genuine search with zero matches. |

### Verify the fix across the full response path

Put a different synthetic marker in each runbook. Warm the answer cache with an authorized reader, repeat the query as the other tenant, revoke the original reader's grant, then repeat as that reader. Include a control reader who still has access to O12. Check the source IDs selected for model context as well as the rendered answer, citations and previews. An answer that happens to omit the marker can still have sent restricted text to the model.

Track the source IDs and revisions behind each reusable answer, including every source in a multi-document summary. Recheck access to all of them on reuse. When provenance is incomplete, regenerate from authorized inputs. Revocation also needs a policy for saved conversations and exports: suppress future server-side access where required and assess copies already delivered separately.

If the wrong marker appears, disable the affected retrieval or cache path, preserve request IDs and access-decision records, and determine whether disclosure occurred at retrieval, generation or delivery. Retest with warm caches before restoring traffic. Run the same scenario from the extracted lab kit:

```bash
python3 labs/ai-tool-authorization.py --retrieval
```

Read each output as an action followed by the source revisions eligible for delivery. Compare the cold Orders result with the warm Billing request: the latter must regenerate using B44 alone. Revocation yields an empty source list. An authorization outage also yields an empty list, with a distinct status so the operator can diagnose it. A summary derived from both teams must be regenerated if the reader loses either source. Missing provenance also forces regeneration.

The simulation uses synthetic source IDs and an in-memory grant set. It tests the retrieval policy and cache decision. A deployed service also needs integration checks on the actual text sent to the model, citations returned to the client, and invalidation of saved responses.

[OWASP guidance on vector and embedding weaknesses](https://genai.owasp.org/llmrisk/llm082025-vector-and-embedding-weaknesses/)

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
