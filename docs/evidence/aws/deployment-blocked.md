# Deployment attempt: blocked by IAM (20 December 2026)

The production deployment was authorised on 20 December 2026. Before creating anything, the
AWS identity on the build machine was checked: region `us-east-1`, the only profile `default`.
It can call Amazon Polly (used for the real speech sample) and list Bedrock models, and **nothing
needed for a deployment**. No resource was created, changed or deleted, and no workaround was
tried.

Command output, unedited except that the account ID and IAM authorization IDs are replaced with
`<redacted>`/`<account-id>`:

```text
$ aws sts get-caller-identity --query Arn --output text
arn:aws:iam::<account-id>:user/polly-project-user
(exit 0)

$ aws cloudformation list-stacks --max-items 1
aws: [ERROR]: An error occurred (AccessDenied) when calling the ListStacks operation: User: arn:aws:iam::<account-id>:user/polly-project-user is not authorized to perform: cloudformation:ListStacks on resource: arn:aws:cloudformation:us-east-1:<account-id>:stack/*/* because no identity-based policy allows the cloudformation:ListStacks action
(exit 254)

$ aws iam list-attached-user-policies --user-name polly-project-user
aws: [ERROR]: An error occurred (AccessDenied) when calling the ListAttachedUserPolicies operation: User: arn:aws:iam::<account-id>:user/polly-project-user is not authorized to perform: iam:ListAttachedUserPolicies on resource: user polly-project-user because no identity-based policy allows the iam:ListAttachedUserPolicies action. Go to https://us-east-1.console.aws.amazon.com/iam/home?region=us-east-1#/authorization-details/<redacted> for complete details, or call the GetRequestAuthorizationDetails API with the following authorization id: <redacted>
(exit 254)

$ aws lambda list-functions --max-items 1
aws: [ERROR]: An error occurred (AccessDeniedException) when calling the ListFunctions operation: User: arn:aws:iam::<account-id>:user/polly-project-user is not authorized to perform: lambda:ListFunctions on resource: * because no identity-based policy allows the lambda:ListFunctions action
(exit 254)

$ aws apigatewayv2 get-apis
aws: [ERROR]: An error occurred (AccessDeniedException) when calling the GetApis operation: User: arn:aws:iam::<account-id>:user/polly-project-user is not authorized to perform: apigateway:GET on resource: arn:aws:apigateway:us-east-1::/apis because no identity-based policy allows the apigateway:GET action
(exit 254)

$ aws dynamodb list-tables
aws: [ERROR]: An error occurred (AccessDeniedException) when calling the ListTables operation: User: arn:aws:iam::<account-id>:user/polly-project-user is not authorized to perform: dynamodb:ListTables on resource: arn:aws:dynamodb:us-east-1:<account-id>:table/* because no identity-based policy allows the dynamodb:ListTables action
(exit 254)

$ aws s3api list-buckets
aws: [ERROR]: An error occurred (AccessDenied) when calling the ListBuckets operation: User: arn:aws:iam::<account-id>:user/polly-project-user is not authorized to perform: s3:ListAllMyBuckets because no identity-based policy allows the s3:ListAllMyBuckets action
(exit 254)

$ aws ssm describe-parameters --max-results 1
aws: [ERROR]: An error occurred (AccessDeniedException) when calling the DescribeParameters operation: User: arn:aws:iam::<account-id>:user/polly-project-user is not authorized to perform: ssm:DescribeParameters on resource: arn:aws:ssm:us-east-1:<account-id>:* because no identity-based policy allows the ssm:DescribeParameters action
(exit 254)

$ aws scheduler list-schedules --max-results 1
aws: [ERROR]: An error occurred (AccessDeniedException) when calling the ListSchedules operation: User: arn:aws:iam::<account-id>:user/polly-project-user is not authorized to perform: scheduler:ListSchedules on resource: arn:aws:scheduler:us-east-1:<account-id>:schedule/*/* because no identity-based policy allows the scheduler:ListSchedules action
(exit 254)

$ aws logs describe-log-groups --limit 1
aws: [ERROR]: An error occurred (AccessDeniedException) when calling the DescribeLogGroups operation: User: arn:aws:iam::<account-id>:user/polly-project-user is not authorized to perform: logs:DescribeLogGroups on resource: arn:aws:logs:us-east-1:<account-id>:log-group::log-stream: because no identity-based policy allows the logs:DescribeLogGroups action
(exit 254)
```

Also denied, earlier the same day: `iam:ListUserPolicies`, `iam:ListGroupsForUser`,
`iam:SimulatePrincipalPolicy` (so the deployer policy could not be checked either), and
`pricing:GetProducts` (so the cost estimate uses the public pricing pages instead).

What it means:

- Whether the account already holds Pala resources, or anything named `pala`, is **unknown**.
- Next step (yours): create an identity with [deployer-policy.json](../../deploy/deployer-policy.json)
  as described in [DEPLOYMENT.md](../../DEPLOYMENT.md), and give it its own CLI profile.
