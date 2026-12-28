import { Handler } from 'aws-lambda';
import { createHash, randomBytes, randomInt, randomUUID } from 'crypto';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  BatchWriteCommand,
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
const INVITES_TABLE = 'RegistryInvites';
const INVITE_TOKENS_TABLE = 'RegistryInviteTokens';
const ACCESS_TABLE = 'RegistryAccess';
const EMAIL_FROM = process.env.REGISTRY_EMAIL_FROM ?? 'no-reply@familylistapp.com';
const APP_BASE_URL = (process.env.APP_BASE_URL ?? 'https://familylistapp.com').replace(/\/+$/, '');
const CODE_LIFETIME_SECONDS = 10 * 60;
const SESSION_LIFETIME_SECONDS = 7 * 24 * 60 * 60;
const MAX_CODE_ATTEMPTS = 5;
const CODE_RESEND_SECONDS = 60;
const INVITE_TOKEN_LIFETIME_SECONDS = 90 * 24 * 60 * 60;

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
  const requestPath = String(event.rawPath ?? event.path ?? event.requestContext?.http?.path ?? '').split('?')[0];
  const routeKey = String(event.routeKey ?? '');
  const proxyParam = event.pathParameters?.proxy ?? event.pathParameters?.['proxy+'];
  const rawProxyPath = proxyParam
    ? String(proxyParam)
    : requestPath.includes('/registry/')
      ? requestPath.slice(requestPath.indexOf('/registry/') + '/registry/'.length)
      : '';
  const proxyPath = rawProxyPath.split('/').filter(Boolean);
  const ownerProxyPath = proxyParam
    ? String(proxyParam)
    : requestPath.includes('/registries/')
      ? requestPath.slice(requestPath.indexOf('/registries/') + '/registries/'.length)
      : '';
  const ownerPath = ownerProxyPath.split('/').filter(Boolean);
  const isOwnerRequest = routeKey.includes('/registries') ||
    String(event.resource ?? '').includes('/registries') ||
    requestPath.includes('/registries');

  if (isOwnerRequest) return handleOwnerRequest(method, event, parseBody(event), ownerPath);
  if (proxyPath.length >= 2) return handlePublicRequest(method, proxyPath, event, parseBody(event));

  return error(404, 'Not found');
};

