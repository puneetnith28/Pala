# Amazon Bedrock: not usable from this account on 20 December 2026

Recorded on 20 December 2026 at about 10:33 IST, on the author's development machine, with the
AWS credentials configured in `~/.aws` (an IAM user created for the Polly work). The account id is
replaced with `<account>` below. No model ran on Bedrock.

## What was tried

The Strands agent's Bedrock provider (`@strands-agents/sdk` 1.29.0, `BedrockModel`) with its
default model, `global.anthropic.claude-sonnet-4-6`:

```bash
npm run draft-alert -- --provider bedrock                      # AWS_REGION default (ap-south-1)
AWS_REGION=us-east-1 npm run draft-alert -- --provider bedrock
```

Both failed before any model output, with the same authorization error:

```text
draft-alert: User: arn:aws:iam::<account>:user/polly-project-user is not authorized to perform:
bedrock:InvokeModelWithResponseStream on resource:
arn:aws:bedrock:us-east-1:<account>:inference-profile/global.anthropic.claude-sonnet-4-6
because no identity-based policy allows the bedrock:InvokeModelWithResponseStream action
```

(The ap-south-1 attempt gave the identical message for the ap-south-1 inference profile.)

Listing the models available in the region was also refused:

```text
$ aws bedrock list-foundation-models --region us-east-1
An error occurred (AccessDeniedException) when calling the ListFoundationModels operation:
User: arn:aws:iam::<account>:user/polly-project-user is not authorized to perform:
bedrock:ListFoundationModels because no identity-based policy allows the
bedrock:ListFoundationModels action
```

## What the first attempt meant

The IAM user has no Bedrock permissions, so it could not be checked whether model access is
enabled for the account. Running the agent on Bedrock needs an identity policy that allows
`bedrock:InvokeModel` and `bedrock:InvokeModelWithResponseStream` (and, to check access,
`bedrock:ListFoundationModels`). Model access for the chosen model must also be enabled in the
Bedrock console.

## Retry after adding an IAM policy (about 10:37 IST)

An identity policy (`BedrockAgentAccess`) was then attached to the same IAM user, and the
checks were repeated in us-east-1.

Model discovery now works. Anthropic models are listed, and the Strands default's inference
profiles are active:

```text
$ aws bedrock list-inference-profiles --region us-east-1   (filtered to sonnet-4-6)
global.anthropic.claude-sonnet-4-6   ACTIVE
us.anthropic.claude-sonnet-4-6       ACTIVE
```

Invoking a model still fails, now with a different error, before any model output:

```text
$ AWS_REGION=us-east-1 npm run draft-alert -- --provider bedrock
model_id=<global.anthropic.claude-sonnet-4-6> | using default modelId, which is subject to change | ...
draft-alert: Operation not allowed
```

A minimal direct call (`aws bedrock-runtime converse`, one short message, 5 output tokens) gives
the full error for every model tried:

| Model id | Result |
|---|---|
| `global.anthropic.claude-sonnet-4-6` (the Strands default) | `ValidationException: Operation not allowed` |
| `us.anthropic.claude-sonnet-4-6` | `ValidationException: Operation not allowed` |
| `us.anthropic.claude-haiku-4-5-20251001-v1:0` (diagnostic only) | `ValidationException: Operation not allowed` |
| `us.amazon.nova-lite-v1:0` (diagnostic only, not an Anthropic model) | `ValidationException: Operation not allowed` |

`aws bedrock get-foundation-model-availability` was refused by IAM (the new policy does not
allow `bedrock:GetFoundationModelAvailability`), so the account's per-model access state could not
be read from the command line.

## Result

IAM no longer blocks the calls, but the account cannot invoke any Bedrock model, including
Amazon's own Nova Lite. The block is account-wide, not specific to one model or provider. The error
does not say why. It has to be checked in the Bedrock console (model access and account status) or
with AWS Support. **No model ran on Bedrock**, so the agent's tool calls, validator behaviour and
evals have not been tested against a real Bedrock model.
