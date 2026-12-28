import { Handler } from 'aws-lambda';
import { createHash, randomBytes, randomInt, randomUUID } from 'crypto';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand
} from '@aws-sdk/lib-dynamodb';
import { SESClient, SendEmailCommand } from '@aws-sdk/client-ses';

const region = process.env.AWS_REGION ?? 'us-west-2';
const client = new DynamoDBClient({ region });
const docClient = DynamoDBDocumentClient.from(client);
const ses = new SESClient({ region });
const REGISTRIES_TABLE = 'Registries';
const ITEMS_TABLE = 'RegistryItems';
const ACCESS_TABLE = 'RegistryAccess';
const EMAIL_FROM = process.env.REGISTRY_EMAIL_FROM ?? 'no-reply@familylistapp.com';
const APP_BASE_URL = (process.env.APP_BASE_URL ?? 'https://familylistapp.com').replace(/\/+$/, '');
const CODE_LIFETIME_SECONDS = 10 * 60;
const SESSION_LIFETIME_SECONDS = 7 * 24 * 60 * 60;
const MAX_CODE_ATTEMPTS = 5;
const CODE_RESEND_SECONDS = 60;

const response = (statusCode: number, body: unknown) => ({
  statusCode,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body)
});
const error = (statusCode: number, message: string) => response(statusCode, { error: message });
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const normalizeEmail = (email: unknown) => String(email ?? '').trim().toLowerCase();
const validEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254;
const parseBody = (event: any) => {
  try {
    return event.body ? JSON.parse(event.body) : {};
  } catch {
    return null;
  }
};

export const handler: Handler = async (event: any) => {
  const method = event.requestContext?.http?.method ?? event.httpMethod ?? '';
  const proxyPath = String(event.pathParameters?.proxy ?? '').split('/').filter(Boolean);

  if (event.routeKey?.includes('/registries') || (!proxyPath.length && event.rawPath?.endsWith('/registries'))) {
    return handleOwnerRequest(method, event, parseBody(event));
  }

  if (proxyPath.length >= 2) {
    return handlePublicRequest(method, proxyPath, event, parseBody(event));
  }

  return error(404, 'Not found');
};

async function handleOwnerRequest(method: string, event: any, body: any) {
  const ownerUserId = event.requestContext?.authorizer?.jwt?.claims?.sub;
  if (!ownerUserId) return error(401, 'Sign in to manage registries.');
  if (body === null) return error(400, 'Invalid request body.');

  if (method === 'GET') {
    try {
      const result = await docClient.send(new QueryCommand({
        TableName: REGISTRIES_TABLE,
        IndexName: 'ownerUserIdIndex',
        KeyConditionExpression: 'ownerUserId = :ownerUserId',
        ExpressionAttributeValues: { ':ownerUserId': ownerUserId }
      }));
      return response(200, result.Items ?? []);
    } catch (e) {
      console.error('Unable to get registries', e);
      return error(500, 'Unable to load registries.');
    }
  }

  if (method !== 'POST') return error(405, 'Method not allowed.');

  const title = String(body.title ?? '').trim();
  const items = Array.isArray(body.items) ? body.items : [];
  const inviteEmails = Array.isArray(body.inviteEmails)
    ? [...new Set(body.inviteEmails.map(normalizeEmail).filter(validEmail))]
    : [];

  if (!title || title.length > 120) return error(400, 'Enter a registry name of 1–120 characters.');
  if (!items.length || items.length > 100) return error(400, 'Add between 1 and 100 registry items.');
  if (!inviteEmails.length) {
    return error(400, 'Enter at least one valid email address to share the registry.');
  }

  const cleanItems = items.map((item: any) => ({
    name: String(item?.name ?? '').trim().slice(0, 100),
    cost: String(item?.cost ?? '').trim().slice(0, 30),
    url: String(item?.url ?? '').trim().slice(0, 500),
    comments: String(item?.comments ?? '').trim().slice(0, 255)
  }));
  if (cleanItems.some((item: any) => !item.name)) return error(400, 'Every item needs a name.');

  const registryId = randomUUID();
  const registry = {
    registryId,
    ownerUserId,
    ownerName: String(
      event.requestContext?.authorizer?.jwt?.claims?.['cognito:username'] ??
      event.requestContext?.authorizer?.jwt?.claims?.username ?? 'A Family List user'
    ).slice(0, 100),
    title,
    createdAt: new Date().toISOString()
  };

  try {
    await docClient.send(new PutCommand({ TableName: REGISTRIES_TABLE, Item: registry }));
    for (const item of cleanItems) {
      await docClient.send(new PutCommand({
        TableName: ITEMS_TABLE,
        Item: { registryId, itemId: randomUUID(), ...item, claimed: false }
      }));
    }
  } catch (e) {
    console.error('Unable to create registry', e);
    return error(500, 'Unable to create registry.');
  }

  const shareUrl = `${APP_BASE_URL}/registry/${registryId}`;
  const inviteResults = await Promise.all(inviteEmails.map(async (email: string) => {
    try {
      await ses.send(new SendEmailCommand({
        Source: EMAIL_FROM,
        Destination: { ToAddresses: [email] },
        Message: {
          Subject: { Data: `${title} - registry invitation` },
          Body: {
            Text: { Data: `${registry.ownerName} shared the registry “${title}” with you. Open the link and verify your email to view and claim items:\n\n${shareUrl}` }
          }
        }
      }));
      return true;
    } catch (e) {
      console.error('Unable to send registry invitation', e);
      return false;
    }
  }));

  return response(201, {
    ...registry,
    shareUrl,
    invitedCount: inviteResults.filter(Boolean).length,
    failedInviteCount: inviteResults.filter((sent: boolean) => !sent).length
  });
}

