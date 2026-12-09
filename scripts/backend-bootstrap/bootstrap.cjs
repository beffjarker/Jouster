'use strict';

const { randomBytes } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { isDeepStrictEqual } = require('node:util');

const config = Object.freeze({
  account: '924677642513',
  region: 'us-west-2',
  repository: 'beffjarker/Jouster',
  environment: 'backend-prod',
  functionName: 'jouster-backend-prod',
  roleName: 'jouster-backend-prod-github',
  stateBucket: 'jouster-terraform-state',
  stateKey: 'backend-api/prod/terraform.tfstate',
  imagesBucket: 'jouster-life-map-images-prod',
  sessionsTable: 'jouster-sessions-prod',
  lifeMapTable: 'jouster-life-map-prod',
  secretName: 'jouster/backend/prod/runtime',
  domain: 'api.jouster.org',
  zoneId: 'Z000159514WV2RRYC18A5',
});

/** Build the environment-only GitHub OIDC trust; branch restrictions live on the GitHub environment. */
function trustPolicy(c = config) {
  return {
    Version: '2012-10-17',
    Statement: [{
      Effect: 'Allow',
      Principal: { Federated: `arn:aws:iam::${c.account}:oidc-provider/token.actions.githubusercontent.com` },
      Action: 'sts:AssumeRoleWithWebIdentity',
      Condition: {
        StringEquals: {
          'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
          'token.actions.githubusercontent.com:sub': `repo:${c.repository}:environment:${c.environment}`,
        },
      },
    }],
  };
}

