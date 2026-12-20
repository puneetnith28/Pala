/**
 * Checks on template.yaml that `sam validate --lint` cannot make: safe defaults, the schedule wiring,
 * least-privilege IAM matched to what the code calls, and secret handling.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { BEDROCK_MODEL_ID } from '@pala/agent';
import { isScheduledPrediction } from '../src/lambda';
import { SSM_SECRET_NAMES } from '../src/secrets';

type Json = any; // the parsed template is untyped CloudFormation

const scalar = (tag: string, key: string) => ({ tag, resolve: (v: string) => ({ [key]: key === 'Fn::GetAtt' ? v.split('.') : v }) });
const seq = (tag: string, key: string) => ({ tag, collection: 'seq' as const, resolve: (v: { toJSON(): unknown }) => ({ [key]: v.toJSON() }) });
const template: Json = parse(readFileSync('template.yaml', 'utf8'), {
  customTags: [scalar('!Ref', 'Ref'), scalar('!Sub', 'Fn::Sub'), scalar('!GetAtt', 'Fn::GetAtt'), seq('!If', 'Fn::If'), seq('!Equals', 'Fn::Equals'), seq('!Not', 'Fn::Not')],
});
const params: Record<string, Json> = template.Parameters;
const fn: Json = template.Resources.ApiFn.Properties;
const env: Record<string, Json> = fn.Environment.Variables;

/** Every IAM statement the function's role can receive, with the condition that adds it. */
function statements(): { condition?: string; s: Json }[] {
  const inline = fn.Policies.flatMap((p: Json) => p.Statement.map((s: Json) => ({ s })));
  const attached = Object.values(template.Resources as Record<string, Json>)
    .filter((r) => r.Type === 'AWS::IAM::Policy')
    .flatMap((r) => r.Properties.PolicyDocument.Statement.map((s: Json) => ({ condition: r.Condition, s })));
  return [...inline, ...attached];
}
const actionsOf = (s: Json): string[] => [s.Action].flat();

describe('template parameters', () => {
  it('takes DATA_MODE from a parameter whose default is simulated (never live by default)', () => {
    expect(env.DATA_MODE).toEqual({ Ref: 'DataMode' });
    expect(params.DataMode.Default).toBe('simulated');
    expect(params.DataMode.AllowedValues).toEqual(['simulated', 'replay', 'live']);
  });

  it('defaults to dry-run delivery, the template drafter, Polly speech and secrets from SSM', () => {
    expect(params.DeliveryMode.Default).toBe('dry-run');
    expect(params.LlmProvider.Default).toBe('template');
    expect(params.Speech.Default).toBe('polly');
    expect(params.SecretsSource.Default).toBe('ssm');
    expect(env).toMatchObject({ DELIVERY_MODE: { Ref: 'DeliveryMode' }, LLM_PROVIDER: { Ref: 'LlmProvider' }, PALA_SPEECH: { Ref: 'Speech' }, PALA_SECRETS_SOURCE: { Ref: 'SecretsSource' } });
  });

  it('uses only plain values or !Ref in the environment (sam local blanks an unresolved Fn::If)', () => {
    for (const [name, value] of Object.entries(env)) {
      expect(typeof value === 'string' || Object.keys(value).join() === 'Ref', name).toBe(true);
    }
  });

  it('never sets AWS_ENDPOINT_URL, which would send Polly and SSM calls to DynamoDB Local', () => {
    expect(env).not.toHaveProperty('AWS_ENDPOINT_URL');
    expect(env.PALA_DDB_ENDPOINT).toEqual({ Ref: 'DdbEndpoint' });
  });

  it('keeps API throttling at the edge', () => {
    const route = template.Resources.Api.Properties.DefaultRouteSettings;
    expect(route.ThrottlingBurstLimit).toBeGreaterThan(0);
    expect(route.ThrottlingRateLimit).toBeGreaterThan(0);
  });
});

describe('scheduled prediction', () => {
  const schedule: Json = fn.Events.PredictionSchedule;

  it('is an EventBridge Scheduler schedule at the configured interval, with no retries', () => {
    expect(schedule.Type).toBe('ScheduleV2');
    expect(schedule.Properties.ScheduleExpression).toEqual({ 'Fn::Sub': 'rate(${PredictionIntervalMinutes} minutes)' });
    expect(params.PredictionIntervalMinutes).toMatchObject({ Type: 'Number', Default: 30, MinValue: 5, MaxValue: 30 });
    expect(schedule.Properties.RetryPolicy.MaximumRetryAttempts).toBe(0);
  });

  it('is enabled only for a live sensor', () => {
    expect(schedule.Properties.State).toEqual({ 'Fn::If': ['LiveSensor', 'ENABLED', 'DISABLED'] });
    expect(template.Conditions.LiveSensor).toEqual({ 'Fn::Equals': [{ Ref: 'DataMode' }, 'live'] });
  });

  it('sends the event the handler recognises, the same as events/scheduled-prediction.json', () => {
    const input = JSON.parse(schedule.Properties.Input);
    expect(isScheduledPrediction(input)).toBe(true);
    expect(JSON.parse(readFileSync('events/scheduled-prediction.json', 'utf8'))).toEqual(input);
  });
});

