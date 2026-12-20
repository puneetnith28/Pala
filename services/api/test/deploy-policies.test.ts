/**
 * Guarantees of the deployment IAM files in docs/deploy (none of which exist in AWS until an admin
 * creates them): no escalation path past the permissions boundary, no deletion of the table, its
 * backups or the audio bucket, placeholders only, and a boundary wide enough for what the template
 * grants at runtime. AWS-side validation (Access Analyzer, a real deploy) is still required.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

type Json = any; // IAM policy documents are untyped JSON
type Statement = { Sid?: string; Effect: 'Allow' | 'Deny'; Action: string | string[]; Resource?: string | string[]; Condition?: Json; Principal?: Json };

const DIR = 'docs/deploy';
const read = (name: string): { Statement: Statement[] } => JSON.parse(readFileSync(`${DIR}/${name}`, 'utf8'));
const actions = (s: Statement): string[] => [s.Action].flat();
const resources = (s: Statement): string[] => [s.Resource ?? []].flat();
const allows = (doc: { Statement: Statement[] }) => doc.Statement.filter((s) => s.Effect === 'Allow');
const BOUNDARY_ARN = 'arn:aws:iam::ACCOUNT_ID:policy/PalaWorkloadBoundary';

const boundary = read('PalaWorkloadBoundary.policy.json');
const exec = read('PalaCloudFormationExec.policy.json');
const deploy = read('PalaDeploy.policy.json');
const operate = read('PalaOperateReadOnly.policy.json');

describe('deployment IAM files', () => {
  it('parse as IAM documents, use placeholders only, and hold no account ids or keys', () => {
    const files = readdirSync(DIR).filter((f) => f.endsWith('.json'));
    expect(files.sort()).toEqual([
      'PalaCloudFormationExec.policy.json',
      'PalaCloudFormationExec.trust.json',
      'PalaDeploy.policy.json',
      'PalaDeploySession.trust.json',
      'PalaOperateReadOnly.policy.json',
      'PalaWorkloadBoundary.policy.json',
    ]);
    for (const f of files) {
      const text = readFileSync(`${DIR}/${f}`, 'utf8');
      const doc = JSON.parse(text);
      expect(doc.Version, f).toBe('2012-10-17');
      expect(text, f).not.toMatch(/(?<!\d)\d{12}(?!\d)/); // no real account id
      expect(text, f).not.toMatch(/\b(AKIA|ASIA)[A-Z0-9]{16}\b/);
      // Every placeholder is a whole ARN field or the artifacts bucket name, never part of a word.
      for (const m of text.matchAll(/[A-Za-z]*(REGION|ACCOUNT_ID)[A-Za-z]*/g)) expect(m[0], f).toBe(m[1]);
    }
  });

  it('let the deployer change stacks only through the CloudFormation role, and pass only that role', () => {
    const changes = allows(deploy).find((s) => actions(s).includes('cloudformation:CreateChangeSet') && resources(s).some((r) => r.includes(':stack/')));
    expect(changes?.Condition).toEqual({ ArnEquals: { 'cloudformation:RoleArn': 'arn:aws:iam::ACCOUNT_ID:role/PalaCloudFormationExec' } });
    expect(actions(changes!).sort()).toEqual(['cloudformation:CreateChangeSet', 'cloudformation:CreateStack', 'cloudformation:UpdateStack']);
    const pass = allows(deploy).filter((s) => actions(s).includes('iam:PassRole'));
    expect(pass).toHaveLength(1);
    expect(pass[0]!.Resource).toBe('arn:aws:iam::ACCOUNT_ID:role/PalaCloudFormationExec');
    expect(pass[0]!.Condition).toEqual({ StringEquals: { 'iam:PassedToService': 'cloudformation.amazonaws.com' } });
  });

  it('give the deployer and the operator no IAM, Lambda or resource-creation rights of their own', () => {
    for (const doc of [deploy, operate]) {
      const granted = allows(doc).flatMap(actions);
      expect(granted.filter((a) => a.startsWith('iam:') && a !== 'iam:PassRole')).toEqual([]);
      expect(granted.filter((a) => a.startsWith('lambda:'))).toEqual([]);
      expect(granted.filter((a) => /^(s3:CreateBucket|s3:PutBucket|dynamodb:CreateTable|dynamodb:Delete|scheduler:Create|logs:Create)/.test(a))).toEqual([]);
    }
  });

  it('let the CloudFormation role create or change roles only when they carry the boundary', () => {
    const roleWrites = ['iam:CreateRole', 'iam:PutRolePolicy', 'iam:AttachRolePolicy', 'iam:DeleteRolePolicy', 'iam:DetachRolePolicy'];
    for (const s of allows(exec).filter((st) => actions(st).some((a) => roleWrites.includes(a)))) {
      expect(s.Condition?.ArnEquals?.['iam:PermissionsBoundary'], s.Sid).toBe(BOUNDARY_ARN);
      expect(resources(s), s.Sid).toEqual(['arn:aws:iam::ACCOUNT_ID:role/pala-*']);
    }
    const attach = allows(exec).find((s) => actions(s).includes('iam:AttachRolePolicy'));
    expect(attach?.Condition?.ArnEquals?.['iam:PolicyARN']).toBe('arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole');
    // Nothing can loosen the cap, and nothing grants the actions that would.
    const denied = exec.Statement.filter((s) => s.Effect === 'Deny').flatMap(actions);
    for (const a of ['iam:DeleteRolePermissionsBoundary', 'iam:PutRolePermissionsBoundary', 'iam:UpdateAssumeRolePolicy', 'iam:CreatePolicyVersion', 'iam:SetDefaultPolicyVersion']) {
      expect(denied).toContain(a);
    }
    expect(allows(exec).flatMap(actions).filter((a) => a.startsWith('iam:') && /Policy(Version)?$|Boundary$/.test(a) && !roleWrites.includes(a) && a !== 'iam:GetRolePolicy')).toEqual([]);
  });

  it('never delete the table, its backups or the audio bucket, whoever deploys', () => {
    const deny = exec.Statement.find((s) => s.Sid === 'TableBackupsAndAudioAreNeverDeleted');
    expect(deny?.Effect).toBe('Deny');
    expect(actions(deny!).sort()).toEqual(['dynamodb:DeleteBackup', 'dynamodb:DeleteTable', 's3:DeleteBucket']);
    for (const doc of [exec, deploy, operate, boundary]) {
      const granted = allows(doc).flatMap(actions);
      for (const a of ['dynamodb:DeleteTable', 'dynamodb:DeleteBackup', 's3:DeleteBucket', 's3:DeleteObject', 'dynamodb:BatchWriteItem']) expect(granted).not.toContain(a);
    }
  });

  it('use no wildcard actions, and Resource * only for actions limited to one region', () => {
    for (const doc of [boundary, exec, deploy, operate]) {
      for (const s of allows(doc)) {
        for (const a of actions(s)) expect(a === '*' || a.endsWith(':*'), a).toBe(false);
        if (resources(s).includes('*') && !actions(s).every((a) => a === 'polly:SynthesizeSpeech')) {
          expect(s.Condition?.StringEquals?.['aws:RequestedRegion'], s.Sid).toBe('REGION');
        }
      }
    }
  });

  it('require MFA (used within the hour) to start a deployment session', () => {
    const trust = read('PalaDeploySession.trust.json').Statement;
    expect(trust).toHaveLength(1);
    expect(trust[0]!.Principal).toEqual({ AWS: 'arn:aws:iam::ACCOUNT_ID:user/pala-deployer' });
    expect(trust[0]!.Condition).toEqual({ Bool: { 'aws:MultiFactorAuthPresent': 'true' }, NumericLessThan: { 'aws:MultiFactorAuthAge': '3600' } });
    expect(read('PalaCloudFormationExec.trust.json').Statement[0]!.Principal).toEqual({ Service: 'cloudformation.amazonaws.com' });
  });
});