async function handlePublicRequest(method: string, path: string[], event: any, body: any) {
  const [registryId, action] = path;
  if (body === null) return error(400, 'Invalid request body.');

  if (method === 'POST' && action === 'request-code') return requestCode(registryId, body);
  if (method === 'POST' && action === 'verify-code') return verifyCode(registryId, body);

  const email = await validateSession(registryId, event.headers ?? {});
  if (!email) return error(401, 'Enter your email and verify the access code first.');

  if (method === 'GET' && action === 'list') return getPublicRegistry(registryId, email);
  if (method === 'POST' && action === 'claim') return claimItem(registryId, email, body);
  if (method === 'DELETE' && action === 'claim') return unclaimItem(registryId, email, body);
  return error(404, 'Not found');
}

async function getRegistry(registryId: string) {
  const result = await docClient.send(new GetCommand({
    TableName: REGISTRIES_TABLE,
    Key: { registryId }
  }));
  return result.Item;
}

async function requestCode(registryId: string, body: any) {
  const email = normalizeEmail(body.email);
  if (!validEmail(email)) return error(400, 'Enter a valid email address.');

  try {
    const registry = await getRegistry(registryId);
    if (!registry) return error(404, 'Registry not found.');

    const accessId = `CODE#${registryId}#${hash(email)}`;
    const existing = await docClient.send(new GetCommand({ TableName: ACCESS_TABLE, Key: { accessId } }));
    const now = Math.floor(Date.now() / 1000);
    if (existing.Item?.expiresAt > now && existing.Item?.sentAt > now - CODE_RESEND_SECONDS) {
      return error(429, 'Please wait a minute before requesting another code.');
    }

    const code = String(randomInt(100000, 1000000));
    const salt = randomBytes(16).toString('hex');
    await docClient.send(new PutCommand({
      TableName: ACCESS_TABLE,
      Item: {
        accessId,
        registryId,
        email,
        codeHash: hash(`${salt}:${code}`),
        salt,
        attempts: 0,
        sentAt: now,
        expiresAt: now + CODE_LIFETIME_SECONDS
      }
    }));

    try {
      await ses.send(new SendEmailCommand({
        Source: EMAIL_FROM,
        Destination: { ToAddresses: [email] },
        Message: {
          Subject: { Data: `Your access code for ${registry.title}` },
          Body: { Text: { Data: `Your verification code is ${code}. It expires in 10 minutes.` } }
        }
      }));
    } catch (e) {
      console.error('Unable to send registry verification email', e);
      await docClient.send(new DeleteCommand({ TableName: ACCESS_TABLE, Key: { accessId } }));
      return error(502, 'Unable to send the verification email. Please try again later.');
    }

    return response(200, { message: 'A verification code has been emailed to you.' });
  } catch (e) {
    console.error('Unable to request registry code', e);
    return error(500, 'Unable to send a verification code.');
  }
}