describe('IAM', () => {
  it('grants no wildcard actions', () => {
    for (const { s } of statements()) for (const a of actionsOf(s)) expect(a).not.toContain('*');
  });

  it('grants exactly the DynamoDB item operations the repository sends, on the table only', () => {
    const source = readFileSync('services/api/src/repo/dynamo-repo.ts', 'utf8');
    const sdkToIam: Record<string, string> = { GetCommand: 'dynamodb:GetItem', PutCommand: 'dynamodb:PutItem', UpdateCommand: 'dynamodb:UpdateItem', QueryCommand: 'dynamodb:Query', DeleteCommand: 'dynamodb:DeleteItem', ScanCommand: 'dynamodb:Scan', BatchWriteCommand: 'dynamodb:BatchWriteItem' };
    const used = new Set([...source.matchAll(/new (\w+Command)\(/g)].map((m) => sdkToIam[m[1]!] ?? `unmapped:${m[1]}`));
    const dynamo = statements().filter(({ s }) => actionsOf(s).some((a) => a.startsWith('dynamodb:')));
    expect(dynamo).toHaveLength(1);
    expect(new Set(actionsOf(dynamo[0]!.s))).toEqual(used);
    expect(dynamo[0]!.s.Resource).toEqual({ 'Fn::GetAtt': ['PalaTable', 'Arn'] });
  });

  it('grants Polly only SynthesizeSpeech, in the configured Polly region', () => {
    const polly = statements().filter(({ s }) => actionsOf(s).some((a) => a.startsWith('polly:')));
    expect(polly).toHaveLength(1);
    expect(actionsOf(polly[0]!.s)).toEqual(['polly:SynthesizeSpeech']);
    expect(polly[0]!.s.Condition.StringEquals['aws:RequestedRegion']).toEqual({ Ref: 'PollyRegion' });
  });

  it('grants Bedrock only with LlmProvider=bedrock, only for the pinned model and its global profile', () => {
    const bedrock = statements().filter(({ s }) => actionsOf(s).some((a) => a.startsWith('bedrock:')));
    expect(bedrock.length).toBeGreaterThan(0);
    const model = BEDROCK_MODEL_ID.replace(/^global\./, '');
    for (const { condition, s } of bedrock) {
      expect(condition).toBe('UseBedrock');
      expect(actionsOf(s).sort()).toEqual(['bedrock:InvokeModel', 'bedrock:InvokeModelWithResponseStream']);
      const resource: string = s.Resource['Fn::Sub'];
      expect(resource.endsWith(`inference-profile/${BEDROCK_MODEL_ID}`) || resource.endsWith(`foundation-model/${model}`)).toBe(true);
    }
    expect(template.Conditions.UseBedrock).toEqual({ 'Fn::Equals': [{ Ref: 'LlmProvider' }, 'bedrock'] });
  });

  it('reads SSM only under the configured prefix, only with SecretsSource=ssm', () => {
    const ssm = statements().filter(({ s }) => actionsOf(s).some((a) => a.startsWith('ssm:')));
    expect(ssm).toHaveLength(1);
    expect(ssm[0]!.condition).toBe('SecretsFromSsm');
    expect(actionsOf(ssm[0]!.s)).toEqual(['ssm:GetParameters']);
    expect(ssm[0]!.s.Resource['Fn::Sub']).toMatch(/:parameter\$\{SsmParameterPrefix\}\*$/);
  });
});

describe('secrets', () => {
  const secretParams = ['DeviceApiKeys', 'AdminApiKey', 'ReadApiKey', 'TelegramBotToken', 'TelegramChatId', 'GeminiApiKey'];

  it('takes every secret from a NoEcho parameter that is empty by default, or from SSM', () => {
    for (const name of secretParams) expect(params[name], name).toMatchObject({ NoEcho: true, Default: '' });
    for (const variable of Object.keys(SSM_SECRET_NAMES)) expect(env[variable], variable).toEqual({ Ref: expect.stringMatching(new RegExp(secretParams.join('|'))) });
  });

  it('puts no secret parameter in any output', () => {
    const outputs = JSON.stringify(template.Outputs);
    for (const name of secretParams) expect(outputs).not.toContain(name);
  });

  it('keeps the SSM prefix rule in step with the code', () => {
    expect(params.SsmParameterPrefix.Default).toBe('/pala/');
    expect(new RegExp(params.SsmParameterPrefix.AllowedPattern).test('/pala/')).toBe(true);
    expect(new RegExp(params.SsmParameterPrefix.AllowedPattern).test('pala')).toBe(false);
  });
});

describe('storage and monitoring (production)', () => {
  const res: Record<string, Json> = template.Resources;

  it('never deletes the table or the audio bucket with the stack, and keeps table backups', () => {
    for (const id of ['PalaTable', 'AudioBucket']) {
      expect(res[id].DeletionPolicy).toBe('Retain');
      expect(res[id].UpdateReplacePolicy).toBe('Retain');
    }
    expect(res.PalaTable.Properties.PointInTimeRecoverySpecification.PointInTimeRecoveryEnabled).toBe(true);
  });

  it('keeps voice clips in a private, encrypted, TLS-only bucket, and the deployed function uses it', () => {
    const b = res.AudioBucket.Properties;
    expect(b.PublicAccessBlockConfiguration).toEqual({ BlockPublicAcls: true, BlockPublicPolicy: true, IgnorePublicAcls: true, RestrictPublicBuckets: true });
    expect(b.BucketEncryption.ServerSideEncryptionConfiguration[0].ServerSideEncryptionByDefault.SSEAlgorithm).toBe('AES256');
    const tls = res.AudioBucketPolicy.Properties.PolicyDocument.Statement[0];
    expect(tls).toMatchObject({ Effect: 'Deny', Condition: { Bool: { 'aws:SecureTransport': 'false' } } });
    expect(params.AudioStore.Default).toBe('s3');
    expect(env.AUDIO_BUCKET).toEqual({ Ref: 'AudioBucket' });
    expect(env.PALA_AUDIO_STORE).toEqual({ Ref: 'AudioStore' });
  });

  it('grants S3 only object get and put under audio/, plus listing that one bucket', () => {
    const s3 = statements().filter(({ s }) => actionsOf(s).some((a) => a.startsWith('s3:')));
    const byAction = Object.fromEntries(s3.flatMap(({ s }) => actionsOf(s).map((a) => [a, s.Resource])));
    expect(Object.keys(byAction).sort()).toEqual(['s3:GetObject', 's3:ListBucket', 's3:PutObject']);
    expect(byAction['s3:GetObject']).toEqual({ 'Fn::Sub': '${AudioBucket.Arn}/audio/*' });
    expect(byAction['s3:PutObject']).toEqual({ 'Fn::Sub': '${AudioBucket.Arn}/audio/*' });
    expect(byAction['s3:ListBucket']).toEqual({ 'Fn::GetAtt': ['AudioBucket', 'Arn'] });
  });

  it('logs to groups with a retention, and the access log carries no headers or bodies', () => {
    expect(fn.LoggingConfig.LogGroup).toEqual({ Ref: 'ApiFnLogs' });
    for (const id of ['ApiFnLogs', 'ApiAccessLogs']) expect(res[id].Properties.RetentionInDays).toEqual({ Ref: 'LogRetentionDays' });
    const format: string = res.Api.Properties.AccessLogSettings.Format;
    expect(format).not.toMatch(/header|requestBody|querystring|authorizer/i);
  });

  it('alarms on logged errors, failed invocations, and (live sensor) a schedule that stopped running', () => {
    expect(res.ErrorLogMetric.Properties.FilterPattern).toBe('{ $.level = "error" }');
    expect(res.ScheduledRunMetric.Properties.FilterPattern).toBe('{ $.msg = "scheduled prediction ran" }');
    expect(readFileSync('services/api/src/lambda.ts', 'utf8')).toContain("log.info('scheduled prediction ran')");
    expect(res.FunctionErrorAlarm.Properties.MetricName).toBe('Errors');
    // The heartbeat period must hold at least two runs at the longest allowed interval.
    expect(res.ScheduleHeartbeatAlarm.Properties.Period).toBeGreaterThanOrEqual(2 * params.PredictionIntervalMinutes.MaxValue * 60);
    expect(res.ScheduleHeartbeatAlarm).toMatchObject({ Condition: 'LiveSensor', Properties: { TreatMissingData: 'breaching', ComparisonOperator: 'LessThanThreshold' } });
  });
});