async function handleOwnerRequest(method: string, event: any, body: any, path: string[]) {
  const claims = event.requestContext?.authorizer?.jwt?.claims ?? event.requestContext?.authorizer?.claims ?? {};
  const ownerUserId = claims.sub;
  if (!ownerUserId) return error(401, 'Sign in to manage registries.');
  if (body === null) return error(400, 'Invalid request body.');

  if (method === 'GET' && path.length === 0) {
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

  if (method === 'GET' && path.length === 1) return getManageableRegistry(path[0], ownerUserId);
  if (method === 'PUT' && path.length === 1) return updateOwnerRegistry(path[0], ownerUserId, body);
  if (method === 'POST' && path.length === 2 && path[1] === 'items') {
    return saveRegistryItem(path[0], ownerUserId, body);
  }
  if (method === 'POST' && path.length === 2 && path[1] === 'editors') {
    return addOwnerEditors(path[0], ownerUserId, body);
  }
  if (method === 'DELETE' && path.length === 2 && path[1] === 'editors') {
    return removeOwnerEditor(path[0], ownerUserId, body);
  }
  if (method === 'POST' && path.length === 2 && path[1] === 'invitations') {
    return addOwnerInvitations(path[0], ownerUserId, body);
  }
  if (method === 'DELETE' && path.length === 2 && path[1] === 'invitations') {
    return removeOwnerInvitation(path[0], ownerUserId, body);
  }
  if (method === 'DELETE' && path.length === 3 && path[1] === 'items') {
    return deleteRegistryItem(path[0], path[2], ownerUserId);
  }
  if (method !== 'POST' || path.length !== 0) return error(404, 'Not found');

  const title = String(body.title ?? '').trim();
  const items = Array.isArray(body.items) ? body.items : [];
  const inviteEmails: string[] = Array.isArray(body.inviteEmails)
    ? [...new Set<string>((body.inviteEmails as unknown[]).map(normalizeEmail).filter((email: string) => validEmail(email)))]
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
  const invitations = inviteEmails.map((email) => ({
    email,
    emailHash: hash(email),
    inviteToken: randomBytes(32).toString('base64url')
  }));
  const registry = {
    registryId,
    ownerUserId,
    ownerName: String(claims['cognito:username'] ?? claims.username ?? 'A Family List user').slice(0, 100),
    title,
    editorUserIds: [] as string[],
    createdAt: new Date().toISOString()
  };

  try {
    await docClient.send(new PutCommand({ TableName: REGISTRIES_TABLE, Item: registry }));
    await persistInvites(registryId, invitations);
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
  const inviteResults = await sendInvitationEmails(registryId, registry.title, registry.ownerName, invitations);

  return response(201, {
    ...registry,
    shareUrl,
    invitedCount: inviteResults.filter(Boolean).length,
    failedInviteCount: inviteResults.filter((sent: boolean) => !sent).length
  });
}

async function addOwnerInvitations(registryId: string, ownerUserId: string, body: any) {
  const registry = await getOwnedRegistry(registryId, ownerUserId).catch((e: unknown): undefined => {
    console.error('Unable to verify registry owner', e);
    return undefined;
  });
  if (!registry) return error(404, 'Registry not found.');

  const emails: string[] = Array.isArray(body.emails)
    ? [...new Set<string>((body.emails as unknown[]).map(normalizeEmail).filter((email: string) => validEmail(email)))]
    : [];
  if (!emails.length) return error(400, 'Enter at least one valid email address.');

  const invitations = emails.map((email) => ({
    email,
    emailHash: hash(email),
    inviteToken: randomBytes(32).toString('base64url')
  }));
  try {
    await persistInvites(registryId, invitations);
  } catch (e) {
    console.error('Unable to save registry invitations', e);
    return error(500, 'Unable to save the invited email addresses.');
  }

  const results = await sendInvitationEmails(registryId, registry.title, registry.ownerName, invitations);
  return response(200, {
    invitedEmails: emails,
    invitedCount: results.filter(Boolean).length,
    failedInviteCount: results.filter((sent: boolean) => !sent).length
  });
}

async function removeOwnerInvitation(registryId: string, ownerUserId: string, body: any) {
  const registry = await getOwnedRegistry(registryId, ownerUserId).catch((e: unknown): undefined => {
    console.error('Unable to verify registry owner', e);
    return undefined;
  });
  if (!registry) return error(404, 'Registry not found.');

  const email = normalizeEmail(body.email);
  if (!validEmail(email)) return error(400, 'Enter a valid email address.');
  const emailHash = hash(email);
  try {
    await docClient.send(new DeleteCommand({
      TableName: INVITES_TABLE,
      Key: { registryId, emailHash },
      ConditionExpression: 'attribute_exists(emailHash)'
    }));
    return response(200, { email, removed: true });
  } catch (e: any) {
    if (e?.name === 'ConditionalCheckFailedException') return error(404, 'That email is not on the invitation list.');
    console.error('Unable to remove registry invitation', e);
    return error(500, 'Unable to remove the invited email address.');
  }
}

async function getOwnedRegistry(registryId: string, ownerUserId: string) {
  const registry = await getRegistry(registryId);
  return registry?.ownerUserId === ownerUserId ? registry : null;
}

async function addOwnerEditors(registryId: string, ownerUserId: string, body: any) {
  const registry = await getOwnedRegistry(registryId, ownerUserId).catch((e: unknown): undefined => {
    console.error('Unable to verify registry owner', e);
    return undefined;
  });
  if (!registry) return error(404, 'Registry not found.');

  const requestedIds: string[] = Array.isArray(body.userIds)
    ? [...new Set<string>((body.userIds as unknown[])
      .map((userId) => String(userId ?? '').trim())
      .filter((userId) => userId.length > 0 && userId.length <= 128 && userId !== ownerUserId))]
    : [];
  if (!requestedIds.length) return error(400, 'Select another Cognito user to allow them to add items.');

  const editorUserIds = [...new Set<string>([...(registry.editorUserIds ?? []), ...requestedIds])];
  try {
    await docClient.send(new UpdateCommand({
      TableName: REGISTRIES_TABLE,
      Key: { registryId },
      UpdateExpression: 'SET editorUserIds = :editorUserIds',
      ConditionExpression: 'ownerUserId = :ownerUserId',
      ExpressionAttributeValues: { ':editorUserIds': editorUserIds, ':ownerUserId': ownerUserId }
    }));
    return response(200, { editorUserIds });
  } catch (e) {
    console.error('Unable to add registry editors', e);
    return error(500, 'Unable to allow that user to add items.');
  }
}

async function removeOwnerEditor(registryId: string, ownerUserId: string, body: any) {
  const registry = await getOwnedRegistry(registryId, ownerUserId).catch((e: unknown): undefined => {
    console.error('Unable to verify registry owner', e);
    return undefined;
  });
  if (!registry) return error(404, 'Registry not found.');

  const userId = String(body.userId ?? '').trim();
  if (!userId || userId === ownerUserId) return error(400, 'Select a valid registry editor.');
  const editorUserIds: string[] = (registry.editorUserIds ?? []).filter((id: string) => id !== userId);
  if (editorUserIds.length === (registry.editorUserIds ?? []).length) {
    return error(404, 'That user is not allowed to add items to this registry.');
  }

  try {
    await docClient.send(new UpdateCommand({
      TableName: REGISTRIES_TABLE,
      Key: { registryId },
      UpdateExpression: 'SET editorUserIds = :editorUserIds',
      ConditionExpression: 'ownerUserId = :ownerUserId',
      ExpressionAttributeValues: { ':editorUserIds': editorUserIds, ':ownerUserId': ownerUserId }
    }));
    return response(200, { editorUserIds, removedUserId: userId });
  } catch (e) {
    console.error('Unable to remove registry editor', e);
    return error(500, 'Unable to remove this registry editor.');
  }
}

async function getManageableRegistry(registryId: string, userId: string) {
  try {
    const registry = await getRegistry(registryId);
    const isOwner = registry?.ownerUserId === userId;
    const isEditor = (registry?.editorUserIds ?? []).includes(userId);
    if (!registry || (!isOwner && !isEditor)) return error(404, 'Registry not found.');

    const result = await docClient.send(new QueryCommand({
      TableName: ITEMS_TABLE,
      KeyConditionExpression: 'registryId = :registryId',
      ExpressionAttributeValues: { ':registryId': registryId }
    }));
    const inviteResult = isOwner
      ? await docClient.send(new QueryCommand({
          TableName: INVITES_TABLE,
          KeyConditionExpression: 'registryId = :registryId',
          ExpressionAttributeValues: { ':registryId': registryId }
        }))
      : null;
    const invitedEmailRecords = inviteResult?.Items ?? [];
    const inviteEmailByHash = new Map(
      invitedEmailRecords
        .filter((invite: any) => invite.email)
        .map((invite: any) => [invite.emailHash, invite.email])
    );
    const items = (result.Items ?? []).map(({ claimedByHash, claimedByEmail, ...item }: any) => ({
      ...item,
      claimed: Boolean(claimedByHash),
      ...(isOwner && (claimedByEmail ?? inviteEmailByHash.get(claimedByHash))
        ? { claimedByEmail: claimedByEmail ?? inviteEmailByHash.get(claimedByHash) }
        : {})
    }));
    const permissions = { isOwner, canAddItems: true, canEditItems: true };
    if (!isOwner) {
      return response(200, {
        registry: { registryId, title: registry.title, ownerName: registry.ownerName },
        items,
        permissions
      });
    }

    const invitedEmails = invitedEmailRecords
      .filter((invite: any) => invite.email)
      .map(({ email, invitedAt }: any) => ({ email, invitedAt }));
    const legacyInvitationCount = invitedEmailRecords.filter((invite: any) => !invite.email).length;
    return response(200, {
      registry,
      items,
      invitedEmails,
      legacyInvitationCount,
      editorUserIds: registry.editorUserIds ?? [],
      permissions
    });
  } catch (e) {
    console.error('Unable to load registry for editing', e);
    return error(500, 'Unable to load registry.');
  }
}

async function updateOwnerRegistry(registryId: string, ownerUserId: string, body: any) {
  const title = String(body.title ?? '').trim();
  if (!title || title.length > 120) return error(400, 'Enter a registry name of 1–120 characters.');
  try {
    const result = await docClient.send(new UpdateCommand({
      TableName: REGISTRIES_TABLE,
      Key: { registryId },
      UpdateExpression: 'SET title = :title',
      ConditionExpression: 'ownerUserId = :ownerUserId',
      ExpressionAttributeValues: { ':title': title, ':ownerUserId': ownerUserId },
      ReturnValues: 'ALL_NEW'
    }));
    return response(200, { registry: result.Attributes });
  } catch (e: any) {
    if (e?.name === 'ConditionalCheckFailedException') return error(404, 'Registry not found.');
    console.error('Unable to update registry', e);
    return error(500, 'Unable to update registry.');
  }
}

async function saveRegistryItem(registryId: string, userId: string, body: any) {
  let registry;
  try {
    registry = await getRegistry(registryId);
  } catch (e) {
    console.error('Unable to verify registry access', e);
    return error(500, 'Unable to save registry item.');
  }
  if (!registry) return error(404, 'Registry not found.');

  const isOwner = registry.ownerUserId === userId;
  const isEditor = (registry.editorUserIds ?? []).includes(userId);
  if (!isOwner && !isEditor) return error(403, 'You do not have permission to edit items in this registry.');

  const name = String(body.name ?? '').trim().slice(0, 100);
  if (!name) return error(400, 'Every item needs a name.');
  const itemId = body.itemId ? String(body.itemId) : randomUUID();
  const fields = {
    ':name': name,
    ':cost': String(body.cost ?? '').trim().slice(0, 30),
    ':url': String(body.url ?? '').trim().slice(0, 500),
    ':comments': String(body.comments ?? '').trim().slice(0, 255)
  };

  try {
    if (body.itemId) {
      const result = await docClient.send(new UpdateCommand({
        TableName: ITEMS_TABLE,
        Key: { registryId, itemId },
        UpdateExpression: 'SET #name = :name, cost = :cost, url = :url, comments = :comments',
        ConditionExpression: 'attribute_exists(itemId)',
        ExpressionAttributeNames: { '#name': 'name' },
        ExpressionAttributeValues: fields,
        ReturnValues: 'ALL_NEW'
      }));
      const { claimedByHash, ...item } = result.Attributes ?? {};
      return response(200, { item: { ...item, claimed: Boolean(claimedByHash) } });
    }

    const item = { registryId, itemId, name, cost: fields[':cost'], url: fields[':url'], comments: fields[':comments'], claimed: false };
    await docClient.send(new PutCommand({
      TableName: ITEMS_TABLE,
      Item: item,
      ConditionExpression: 'attribute_not_exists(itemId)'
    }));
    return response(201, { item });
  } catch (e: any) {
    if (e?.name === 'ConditionalCheckFailedException') return error(404, 'Registry item not found.');
    console.error('Unable to save registry item', e);
    return error(500, 'Unable to save registry item.');
  }
}

async function deleteRegistryItem(registryId: string, itemId: string, userId: string) {
  let registry;
  try {
    registry = await getRegistry(registryId);
  } catch (e) {
    console.error('Unable to verify registry access', e);
    return error(500, 'Unable to remove registry item.');
  }
  if (!registry) return error(404, 'Registry not found.');
  const isOwner = registry.ownerUserId === userId;
  const isEditor = (registry.editorUserIds ?? []).includes(userId);
  if (!isOwner && !isEditor) return error(403, 'You do not have permission to remove items from this registry.');

  try {
    await docClient.send(new DeleteCommand({
      TableName: ITEMS_TABLE,
      Key: { registryId, itemId },
      ConditionExpression: 'attribute_exists(itemId) AND attribute_not_exists(claimedByHash)'
    }));
    return response(200, { itemId, deleted: true });
  } catch (e: any) {
    if (e?.name === 'ConditionalCheckFailedException') {
      return error(409, 'This item has already been claimed and cannot be removed.');
    }
    console.error('Unable to delete registry item', e);
    return error(500, 'Unable to delete registry item.');
  }
}

async function handlePublicRequest(method: string, path: string[], event: any, body: any) {
  const [registryId, action] = path;
  if (body === null) return error(400, 'Invalid request body.');

  if (method === 'POST' && action === 'request-code') return requestCode(registryId, body);
  if (method === 'POST' && action === 'verify-code') return verifyCode(registryId, body);
  if (method === 'POST' && action === 'accept-invite') return acceptInvite(registryId, body);

  const session = await validateSession(registryId, event.headers ?? {});
  if (!session) return error(401, 'Enter your email and verify the access code first.');
  const activeInvite = await docClient.send(new GetCommand({
    TableName: INVITES_TABLE,
    Key: { registryId, emailHash: session.emailHash }
  }));
  if (!activeInvite.Item || activeInvite.Item.inviteTokenHash !== session.inviteTokenHash) {
    return error(403, 'Your access to this registry has been revoked.');
  }

  if (method === 'GET' && action === 'list') return getPublicRegistry(registryId, session.emailHash);
  if (method === 'POST' && action === 'claim') return claimItem(registryId, session.emailHash, session.email, body);
  if (method === 'DELETE' && action === 'claim') return unclaimItem(registryId, session.emailHash, body);
  return error(404, 'Not found');
}

async function getRegistry(registryId: string) {
  const result = await docClient.send(new GetCommand({
    TableName: REGISTRIES_TABLE,
    Key: { registryId }
  }));
  return result.Item;
}

async function sendInvitationEmails(registryId: string, title: string, ownerName: string, invitations: any[]) {
  const shareUrl = `${APP_BASE_URL}/registry/${registryId}`;
  return await Promise.all(invitations.map(async (invitation) => {
    try {
      const inviteUrl = `${shareUrl}?invite=${encodeURIComponent(invitation.inviteToken)}`;
      await ses.send(new SendEmailCommand({
        Source: EMAIL_FROM,
        Destination: { ToAddresses: [invitation.email] },
        Message: {
          Subject: { Data: `${title} - registry invitation` },
          Body: {
            Text: { Data: `${ownerName} shared the registry “${title}” with you. Open this one-time link to verify your email and view and claim items:\n\n${inviteUrl}` }
          }
        }
      }));
      return true;
    } catch (e) {
      console.error('Unable to send registry invitation', e);
      return false;
    }
  }));
}

async function persistInvites(registryId: string, invitations: any[]) {
  for (let offset = 0; offset < invitations.length; offset += 25) {
    const batch = invitations.slice(offset, offset + 25);
    const now = Math.floor(Date.now() / 1000);
    const invitedAt = new Date(now * 1000).toISOString();
    let pendingInvites: any[] = batch.map((invitation) => ({
      PutRequest: {
        Item: {
          registryId,
          emailHash: invitation.emailHash,
          email: invitation.email,
          inviteTokenHash: hash(invitation.inviteToken),
          invitedAt
        }
      }
    }));
    let pendingTokens: any[] = batch.map((invitation) => ({
      PutRequest: {
        Item: {
          inviteTokenHash: hash(invitation.inviteToken),
          registryId,
          emailHash: invitation.emailHash,
          expiresAt: now + INVITE_TOKEN_LIFETIME_SECONDS
        }
      }
    }));

    for (let attempt = 0; (pendingInvites.length || pendingTokens.length) && attempt < 5; attempt++) {
      const result = await docClient.send(new BatchWriteCommand({
        RequestItems: {
          ...(pendingInvites.length ? { [INVITES_TABLE]: pendingInvites } : {}),
          ...(pendingTokens.length ? { [INVITE_TOKENS_TABLE]: pendingTokens } : {})
        }
      }));
      pendingInvites = result.UnprocessedItems?.[INVITES_TABLE] ?? [];
      pendingTokens = result.UnprocessedItems?.[INVITE_TOKENS_TABLE] ?? [];
    }
    if (pendingInvites.length || pendingTokens.length) {
      throw new Error('Some registry invitations could not be saved.');
    }
  }
}

async function acceptInvite(registryId: string, body: any) {
  const inviteToken = String(body.token ?? '').trim();
  if (!/^[A-Za-z0-9_-]{43}$/.test(inviteToken)) return error(400, 'This invitation link is not valid.');

  const inviteTokenHash = hash(inviteToken);
  const tokenKey = { inviteTokenHash };
  const now = Math.floor(Date.now() / 1000);
  let accessId = '';

  try {
    const tokenResult = await docClient.send(new GetCommand({
      TableName: INVITE_TOKENS_TABLE,
      Key: tokenKey,
      ConsistentRead: true
    }));
    const invitation = tokenResult.Item;
    if (!invitation || invitation.registryId !== registryId || invitation.expiresAt <= now) {
      return error(403, 'This invitation link has already been used, expired, or is invalid.');
    }

    const allowedInvite = await docClient.send(new GetCommand({
      TableName: INVITES_TABLE,
      Key: { registryId, emailHash: invitation.emailHash },
      ConsistentRead: true
    }));
    if (!allowedInvite.Item || (allowedInvite.Item.inviteTokenHash && allowedInvite.Item.inviteTokenHash !== inviteTokenHash)) {
      return error(403, 'This invitation is no longer valid.');
    }

    const accessToken = randomBytes(32).toString('base64url');
    accessId = `SESSION#${registryId}#${hash(accessToken)}`;
    await docClient.send(new PutCommand({
      TableName: ACCESS_TABLE,
      Item: {
        accessId,
        registryId,
        emailHash: invitation.emailHash,
        ...(allowedInvite.Item.email ? { email: allowedInvite.Item.email } : {}),
        ...(allowedInvite.Item.inviteTokenHash ? { inviteTokenHash: allowedInvite.Item.inviteTokenHash } : {}),
        expiresAt: now + SESSION_LIFETIME_SECONDS
      }
    }));

    await docClient.send(new DeleteCommand({
      TableName: INVITE_TOKENS_TABLE,
      Key: tokenKey,
      ConditionExpression: 'registryId = :registryId AND emailHash = :emailHash',
      ExpressionAttributeValues: { ':registryId': registryId, ':emailHash': invitation.emailHash }
    }));

    return response(200, { accessToken, expiresIn: SESSION_LIFETIME_SECONDS });
  } catch (e: any) {
    if (accessId) {
      await docClient
        .send(new DeleteCommand({ TableName: ACCESS_TABLE, Key: { accessId } }))
        .catch((_deleteError: unknown): undefined => undefined);
    }
    if (e?.name === 'ConditionalCheckFailedException') {
      return error(403, 'This invitation link has already been used or is invalid.');
    }
    console.error('Unable to accept registry invitation', e);
    return error(500, 'Unable to open this invitation.');
  }
}

async function requestCode(registryId: string, body: any) {
  const email = normalizeEmail(body.email);
  if (!validEmail(email)) return error(400, 'Enter a valid email address.');

  try {
    const registry = await getRegistry(registryId);
    if (!registry) return error(404, 'Registry not found.');

    const emailHash = hash(email);
    const invite = await docClient.send(new GetCommand({
      TableName: INVITES_TABLE,
      Key: { registryId, emailHash }
    }));
    if (!invite.Item) return error(403, 'This email address was not invited to view the registry.');

    const accessId = `CODE#${registryId}#${emailHash}`;
    const existing = await docClient.send(new GetCommand({ TableName: ACCESS_TABLE, Key: { accessId } }));
    const now = Math.floor(Date.now() / 1000);
    if (
      existing.Item?.inviteTokenHash === invite.Item.inviteTokenHash &&
      existing.Item?.expiresAt > now &&
      existing.Item?.sentAt > now - CODE_RESEND_SECONDS
    ) {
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
        emailHash,
        ...(invite.Item.inviteTokenHash ? { inviteTokenHash: invite.Item.inviteTokenHash } : {}),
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
    const invite = await docClient.send(new GetCommand({
      TableName: INVITES_TABLE,
      Key: { registryId, emailHash: hash(email) }
    }));
    if (!invite.Item || invite.Item.inviteTokenHash !== record.inviteTokenHash) {
      return error(403, 'Your access to this registry has been revoked.');
    }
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
        emailHash: hash(email),
        ...(record.inviteTokenHash ? { inviteTokenHash: record.inviteTokenHash } : {}),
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

async function validateSession(
  registryId: string,
  headers: Record<string, string>
): Promise<{ emailHash: string; inviteTokenHash?: string; email?: string } | null> {
  const token = headers['x-registry-session'] ?? headers['X-Registry-Session'];
  if (!token || typeof token !== 'string' || token.length > 200) return null;
  try {
    const result = await docClient.send(new GetCommand({
      TableName: ACCESS_TABLE,
      Key: { accessId: `SESSION#${registryId}#${hash(token)}` }
    }));
    const session = result.Item;
    if (!session || session.expiresAt <= Math.floor(Date.now() / 1000)) return null;
    const emailHash = session.emailHash ?? (session.email ? hash(session.email) : null);
    return emailHash
      ? { emailHash, inviteTokenHash: session.inviteTokenHash, email: session.email }
      : null;
  } catch (e) {
    console.error('Unable to validate registry session', e);
    return null;
  }
}

async function getPublicRegistry(registryId: string, visitorEmailHash: string) {
  try {
    const registry = await getRegistry(registryId);
    if (!registry) return error(404, 'Registry not found.');
    const result = await docClient.send(new QueryCommand({
      TableName: ITEMS_TABLE,
      KeyConditionExpression: 'registryId = :registryId',
      ExpressionAttributeValues: { ':registryId': registryId }
    }));
    const items = (result.Items ?? []).map(({ claimed, claimedByHash, claimedByEmail, ...item }: any) => ({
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

async function claimItem(registryId: string, emailHash: string, sessionEmail: string | undefined, body: any) {
  const itemId = String(body.itemId ?? '');
  if (!itemId) return error(400, 'Item is required.');
  try {
    const invite = await docClient.send(new GetCommand({
      TableName: INVITES_TABLE,
      Key: { registryId, emailHash }
    }));
    const email = normalizeEmail(sessionEmail ?? invite.Item?.email);
    if (!validEmail(email) || hash(email) !== emailHash) {
      return error(403, 'The verified email address is unavailable for this claim.');
    }

    const result = await docClient.send(new UpdateCommand({
      TableName: ITEMS_TABLE,
      Key: { registryId, itemId },
      UpdateExpression: 'SET claimedByHash = :emailHash, claimedByEmail = :email, claimedAt = :claimedAt',
      ConditionExpression: 'attribute_exists(itemId) AND attribute_not_exists(claimedByHash)',
      ExpressionAttributeValues: {
        ':emailHash': emailHash,
        ':email': email,
        ':claimedAt': new Date().toISOString()
      },
      ReturnValues: 'ALL_NEW'
    }));
    return response(200, { itemId, claimed: true, claimedAt: result.Attributes?.claimedAt });
  } catch (e: any) {
    if (e?.name === 'ConditionalCheckFailedException') return error(409, 'This item has already been claimed.');
    console.error('Unable to claim registry item', e);
    return error(500, 'Unable to claim this item.');
  }
}

async function unclaimItem(registryId: string, emailHash: string, body: any) {
  const itemId = String(body.itemId ?? '');
  if (!itemId) return error(400, 'Item is required.');
  try {
    await docClient.send(new UpdateCommand({
      TableName: ITEMS_TABLE,
      Key: { registryId, itemId },
      UpdateExpression: 'REMOVE claimedByHash, claimedByEmail, claimedAt',
      ConditionExpression: 'claimedByHash = :emailHash',
      ExpressionAttributeValues: { ':emailHash': emailHash }
    }));
    return response(200, { itemId, claimed: false });
  } catch (e: any) {
    if (e?.name === 'ConditionalCheckFailedException') return error(409, 'Only the person who claimed this item can unclaim it.');
    console.error('Unable to unclaim registry item', e);
    return error(500, 'Unable to unclaim this item.');
  }
}