/** Scope deployment access to Terraform's production backend resources, not application data. */
function deploymentPolicy(c = config) {
  const arn = (service, resource) => `arn:aws:${service}:${c.region}:${c.account}:${resource}`;
  const role = (suffix) => `arn:aws:iam::${c.account}:role/${c.functionName}-${suffix}`;
  const api = (path) => `arn:aws:apigateway:${c.region}::${path}`;
  const apiTags = (resource) => {
    const target = `arn:aws:apigateway:${c.region}::${resource}`;
    return api(`/tags/${encodeURIComponent(target)}`);
  };
  const allow = (Sid, Action, Resource, Condition) => ({
    Sid, Effect: 'Allow', Action, Resource, ...(Condition ? { Condition } : {}),
  });
  const taggedApi = { StringEquals: {
    'aws:ResourceTag/Project': 'Jouster',
    'aws:ResourceTag/Environment': 'prod',
    'aws:ResourceTag/Component': 'backend-api',
  } };
  return {
    Version: '2012-10-17',
    Statement: [
      allow('StateBucket', ['s3:GetBucketLocation', 's3:ListBucket'],
        `arn:aws:s3:::${c.stateBucket}`, {
          StringLikeIfExists: { 's3:prefix': [c.stateKey, `${c.stateKey}.tflock`, 'env:/'] },
        }),
      allow('StateObjects', ['s3:GetObject', 's3:PutObject'], [
        `arn:aws:s3:::${c.stateBucket}/${c.stateKey}`,
        `arn:aws:s3:::${c.stateBucket}/${c.stateKey}.tflock`,
      ]),
      allow('StateLockCleanup', ['s3:DeleteObject'], `arn:aws:s3:::${c.stateBucket}/${c.stateKey}.tflock`),
      allow('Lambda', [
        'lambda:CreateFunction', 'lambda:GetFunction', 'lambda:GetFunctionConfiguration',
        'lambda:UpdateFunctionCode', 'lambda:UpdateFunctionConfiguration', 'lambda:DeleteFunction',
        'lambda:PublishVersion', 'lambda:ListVersionsByFunction', 'lambda:CreateAlias', 'lambda:GetAlias',
        'lambda:UpdateAlias', 'lambda:DeleteAlias', 'lambda:ListAliases', 'lambda:AddPermission',
        'lambda:RemovePermission', 'lambda:GetPolicy', 'lambda:ListTags', 'lambda:TagResource',
        'lambda:UntagResource', 'lambda:InvokeFunction', 'lambda:GetFunctionCodeSigningConfig',
        'lambda:GetRuntimeManagementConfig',
      ], [arn('lambda', `function:${c.functionName}`), arn('lambda', `function:${c.functionName}:*`)]),
      allow('TerraformRoles', [
        'iam:CreateRole', 'iam:GetRole', 'iam:UpdateAssumeRolePolicy', 'iam:DeleteRole',
        'iam:TagRole', 'iam:UntagRole', 'iam:ListRoleTags', 'iam:ListRolePolicies',
        'iam:ListAttachedRolePolicies', 'iam:GetRolePolicy',
      ], [role('exec'), role('codedeploy')]),
      allow('ExecutionPolicy', ['iam:PutRolePolicy', 'iam:DeleteRolePolicy'], role('exec')),
      allow('LambdaManagedPolicies', ['iam:AttachRolePolicy', 'iam:DetachRolePolicy'], role('exec'), {
        ArnEquals: { 'iam:PolicyARN': [
          'arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole',
          'arn:aws:iam::aws:policy/AWSXRayDaemonWriteAccess',
        ] },
      }),
      allow('CodeDeployManagedPolicy', ['iam:AttachRolePolicy', 'iam:DetachRolePolicy'], role('codedeploy'), {
        ArnEquals: { 'iam:PolicyARN': 'arn:aws:iam::aws:policy/service-role/AWSCodeDeployRoleForLambda' },
      }),
      allow('PassLambdaRole', ['iam:PassRole'], role('exec'), {
        StringEquals: { 'iam:PassedToService': 'lambda.amazonaws.com' },
      }),
      allow('PassCodeDeployRole', ['iam:PassRole'], role('codedeploy'), {
        StringEquals: { 'iam:PassedToService': 'codedeploy.amazonaws.com' },
      }),
      allow('ApiGatewayServiceRole', ['iam:CreateServiceLinkedRole'],
        `arn:aws:iam::${c.account}:role/aws-service-role/ops.apigateway.amazonaws.com/AWSServiceRoleForAPIGateway`, {
          StringEquals: { 'iam:AWSServiceName': 'ops.apigateway.amazonaws.com' },
        }),
      allow('Logs', [
        'logs:CreateLogGroup', 'logs:DeleteLogGroup', 'logs:PutRetentionPolicy', 'logs:DeleteRetentionPolicy',
        'logs:ListTagsLogGroup', 'logs:TagLogGroup', 'logs:UntagLogGroup', 'logs:ListTagsForResource',
        'logs:TagResource', 'logs:UntagResource',
      ], [
        arn('logs', `log-group:/aws/lambda/${c.functionName}`),
        arn('logs', `log-group:/aws/lambda/${c.functionName}:*`),
        arn('logs', `log-group:/aws/apigateway/${c.functionName}`),
        arn('logs', `log-group:/aws/apigateway/${c.functionName}:*`),
      ]),
      allow('DescribeLogGroups', ['logs:DescribeLogGroups'], '*', {
        StringEquals: { 'aws:RequestedRegion': c.region },
      }),
      allow('ApiGatewayLogDelivery', [
        'logs:CreateLogDelivery', 'logs:PutResourcePolicy', 'logs:UpdateLogDelivery',
        'logs:DeleteLogDelivery', 'logs:DescribeResourcePolicies', 'logs:GetLogDelivery',
        'logs:ListLogDeliveries',
      ], '*'),
      allow('Alarms', [
        'cloudwatch:PutMetricAlarm', 'cloudwatch:DeleteAlarms', 'cloudwatch:DescribeAlarms',
        'cloudwatch:ListTagsForResource', 'cloudwatch:TagResource', 'cloudwatch:UntagResource',
      ], arn('cloudwatch', `alarm:${c.functionName}-*`)),
      allow('CodeDeploy', [
        'codedeploy:CreateApplication', 'codedeploy:GetApplication', 'codedeploy:DeleteApplication',
        'codedeploy:CreateDeploymentGroup', 'codedeploy:GetDeploymentGroup',
        'codedeploy:UpdateDeploymentGroup', 'codedeploy:DeleteDeploymentGroup',
        'codedeploy:CreateDeployment', 'codedeploy:GetDeployment', 'codedeploy:StopDeployment',
        'codedeploy:GetApplicationRevision', 'codedeploy:RegisterApplicationRevision',
        'codedeploy:ListTagsForResource', 'codedeploy:TagResource', 'codedeploy:UntagResource',
      ], [
        arn('codedeploy', `application:${c.functionName}`),
        arn('codedeploy', `deploymentgroup:${c.functionName}/${c.functionName}-dg`),
        arn('codedeploy', 'deploymentconfig:CodeDeployDefault.LambdaCanary10Percent5Minutes'),
      ]),
      allow('DeploymentConfig', ['codedeploy:GetDeploymentConfig'],
        arn('codedeploy', 'deploymentconfig:CodeDeployDefault.LambdaCanary10Percent5Minutes')),
      allow('CreateHttpApi', ['apigateway:POST'], api('/apis'), {
        StringEquals: {
          'apigateway:Request/ApiName': c.functionName,
          'aws:RequestTag/Project': 'Jouster',
          'aws:RequestTag/Environment': 'prod',
          'aws:RequestTag/Component': 'backend-api',
        },
      }),
      allow('TaggedHttpApi', ['apigateway:GET', 'apigateway:POST', 'apigateway:PATCH',
        'apigateway:PUT', 'apigateway:DELETE'], api('/apis/*'), taggedApi),
      allow('TaggedApiTags', ['apigateway:GET', 'apigateway:POST', 'apigateway:PUT', 'apigateway:DELETE'],
        apiTags('/v2/apis/*'), taggedApi),
      allow('TaggedApiStage', ['apigateway:TagResource'], [
        api('/apis/*/stages'), api('/apis/*/stages/*'),
      ], { StringEquals: {
        'aws:RequestTag/Project': 'Jouster',
        'aws:RequestTag/Environment': 'prod',
        'aws:RequestTag/Component': 'backend-api',
      } }),
      allow('CreateDomain', ['apigateway:POST'], api('/domainnames'), {
        StringEquals: {
          'aws:RequestTag/Project': 'Jouster',
          'aws:RequestTag/Environment': 'prod',
          'aws:RequestTag/Component': 'backend-api',
        },
      }),
      allow('ProductionDomain', ['apigateway:GET', 'apigateway:POST', 'apigateway:PATCH',
        'apigateway:PUT', 'apigateway:DELETE', 'apigateway:AddCertificateToDomain',
        'apigateway:RemoveCertificateFromDomain'], [
        api(`/domainnames/${c.domain}`), api(`/domainnames/${c.domain}/*`),
        apiTags(`/domainnames/${c.domain}`),
      ]),
      allow('ApiDnsRecord', ['route53:ChangeResourceRecordSets'], `arn:aws:route53:::hostedzone/${c.zoneId}`, {
        'ForAllValues:StringEquals': {
          'route53:ChangeResourceRecordSetsNormalizedRecordNames': [c.domain],
          'route53:ChangeResourceRecordSetsRecordTypes': ['A'],
        },
      }),
      allow('ReadDnsZone', ['route53:GetHostedZone', 'route53:ListResourceRecordSets'],
        `arn:aws:route53:::hostedzone/${c.zoneId}`),
      allow('DnsChangeStatus', ['route53:GetChange'], 'arn:aws:route53:::change/*'),
      allow('CallerIdentity', ['sts:GetCallerIdentity'], '*'),
    ],
  };
}

