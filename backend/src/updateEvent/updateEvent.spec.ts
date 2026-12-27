import { DynamoDBClient, QueryCommand } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { mockClient } from 'aws-sdk-client-mock';
import { handler } from './updateEvent';
import 'aws-sdk-client-mock-jest';

describe('updateEvent', () => {
	const dynamoDB = new DynamoDBClient({});
	const dynamoDBMock = mockClient(DynamoDBDocumentClient);
	const existingItem = {
		eventId: { S: 'event-1' },
		name: { S: 'Holiday Party' },
		date: { S: '2026-12-25' }
	};

	beforeEach(() => {
		dynamoDBMock.reset();
	});

	it('updates giving and recieving for an existing event', async () => {
		dynamoDBMock.on(QueryCommand).resolves({ Items: [existingItem] });
		dynamoDBMock.on(UpdateCommand).resolves({
			Attributes: {
				eventId: 'event-1',
				name: 'Holiday Party',
				date: '2026-12-25',
				giving: [{ userId: 'u1', username: 'Alice' }],
				recieving: [{ userId: 'u2', username: 'Bob' }]
			}
		});

		const result: any = await handler(
			{
				body: JSON.stringify({
					eventId: 'event-1',
					giving: [{ userId: 'u1', username: 'Alice', hasItems: true }],
					recieving: [{ userId: 'u2', username: 'Bob' }]
				})
			},
			null,
			null
		);

		expect(result.statusCode).toBe(200);
		expect(dynamoDBMock).toHaveReceivedCommandTimes(UpdateCommand, 1);
		expect(dynamoDBMock.commandCalls(UpdateCommand)[0].args[0].input).toMatchObject({
			Key: { eventId: 'event-1', name: 'Holiday Party' },
			ExpressionAttributeValues: {
				':giving': [{ userId: 'u1', username: 'Alice' }],
				':recieving': [{ userId: 'u2', username: 'Bob' }]
			}
		});
	});

	it('returns 400 when assignments are missing', async () => {
		const result: any = await handler({ body: JSON.stringify({ eventId: 'event-1' }) }, null, null);
		expect(result.statusCode).toBe(400);
		expect(dynamoDBMock).toHaveReceivedCommandTimes(UpdateCommand, 0);
	});

	it('returns 404 when the event does not exist', async () => {
		dynamoDBMock.on(QueryCommand).resolves({ Items: [] });
		const result: any = await handler(
			{ body: JSON.stringify({ eventId: 'missing', giving: [], recieving: [] }) },
			null,
			null
		);
		expect(result.statusCode).toBe(404);
	});

	it('returns 500 on DynamoDB errors', async () => {
		dynamoDBMock.on(QueryCommand).rejects('Dynamo error');
		const result: any = await handler(
			{ body: JSON.stringify({ eventId: 'event-1', giving: [], recieving: [] }) },
			null,
			null
		);
		expect(result.statusCode).toBe(500);
	});
});
