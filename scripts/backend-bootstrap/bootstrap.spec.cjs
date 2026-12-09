'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const {
  config, trustPolicy, deploymentPolicy, validateSessionTable, validatePasswordHash,
} = require('./bootstrap.cjs');

test('OIDC trusts only the named repository production environment and STS audience', () => {
  const statements = trustPolicy().Statement;
  assert.equal(statements.length, 1);
  assert.deepEqual(statements[0].Condition, { StringEquals: {
    'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
    'token.actions.githubusercontent.com:sub': 'repo:beffjarker/Jouster:environment:backend-prod',
  } });
  assert.equal(statements[0].Action, 'sts:AssumeRoleWithWebIdentity');
  assert.equal(statements[0].Principal.Federated,
    `arn:aws:iam::${config.account}:oidc-provider/token.actions.githubusercontent.com`);
});

test('state writes cannot reach any other state or delete the production state', () => {
  const statements = deploymentPolicy().Statement;
  const writes = statements.filter((statement) => statement.Action.includes('s3:PutObject'));
  assert.deepEqual(writes.flatMap((statement) => statement.Resource), [
    'arn:aws:s3:::jouster-terraform-state/backend-api/prod/terraform.tfstate',
    'arn:aws:s3:::jouster-terraform-state/backend-api/prod/terraform.tfstate.tflock',
  ]);
  const deletes = statements.filter((statement) => statement.Action.includes('s3:DeleteObject'));
  assert.deepEqual(deletes.map((statement) => statement.Resource),
    ['arn:aws:s3:::jouster-terraform-state/backend-api/prod/terraform.tfstate.tflock']);
});

test('deployment principal cannot read runtime secrets or production application data directly', () => {
  const actions = deploymentPolicy().Statement.flatMap((statement) => statement.Action);
  assert.ok(actions.every((action) => !action.startsWith('secretsmanager:') && !action.startsWith('dynamodb:')));
  const wildcards = deploymentPolicy().Statement.filter((statement) => statement.Resource === '*');
  assert.deepEqual(wildcards.map((statement) => statement.Sid),
    ['DescribeLogGroups', 'ApiGatewayLogDelivery', 'CallerIdentity']);
  assert.ok(actions.every((action) => !action.includes('*')));
  assert.ok(JSON.stringify(deploymentPolicy()).length < 10240);
});

test('PassRole and managed policy attachment are limited to the two Terraform roles and services', () => {
  const statements = deploymentPolicy().Statement;
  const pass = statements.filter((statement) => statement.Action.includes('iam:PassRole'));
  assert.equal(pass.length, 2);
  assert.deepEqual(pass.map((statement) => statement.Condition.StringEquals['iam:PassedToService']),
    ['lambda.amazonaws.com', 'codedeploy.amazonaws.com']);
  for (const statement of pass) assert.ok(!statement.Resource.includes('*'));
  const attachments = statements.filter((statement) => statement.Action.includes('iam:AttachRolePolicy'));
  assert.equal(attachments.length, 2);
  for (const statement of attachments) assert.ok(statement.Condition.ArnEquals['iam:PolicyARN']);
});

test('API mutations require production tags; DNS changes are limited to the API A record', () => {
  const statements = deploymentPolicy().Statement;
  const api = statements.find((statement) => statement.Sid === 'TaggedHttpApi');
  assert.equal(api.Condition.StringEquals['aws:ResourceTag/Environment'], 'prod');
  assert.equal(api.Condition.StringEquals['aws:ResourceTag/Component'], 'backend-api');
  const apiTags = statements.find((statement) => statement.Sid === 'TaggedApiTags');
  assert.ok(apiTags.Action.includes('apigateway:PUT'));
  assert.equal(apiTags.Resource,
    'arn:aws:apigateway:us-west-2::/tags/arn%3Aaws%3Aapigateway%3Aus-west-2%3A%3A%2Fv2%2Fapis%2F*');
  const stage = statements.find((statement) => statement.Sid === 'TaggedApiStage');
  assert.deepEqual(stage.Action, ['apigateway:TagResource']);
  assert.deepEqual(stage.Resource, [
    'arn:aws:apigateway:us-west-2::/apis/*/stages',
    'arn:aws:apigateway:us-west-2::/apis/*/stages/*',
  ]);
  assert.deepEqual(stage.Condition.StringEquals, {
    'aws:RequestTag/Project': 'Jouster',
    'aws:RequestTag/Environment': 'prod',
    'aws:RequestTag/Component': 'backend-api',
  });
  const logDelivery = statements.find((statement) => statement.Sid === 'ApiGatewayLogDelivery');
  assert.deepEqual(logDelivery.Action, [
    'logs:CreateLogDelivery',
    'logs:PutResourcePolicy',
    'logs:UpdateLogDelivery',
    'logs:DeleteLogDelivery',
    'logs:DescribeResourcePolicies',
    'logs:GetLogDelivery',
    'logs:ListLogDeliveries',
  ]);
  assert.equal(logDelivery.Resource, '*');
  assert.equal(logDelivery.Condition, undefined);
  const domain = statements.find((statement) => statement.Sid === 'ProductionDomain');
  assert.ok(domain.Resource.includes(
    'arn:aws:apigateway:us-west-2::/tags/arn%3Aaws%3Aapigateway%3Aus-west-2%3A%3A%2Fdomainnames%2Fapi.jouster.org',
  ));
  const dns = statements.find((statement) => statement.Sid === 'ApiDnsRecord');
  assert.deepEqual(dns.Condition['ForAllValues:StringEquals'], {
    'route53:ChangeResourceRecordSetsNormalizedRecordNames': ['api.jouster.org'],
    'route53:ChangeResourceRecordSetsRecordTypes': ['A'],
  });
});

test('session schema accepts only an id string hash key, never a sort key or wrong type', () => {
  const schema = {
    KeySchema: [{ AttributeName: 'id', KeyType: 'HASH' }],
    AttributeDefinitions: [{ AttributeName: 'id', AttributeType: 'S' }],
  };
  assert.doesNotThrow(() => validateSessionTable(schema));
  assert.throws(() => validateSessionTable({ ...schema, KeySchema: [
    ...schema.KeySchema, { AttributeName: 'date', KeyType: 'RANGE' },
  ] }), /incompatible/);
  assert.throws(() => validateSessionTable({ ...schema, AttributeDefinitions: [
    { AttributeName: 'id', AttributeType: 'N' },
  ] }), /incompatible/);
});

test('missing or malformed login hash is rejected without echoing its contents', () => {
  for (const value of [undefined, '', 'not-a-password-hash', '$2b$12$short']) {
    assert.throws(() => validatePasswordHash(value), {
      message: 'Supply the existing LIFE_MAP_PASSWORD_HASH as a bcrypt hash; no resources changed',
    });
  }
  assert.doesNotThrow(() => validatePasswordHash(`$2b$12$${'a'.repeat(53)}`));
});