/** Refuse an incompatible existing sessions table rather than replacing it. */
function validateSessionTable(table) {
  if (table.KeySchema.length !== 1 || table.KeySchema[0].AttributeName !== 'id' ||
      table.KeySchema[0].KeyType !== 'HASH' ||
      !table.AttributeDefinitions.some((attribute) => attribute.AttributeName === 'id' &&
        attribute.AttributeType === 'S')) {
    throw new Error('Existing sessions table has an incompatible key schema');
  }
}

/** Validate the existing login hash without logging it or creating a replacement password. */
function validatePasswordHash(hash) {
  if (!/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(hash || '')) {
    throw new Error('Supply the existing LIFE_MAP_PASSWORD_HASH as a bcrypt hash; no resources changed');
  }
}

function github(args, input) {
  const result = spawnSync('gh', args, {
    input, encoding: 'utf8', windowsHide: true, maxBuffer: 8 * 1024 * 1024,
  });
  if (result.status !== 0) {
    throw new Error(`GitHub operation failed: ${args.slice(0, 2).join(' ')} (exit ${result.status})`);
  }
  return result.stdout.trim() ? JSON.parse(result.stdout) : {};
}

async function main(mode) {
  if (!['--apply', '--check'].includes(mode)) {
    throw new Error('Usage: node bootstrap.cjs --check | --apply');
  }
  const apply = mode === '--apply';
  if (apply) validatePasswordHash(process.env.LIFE_MAP_PASSWORD_HASH);
  const clients = {};
  const packages = {
    sts: ['@aws-sdk/client-sts', 'STSClient'],
    s3: ['@aws-sdk/client-s3', 'S3Client'],
    dynamodb: ['@aws-sdk/client-dynamodb', 'DynamoDBClient'],
    secrets: ['@aws-sdk/client-secrets-manager', 'SecretsManagerClient'],
    acm: ['@aws-sdk/client-acm', 'ACMClient'],
    dns: ['@aws-sdk/client-route-53', 'Route53Client'],
    iam: ['@aws-sdk/client-iam', 'IAMClient'],
  };
  const aws = async (service, operation, input = {}, region = config.region) => {
    const [moduleName, clientName] = packages[service];
    const sdk = require(moduleName);
    const key = `${service}:${region}`;
    clients[key] ||= new sdk[clientName]({ region, maxAttempts: 5 });
    return clients[key].send(new sdk[`${operation}Command`](input));
  };
  const missing = async (read, errorNames) => {
    try { return await read(); } catch (error) {
      if (errorNames.includes(error.name)) return null;
      throw error;
    }
  };
  const requireExisting = (value, name) => {
    if (!value) throw new Error(`Missing prerequisite: ${name}; run --apply with operator credentials`);
    return value;
  };
  try {
    const identity = await aws('sts', 'GetCallerIdentity');
    if (identity.Account !== config.account) throw new Error('Wrong AWS account; refusing changes');
    await aws('dynamodb', 'DescribeTable', { TableName: config.lifeMapTable });
    const zone = await aws('dns', 'GetHostedZone', { Id: config.zoneId });
    if (zone.HostedZone.Name !== 'jouster.org.' || zone.HostedZone.Config.PrivateZone) {
      throw new Error('Unexpected or private DNS hosted zone');
    }

    for (const [bucket, region] of [[config.stateBucket, 'us-east-1'], [config.imagesBucket, config.region]]) {
      const exists = await missing(() => aws('s3', 'HeadBucket', {
        Bucket: bucket, ExpectedBucketOwner: config.account,
      }, region), ['NotFound', 'NoSuchBucket']);
      if (!exists) {
        requireExisting(apply, bucket);
        await aws('s3', 'CreateBucket', {
          Bucket: bucket,
          ...(region === 'us-east-1' ? {} : { CreateBucketConfiguration: { LocationConstraint: region } }),
        }, region);
      }
      if (apply) {
        await aws('s3', 'PutPublicAccessBlock', { Bucket: bucket, PublicAccessBlockConfiguration: {
          BlockPublicAcls: true, IgnorePublicAcls: true, BlockPublicPolicy: true, RestrictPublicBuckets: true,
        } }, region);
        await aws('s3', 'PutBucketOwnershipControls', { Bucket: bucket,
          OwnershipControls: { Rules: [{ ObjectOwnership: 'BucketOwnerEnforced' }] } }, region);
        await aws('s3', 'PutBucketEncryption', { Bucket: bucket, ServerSideEncryptionConfiguration: {
          Rules: [{ ApplyServerSideEncryptionByDefault: { SSEAlgorithm: 'AES256' } }],
        } }, region);
        await aws('s3', 'PutBucketVersioning', {
          Bucket: bucket, VersioningConfiguration: { Status: 'Enabled' },
        }, region);
        await aws('s3', 'PutBucketPolicy', { Bucket: bucket, Policy: JSON.stringify({
          Version: '2012-10-17',
          Statement: [{ Sid: 'DenyInsecureTransport', Effect: 'Deny', Principal: '*', Action: 's3:*',
            Resource: [`arn:aws:s3:::${bucket}`, `arn:aws:s3:::${bucket}/*`],
            Condition: { Bool: { 'aws:SecureTransport': 'false' } } }],
        }) }, region);
      }
      const block = await aws('s3', 'GetPublicAccessBlock', { Bucket: bucket }, region);
      if (!Object.values(block.PublicAccessBlockConfiguration).every(Boolean)) {
        throw new Error(`Public access block is not fully enabled: ${bucket}`);
      }
      const encryption = await aws('s3', 'GetBucketEncryption', { Bucket: bucket }, region);
      if (encryption.ServerSideEncryptionConfiguration.Rules[0]
        .ApplyServerSideEncryptionByDefault.SSEAlgorithm !== 'AES256') {
        throw new Error(`Unexpected bucket encryption: ${bucket}`);
      }
      const versioning = await aws('s3', 'GetBucketVersioning', { Bucket: bucket }, region);
      if (versioning.Status !== 'Enabled') throw new Error(`Bucket versioning disabled: ${bucket}`);
      const ownership = await aws('s3', 'GetBucketOwnershipControls', { Bucket: bucket }, region);
      if (ownership.OwnershipControls.Rules[0].ObjectOwnership !== 'BucketOwnerEnforced') {
        throw new Error(`Bucket ACLs must be disabled: ${bucket}`);
      }
      const bucketPolicy = JSON.parse((await aws('s3', 'GetBucketPolicy', { Bucket: bucket }, region)).Policy);
      if (!bucketPolicy.Statement.some((statement) => statement.Effect === 'Deny' &&
          statement.Principal === '*' && statement.Action === 's3:*' &&
          statement.Condition?.Bool?.['aws:SecureTransport'] === 'false')) {
        throw new Error(`Bucket must deny insecure transport: ${bucket}`);
      }
    }
    if (apply) {
      await aws('s3', 'PutBucketCors', { Bucket: config.imagesBucket, CORSConfiguration: {
        CORSRules: [{ AllowedOrigins: ['https://jouster.org', 'https://www.jouster.org'],
          AllowedMethods: ['GET', 'HEAD'], MaxAgeSeconds: 300 }],
      } });
    }
    const cors = await aws('s3', 'GetBucketCors', { Bucket: config.imagesBucket });
    if (!isDeepStrictEqual(cors.CORSRules, [{
      AllowedMethods: ['GET', 'HEAD'],
      AllowedOrigins: ['https://jouster.org', 'https://www.jouster.org'],
      MaxAgeSeconds: 300,
    }])) throw new Error('Unexpected image bucket CORS rules');

    let sessions = await missing(() => aws('dynamodb', 'DescribeTable', {
      TableName: config.sessionsTable,
    }), ['ResourceNotFoundException']);
    if (!sessions) {
      requireExisting(apply, config.sessionsTable);
      sessions = await aws('dynamodb', 'CreateTable', {
        TableName: config.sessionsTable, BillingMode: 'PAY_PER_REQUEST',
        KeySchema: [{ AttributeName: 'id', KeyType: 'HASH' }],
        AttributeDefinitions: [{ AttributeName: 'id', AttributeType: 'S' }],
        SSESpecification: { Enabled: true },
        Tags: [{ Key: 'Project', Value: 'Jouster' }, { Key: 'Environment', Value: 'prod' }],
      });
      sessions = { Table: sessions.TableDescription };
      const sdk = require('@aws-sdk/client-dynamodb');
      await sdk.waitUntilTableExists({ client: clients[`dynamodb:${config.region}`], maxWaitTime: 180 },
        { TableName: config.sessionsTable });
    }
    validateSessionTable(sessions.Table);
    let ttl = await aws('dynamodb', 'DescribeTimeToLive', { TableName: config.sessionsTable });
    if (ttl.TimeToLiveDescription.TimeToLiveStatus === 'DISABLED' && apply) {
      await aws('dynamodb', 'UpdateTimeToLive', { TableName: config.sessionsTable,
        TimeToLiveSpecification: { Enabled: true, AttributeName: 'expires' } });
      ttl = await aws('dynamodb', 'DescribeTimeToLive', { TableName: config.sessionsTable });
    }
    if (!['ENABLED', 'ENABLING'].includes(ttl.TimeToLiveDescription.TimeToLiveStatus) ||
        ttl.TimeToLiveDescription.AttributeName !== 'expires') {
      throw new Error('Sessions TTL must be enabled on expires');
    }

    let secret = await missing(() => aws('secrets', 'DescribeSecret', {
      SecretId: config.secretName,
    }), ['ResourceNotFoundException']);
    if (!secret) {
      requireExisting(apply, config.secretName);
      secret = await aws('secrets', 'CreateSecret', {
        Name: config.secretName,
        Description: 'Production backend session signing and existing life-map login hash',
        SecretString: JSON.stringify({
          SESSION_SECRET: randomBytes(48).toString('base64url'),
          LIFE_MAP_PASSWORD_HASH: process.env.LIFE_MAP_PASSWORD_HASH,
        }),
        Tags: [{ Key: 'Project', Value: 'Jouster' }, { Key: 'Environment', Value: 'prod' }],
      });
    }
    const stored = JSON.parse((await aws('secrets', 'GetSecretValue', { SecretId: secret.ARN })).SecretString);
    validatePasswordHash(stored.LIFE_MAP_PASSWORD_HASH);
    if (typeof stored.SESSION_SECRET !== 'string' || stored.SESSION_SECRET.length < 32) {
      throw new Error('Existing runtime secret lacks a strong SESSION_SECRET; refusing automatic rotation');
    }
    if (process.env.LIFE_MAP_PASSWORD_HASH &&
        stored.LIFE_MAP_PASSWORD_HASH !== process.env.LIFE_MAP_PASSWORD_HASH) {
      throw new Error('Existing runtime secret differs from supplied login hash; refusing rotation');
    }

    const certificates = [];
    for await (const page of require('@aws-sdk/client-acm').paginateListCertificates({
      client: clients[`acm:${config.region}`] ||= new (require('@aws-sdk/client-acm').ACMClient)({
        region: config.region, maxAttempts: 5,
      }),
    }, {})) {
      certificates.push(...(page.CertificateSummaryList || []));
    }
    let certArn = certificates.find((cert) => cert.DomainName === config.domain &&
      ['ISSUED', 'PENDING_VALIDATION'].includes(cert.Status))?.CertificateArn;
    if (!certArn) {
      requireExisting(apply, 'regional ACM certificate');
      certArn = (await aws('acm', 'RequestCertificate', {
        DomainName: config.domain, ValidationMethod: 'DNS', IdempotencyToken: 'jousterbackendprod',
        Tags: [{ Key: 'Project', Value: 'Jouster' }, { Key: 'Environment', Value: 'prod' }],
      })).CertificateArn;
    }
    let certificate;
    for (let attempt = 0; attempt < 30; attempt++) {
      certificate = (await aws('acm', 'DescribeCertificate', { CertificateArn: certArn })).Certificate;
      if (certificate.DomainValidationOptions?.[0]?.ResourceRecord) break;
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
    if (apply && certificate.Status !== 'ISSUED') {
      const record = certificate.DomainValidationOptions?.[0]?.ResourceRecord;
      if (!record || !record.Name.endsWith(`.${config.domain}.`) || record.Type !== 'CNAME') {
        throw new Error('Unexpected ACM validation record; refusing DNS changes');
      }
      const current = await aws('dns', 'ListResourceRecordSets', { HostedZoneId: config.zoneId,
        StartRecordName: record.Name, StartRecordType: 'CNAME', MaxItems: 1 });
      const existing = current.ResourceRecordSets.find((entry) => entry.Name === record.Name);
      if (existing && (existing.Type !== 'CNAME' || existing.ResourceRecords?.length !== 1 ||
          existing.ResourceRecords[0].Value !== record.Value)) {
        throw new Error('ACM validation record conflicts with existing DNS; refusing overwrite');
      }
      if (!existing) {
        await aws('dns', 'ChangeResourceRecordSets', { HostedZoneId: config.zoneId, ChangeBatch: {
          Changes: [{ Action: 'CREATE', ResourceRecordSet: { Name: record.Name, Type: record.Type,
            TTL: 300, ResourceRecords: [{ Value: record.Value }] } }],
        } });
      }
      await require('@aws-sdk/client-acm').waitUntilCertificateValidated({
        client: clients[`acm:${config.region}`], maxWaitTime: 600, minDelay: 10, maxDelay: 20,
      }, { CertificateArn: certArn });
      certificate = (await aws('acm', 'DescribeCertificate', { CertificateArn: certArn })).Certificate;
    }
    if (certificate.Status !== 'ISSUED') throw new Error('ACM certificate is not ISSUED');

    const repoPath = `repos/${config.repository}`;
    if (apply) {
      github(['api', '--method', 'PUT', `${repoPath}/environments/${config.environment}`, '--input', '-'],
        JSON.stringify({ deployment_branch_policy: { protected_branches: false, custom_branch_policies: true } }));
      const rulesPath = `${repoPath}/environments/${config.environment}/deployment-branch-policies`;
      const rules = github(['api', rulesPath]);
      if (rules.branch_policies.some((rule) => rule.name !== 'main' || rule.type !== 'branch')) {
        throw new Error('Unexpected existing environment branch policies; review manually');
      }
      if (!rules.branch_policies.length) {
        github(['api', '--method', 'POST', rulesPath, '--input', '-'], JSON.stringify({ name: 'main', type: 'branch' }));
      }
      const role = await missing(() => aws('iam', 'GetRole', { RoleName: config.roleName }), ['NoSuchEntityException']);
      if (!role) {
        await aws('iam', 'CreateRole', { RoleName: config.roleName,
          AssumeRolePolicyDocument: JSON.stringify(trustPolicy()), MaxSessionDuration: 3600,
          Description: 'GitHub backend-prod environment production Terraform and CodeDeploy' });
      } else {
        await aws('iam', 'UpdateAssumeRolePolicy', { RoleName: config.roleName,
          PolicyDocument: JSON.stringify(trustPolicy()) });
      }
      await aws('iam', 'PutRolePolicy', { RoleName: config.roleName, PolicyName: 'backend-production-deployment',
        PolicyDocument: JSON.stringify(deploymentPolicy()) });
      const secrets = {
        AWS_BACKEND_DEPLOY_ROLE_ARN: `arn:aws:iam::${config.account}:role/${config.roleName}`,
        PROD_ACM_CERT_ARN: certArn,
        JOUSTER_ROUTE53_ZONE_ID: config.zoneId,
        PROD_SECRET_ARNS: JSON.stringify([secret.ARN]),
      };
      for (const [name, value] of Object.entries(secrets)) {
        github(['secret', 'set', name, '--repo', config.repository], value);
      }
      github(['variable', 'set', 'PROD_IMAGES_BUCKET', '--repo', config.repository], config.imagesBucket);
    }
    const environment = github(['api', `${repoPath}/environments/${config.environment}`]);
    const rules = github(['api',
      `${repoPath}/environments/${config.environment}/deployment-branch-policies`]);
    if (!environment.deployment_branch_policy?.custom_branch_policies ||
        rules.branch_policies.length !== 1 || rules.branch_policies[0].name !== 'main' ||
        rules.branch_policies[0].type !== 'branch') {
      throw new Error('GitHub environment must allow only the main branch (not tags)');
    }
    const role = await aws('iam', 'GetRole', { RoleName: config.roleName });
    if (!isDeepStrictEqual(JSON.parse(decodeURIComponent(role.Role.AssumeRolePolicyDocument)),
      trustPolicy())) throw new Error('Unexpected OIDC trust');
    const policy = await aws('iam', 'GetRolePolicy', {
      RoleName: config.roleName, PolicyName: 'backend-production-deployment',
    });
    if (!isDeepStrictEqual(JSON.parse(decodeURIComponent(policy.PolicyDocument)),
      deploymentPolicy())) throw new Error('Unexpected deployment policy');
    const attached = await aws('iam', 'ListAttachedRolePolicies', { RoleName: config.roleName });
    const inline = await aws('iam', 'ListRolePolicies', { RoleName: config.roleName });
    if (attached.AttachedPolicies.length || inline.PolicyNames.length !== 1 ||
        inline.PolicyNames[0] !== 'backend-production-deployment') {
      throw new Error('Deployment role has unexpected additional policies');
    }
    const names = github(['secret', 'list', '--repo', config.repository, '--json', 'name']).map((item) => item.name);
    for (const name of ['AWS_BACKEND_DEPLOY_ROLE_ARN', 'PROD_ACM_CERT_ARN',
      'JOUSTER_ROUTE53_ZONE_ID', 'PROD_SECRET_ARNS']) {
      if (!names.includes(name)) throw new Error(`Missing GitHub secret: ${name}`);
    }
    const variables = github(['variable', 'list', '--repo', config.repository, '--json', 'name,value']);
    if (!variables.some((item) => item.name === 'PROD_IMAGES_BUCKET' && item.value === config.imagesBucket)) {
      throw new Error('Missing or incorrect PROD_IMAGES_BUCKET repository variable');
    }
    process.stdout.write(`${JSON.stringify({
      account: identity.Account, region: config.region, certificateArn: certArn,
      certificateStatus: certificate.Status, runtimeSecretArn: secret.ARN,
      deploymentRoleArn: role.Role.Arn, stateBucket: config.stateBucket,
      imagesBucket: config.imagesBucket, sessionsTable: config.sessionsTable,
      environment: config.environment, allowedBranch: 'main',
      note: 'Prerequisites only; no Lambda/API/application deployment performed',
    }, null, 2)}\n`);
  } finally {
    for (const client of Object.values(clients)) client.destroy();
  }
}

module.exports = { config, trustPolicy, deploymentPolicy, validateSessionTable, validatePasswordHash };
if (require.main === module) {
  main(process.argv[2]).catch((error) => {
    // SDK error messages can include request parameters; do not print secret-bearing inputs.
    process.stderr.write(`Bootstrap stopped: ${error.$metadata ? error.name : error.message}\n`);
    process.exitCode = 1;
  });
}