describe('the boundary against the template', () => {
  const scalar = (tag: string, key: string) => ({ tag, resolve: (v: string) => ({ [key]: v }) });
  const seq = (tag: string, key: string) => ({ tag, collection: 'seq' as const, resolve: (v: { toJSON(): unknown }) => ({ [key]: v.toJSON() }) });
  const template: Json = parse(readFileSync('template.yaml', 'utf8'), {
    customTags: [scalar('!Ref', 'Ref'), scalar('!Sub', 'Fn::Sub'), scalar('!GetAtt', 'Fn::GetAtt'), seq('!If', 'Fn::If'), seq('!Equals', 'Fn::Equals'), seq('!Not', 'Fn::Not')],
  });
  const boundaryActions = new Set(allows(boundary).flatMap(actions));

  it('allows every action the template grants the function, so the cap never breaks the product', () => {
    const fnStatements: Statement[] = template.Resources.ApiFn.Properties.Policies.flatMap((p: Json) => p.Statement);
    const attached: Statement[] = Object.values(template.Resources as Record<string, Json>)
      .filter((r) => r.Type === 'AWS::IAM::Policy')
      .flatMap((r) => r.Properties.PolicyDocument.Statement);
    const needed = new Set([...fnStatements, ...attached].flatMap(actions));
    // AWSLambdaBasicExecutionRole (SAM adds it) and the scheduler's invoke permission.
    for (const a of ['logs:CreateLogGroup', 'logs:CreateLogStream', 'logs:PutLogEvents', 'lambda:InvokeFunction']) needed.add(a);
    expect([...needed].filter((a) => !boundaryActions.has(a))).toEqual([]);
  });

  it('scopes the clips and the table the same way the template names them', () => {
    const byAction = (a: string) => allows(boundary).find((s) => actions(s).includes(a))!;
    expect(byAction('dynamodb:PutItem').Resource).toBe('arn:aws:dynamodb:REGION:ACCOUNT_ID:table/pala');
    expect(template.Resources.PalaTable.Properties.TableName).toBe('pala');
    expect(byAction('s3:PutObject').Resource).toBe('arn:aws:s3:::pala-*-audiobucket-*/audio/*');
    expect(byAction('logs:PutLogEvents').Resource).toContain('arn:aws:logs:REGION:ACCOUNT_ID:log-group:/aws/lambda/pala-*:*');
  });

  it('is attached to the function and the schedule roles through one parameter, empty for sam local', () => {
    expect(template.Parameters.PermissionsBoundaryArn.Default).toBe('');
    expect(template.Conditions.HasBoundary).toEqual({ 'Fn::Not': [{ 'Fn::Equals': [{ Ref: 'PermissionsBoundaryArn' }, ''] }] });
    const cond = { 'Fn::If': ['HasBoundary', { Ref: 'PermissionsBoundaryArn' }, { Ref: 'AWS::NoValue' }] };
    expect(template.Globals.Function.PermissionsBoundary).toEqual(cond);
    expect(template.Resources.ApiFn.Properties.Events.PredictionSchedule.Properties.PermissionsBoundary).toEqual(cond);
  });
});