async function verifyCode(registryId: string, body: any) {
  const email = normalizeEmail(body.email);
  const code = String(body.code ?? '').trim();
  if (!validEmail(email) || !/^\d{6}$/.test(code)) return error(400, 'Enter your email and six-digit code.');

  const accessId = `CODE#${registryId}#${hash(email)}`;
  const now = Math.floor(Date.now() / 1000);
  try {
    const result = await docClient.send(new GetCommand({ TableName: ACCESS_TABLE, Key: { accessId } }));
    const record = result.Item;
    if (!record || record.expiresAt <= now) return error(400, 'That code has expired. Request a new one.');
    if (record.attempts >= MAX_CODE_ATTEMPTS) return error(429, 'Too many attempts. Request a new code.');

    if (hash(`${record.salt}:${code}`) !== record.codeHash) {
      await docClient.send(new UpdateCommand({
        TableName: ACCESS_TABLE,
        Key: { accessId },
        UpdateExpression: 'SET attempts = attempts + :one',
        ConditionExpression: 'expiresAt > :now AND attempts < :maxAttempts',
        ExpressionAttributeValues: { ':one': 1, ':now': now, ':maxAttempts': MAX_CODE_ATTEMPTS }
      }));
      return error(400, 'That code is not valid.');
    }

    await docClient.send(new DeleteCommand({
      TableName: ACCESS_TABLE,
      Key: { accessId },
      ConditionExpression: 'codeHash = :codeHash AND expiresAt > :now',
      ExpressionAttributeValues: { ':codeHash': record.codeHash, ':now': now }
    }));

    const accessToken = randomBytes(32).toString('base64url');
    const tokenHash = hash(accessToken);
    await docClient.send(new PutCommand({
      TableName: ACCESS_TABLE,
      Item: {
        accessId: `SESSION#${registryId}#${tokenHash}`,
        registryId,
        email,
        expiresAt: now + SESSION_LIFETIME_SECONDS
      }
    }));
    return response(200, { accessToken, expiresIn: SESSION_LIFETIME_SECONDS });
  } catch (e: any) {
    if (e?.name === 'ConditionalCheckFailedException') return error(429, 'That code is no longer valid. Request a new one.');
    console.error('Unable to verify registry code', e);
    return error(500, 'Unable to verify the code.');
  }
}

async function validateSession(registryId: string, headers: Record<string, string>) {
  const token = headers['x-registry-session'] ?? headers['X-Registry-Session'];
  if (!token || typeof token !== 'string' || token.length > 200) return null;
  try {
    const result = await docClient.send(new GetCommand({
      TableName: ACCESS_TABLE,
      Key: { accessId: `SESSION#${registryId}#${hash(token)}` }
    }));
    const session = result.Item;
    if (!session || session.expiresAt <= Math.floor(Date.now() / 1000)) return null;
    return session.email as string;
  } catch (e) {
    console.error('Unable to validate registry session', e);
    return null;
  }
}

async function getPublicRegistry(registryId: string, visitorEmail: string) {
  try {
    const registry = await getRegistry(registryId);
    if (!registry) return error(404, 'Registry not found.');
    const result = await docClient.send(new QueryCommand({
      TableName: ITEMS_TABLE,
      KeyConditionExpression: 'registryId = :registryId',
      ExpressionAttributeValues: { ':registryId': registryId }
    }));
    const visitorEmailHash = hash(visitorEmail);
    const items = (result.Items ?? []).map(({ claimed, claimedByHash, ...item }: any) => ({
      ...item,
      claimed: Boolean(claimedByHash),
      claimedByVisitor: Boolean(claimedByHash && claimedByHash === visitorEmailHash)
    }));
    return response(200, { registry: { registryId, title: registry.title, ownerName: registry.ownerName }, items });
  } catch (e) {
    console.error('Unable to load public registry', e);
    return error(500, 'Unable to load this registry.');
  }
}

async function claimItem(registryId: string, email: string, body: any) {
  const itemId = String(body.itemId ?? '');
  if (!itemId) return error(400, 'Item is required.');
  try {
    const result = await docClient.send(new UpdateCommand({
      TableName: ITEMS_TABLE,
      Key: { registryId, itemId },
      UpdateExpression: 'SET claimedByHash = :emailHash, claimedAt = :claimedAt',
      ConditionExpression: 'attribute_exists(itemId) AND attribute_not_exists(claimedByHash)',
      ExpressionAttributeValues: { ':emailHash': hash(email), ':claimedAt': new Date().toISOString() },
      ReturnValues: 'ALL_NEW'
    }));
    return response(200, { itemId, claimed: true, claimedAt: result.Attributes?.claimedAt });
  } catch (e: any) {
    if (e?.name === 'ConditionalCheckFailedException') return error(409, 'This item has already been claimed.');
    console.error('Unable to claim registry item', e);
    return error(500, 'Unable to claim this item.');
  }
}

async function unclaimItem(registryId: string, email: string, body: any) {
  const itemId = String(body.itemId ?? '');
  if (!itemId) return error(400, 'Item is required.');
  try {
    await docClient.send(new UpdateCommand({
      TableName: ITEMS_TABLE,
      Key: { registryId, itemId },
      UpdateExpression: 'REMOVE claimedByHash, claimedAt',
      ConditionExpression: 'claimedByHash = :emailHash',
      ExpressionAttributeValues: { ':emailHash': hash(email) }
    }));
    return response(200, { itemId, claimed: false });
  } catch (e: any) {
    if (e?.name === 'ConditionalCheckFailedException') return error(409, 'Only the person who claimed this item can unclaim it.');
    console.error('Unable to unclaim registry item', e);
    return error(500, 'Unable to unclaim this item.');
  }
}
