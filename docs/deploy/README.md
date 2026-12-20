# Deployment permissions

These files are the IAM policies and trust policies for deploying Pala. Nothing here has been
created in AWS. An account administrator creates them by following
[DEPLOYMENT.md](../DEPLOYMENT.md#step-1-admin-creates-the-deployment-permissions).

`REGION` and `ACCOUNT_ID` are placeholders. Fill them in a copy outside the repository, and never
commit the filled copy.

## The files

| File | Creates | Attached to | Purpose |
|---|---|---|---|
| `PalaWorkloadBoundary.policy.json` | Managed policy `PalaWorkloadBoundary` | Every role the stack creates, as its permissions boundary | The most any Pala role can ever do: the table's items, clips under `audio/`, Polly, `/pala/*` secrets, its own logs, invoking `pala-*` functions, and the one Bedrock model |
| `PalaCloudFormationExec.trust.json` | Trust policy of role `PalaCloudFormationExec` | | Only CloudFormation can use the role |
| `PalaCloudFormationExec.policy.json` | Inline policy of `PalaCloudFormationExec` | | Creates and updates the stack's resources. It may create or change `pala-*` roles only when they carry the boundary. It may never delete the table, its backups or the audio bucket |
| `PalaDeploy.policy.json` | Managed policy `PalaDeploy` | Role `PalaDeploySession`, only while deploying | Changes `pala-*` stacks only through `PalaCloudFormationExec`. Uploads to the artifacts bucket, writes `/pala/*` parameters, and backs up the table |
| `PalaOperateReadOnly.policy.json` | Managed policy `PalaOperateReadOnly` | Role `PalaDeploySession`, kept | Reads the stack, logs, alarms, schedule, table and audio bucket listing |
| `PalaDeploySession.trust.json` | Trust policy of role `PalaDeploySession` | | Only user `pala-deployer` can assume it, with MFA used in the last hour |

The user `pala-deployer` has a single inline permission: `sts:AssumeRole` on
`PalaDeploySession`. Its access key does nothing without an MFA code.

## Why the earlier single policy was removed

The earlier `deployer-policy.json` gave the deployer's own keys `iam:CreateRole`,
`iam:PutRolePolicy` and `iam:UpdateAssumeRolePolicy` on `pala-*` roles, with no permissions
boundary. With that, the deployer could create a role that trusts itself, give it any inline
policy, and become an administrator. It also allowed changes to every CloudWatch alarm in the
account.

In this design:

- the deployer's keys have no IAM, Lambda or S3 resource rights of their own;
- CloudFormation does the work as `PalaCloudFormationExec`;
- every role that role can create is capped by `PalaWorkloadBoundary`;
- the boundary itself cannot be removed or edited by any of these identities.

## Validation status

- **Checked offline:** every file parses as JSON. The policies pass the parliament linter, apart
  from the findings listed in [DEPLOYMENT.md](../DEPLOYMENT.md#remaining-iam-risks).
  `services/api/test/deploy-policies.test.ts` checks the guarantees above, and checks that the
  boundary allows everything the template grants the function and the schedule.
- **Needs AWS:** IAM Access Analyzer validation and a real deploy. The admin runs Access Analyzer
  before creating anything (DEPLOYMENT.md, step 1). Whether CloudFormation needs read actions
  beyond those listed can only be learned from a real deploy.
