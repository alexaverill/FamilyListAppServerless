import { Handler } from 'aws-lambda';
import { DynamoDBClient, QueryCommand } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { unmarshall } from '@aws-sdk/util-dynamodb';

const client = new DynamoDBClient({ region: 'us-west-2' });
const docClient = DynamoDBDocumentClient.from(client);

type AssignmentUser = { userId: string; username: string };

function normalizeUsers(users: any[]): AssignmentUser[] {
	return users
		.filter((u) => u && u.userId !== undefined && u.userId !== null)
		.map((u) => ({ userId: `${u.userId}`, username: `${u.username ?? ''}` }));
}

export const handler: Handler = async (event) => {
	let body: any;
	try {
		body = JSON.parse(event.body);
	} catch {
		return { statusCode: 400, body: 'Invalid JSON body' };
	}

	const { eventId, giving, recieving } = body ?? {};
	if (!eventId || !Array.isArray(giving) || !Array.isArray(recieving)) {
		return {
			statusCode: 400,
			body: 'eventId, giving, and recieving arrays are required'
		};
	}

	try {
		// Events table has hash key eventId and range key name, so look up the
		// existing record via eventIdIndex to obtain the full key.
		const query = new QueryCommand({
			TableName: 'Events',
			IndexName: 'eventIdIndex',
			KeyConditionExpression: 'eventId=:e',
			ExpressionAttributeValues: { ':e': { S: `${eventId}` } }
		});
		const response = await docClient.send(query);
		const existing = (response?.Items ?? []).map((item) => unmarshall(item));

		if (existing.length === 0) {
			return { statusCode: 404, body: 'Event not found' };
		}

		const update = new UpdateCommand({
			TableName: 'Events',
			Key: { eventId: existing[0].eventId, name: existing[0].name },
			UpdateExpression: 'set giving = :giving, recieving = :recieving',
			ExpressionAttributeValues: {
				':giving': normalizeUsers(giving),
				':recieving': normalizeUsers(recieving)
			},
			ReturnValues: 'ALL_NEW'
		});
		const result = await docClient.send(update);

		return {
			statusCode: 200,
			body: JSON.stringify(result.Attributes),
			headers: { 'Access-Control-Allow-Origin': '*' }
		};
	} catch (error) {
		console.log(error);
		return { statusCode: 500, body: JSON.stringify(error) };
	}
};
