import { DataTable } from 'playwright-bdd';
import { Keys } from '../../core/keys';
import { ScenarioState } from '../../core/ScenarioState';
import { resolve } from '../../core/variables';
import { expect, Given, Then, When } from '../../fixtures/test';
import { destination, newDestination } from '../../mq/destinations';
import { ReceivedMessage } from '../../mq/MessageClient';

// Queue steps worded as agentic-qa-java's MqSteps ("the MQ queue ..."). Browse steps leave the messages on the
// queue; read steps take them. Values may hold ${variables}.
//
// "the MQ queue "out" is empty" gives "out" a new queue of its own for the rest of the scenario (and empties it),
// so parallel scenarios never read each other's messages; the Java framework purges a shared out queue instead
// and runs these scenarios one at a time (@Sequential).
//
//   Given the MQ queue "out" is empty
//   When I send to the MQ queue "out":
//     """
//     {"orderId": "A-1"}
//     """
//   And I browse all messages on the MQ queue "out"
//   Then 1 MQ message was returned
//   And the MQ queue "out" has 1 message

const queueOf = (data: ScenarioState, name: string) => destination(data, 'queue', resolve(data, name));

function found(data: ScenarioState, message: ReceivedMessage): void {
  data.put(Keys.MESSAGE, message);
}

// ------------------------------------------------------------------ setup / send

Given('the MQ queue {string} is empty', async ({ mq, data }, name: string) => {
  await mq.receiveAll(newDestination(data, 'queue', resolve(data, name)), { idleMs: 300 });
});

When('I send to the MQ queue {string}:', async ({ mq, data }, name: string, body: string) => {
  await mq.send(queueOf(data, name), { body: resolve(data, body) });
});

When(
  'I send to the MQ queue {string} with correlation id {string}:',
  async ({ mq, data }, name: string, correlationId: string, body: string) => {
    await mq.send(queueOf(data, name), { body: resolve(data, body), correlationId: resolve(data, correlationId) });
  },
);

// A two-column table of properties; the row "body" is the message text.
When('I send to the MQ queue {string} with properties', async ({ mq, data }, name: string, table: DataTable) => {
  const rows = new Map(table.raw().map(([key, value]) => [key, resolve(data, value)]));
  const body = rows.get('body') ?? '';
  rows.delete('body');
  await mq.send(queueOf(data, name), { body, properties: Object.fromEntries(rows) });
});

// ------------------------------------------------------------------ browse (messages stay)

When('I browse all messages on the MQ queue {string}', async ({ mq, data }, name: string) => {
  data.put(Keys.MESSAGES, await mq.browse(queueOf(data, name)));
});

Then(
  'the MQ queue {string} has a message containing {string} within {int} seconds',
  async ({ mq, data }, name: string, part: string, seconds: number) => {
    const text = resolve(data, part);
    const deadline = Date.now() + seconds * 1000;
    let messages: ReceivedMessage[] = [];
    do {
      messages = await mq.browse(queueOf(data, name), { idleMs: 300 });
      const match = messages.find((m) => m.text.includes(text));
      if (match) return found(data, match);
    } while (Date.now() < deadline);
    throw new Error(`No message containing "${text}" on the MQ queue "${name}" within ${seconds} s; ` +
      `it has ${messages.length}: ${messages.map((m) => m.text).join(' | ').slice(0, 500)}`);
  },
);

Then('the MQ queue {string} has {int} message(s)', async ({ mq, data }, name: string, count: number) => {
  const messages = await mq.browse(queueOf(data, name));
  expect(messages.length, `messages on the MQ queue "${name}": ${messages.map((m) => m.text).join(' | ')}`).toBe(count);
});

// ------------------------------------------------------------------ read (messages are taken)

When('I read all messages from the MQ queue {string}', async ({ mq, data }, name: string) => {
  data.put(Keys.MESSAGES, await mq.receiveAll(queueOf(data, name)));
});

When(
  'I read the MQ message matching {string} from the MQ queue {string} within {int} seconds',
  async ({ mq, data }, selector: string, name: string, seconds: number) => {
    found(data, await mq.receive(queueOf(data, name), { selector: resolve(data, selector), timeoutMs: seconds * 1000 }));
  },
);

When(
  'I read the MQ message with correlation id {string} from the MQ queue {string} within {int} seconds',
  async ({ mq, data }, correlationId: string, name: string, seconds: number) => {
    const id = resolve(data, correlationId).replace(/'/g, "''");
    found(data, await mq.receive(queueOf(data, name), { selector: `JMSCorrelationID = '${id}'`, timeoutMs: seconds * 1000 }));
  },
);

// Takes messages until one contains the text (up to the time given). Messages before it on the queue are taken too.
When(
  'I read the MQ message containing {string} from the MQ queue {string} within {int} seconds',
  async ({ mq, data }, part: string, name: string, seconds: number) => {
    const text = resolve(data, part);
    found(data, await mq.receiveMatching(queueOf(data, name), (m) => m.text.includes(text), { timeoutMs: seconds * 1000 }));
  },
);

// ------------------------------------------------------------------ checks

Then('the MQ message contains {string}', async ({ data }, part: string) => {
  const message = data.get(Keys.MESSAGE);
  expect(message.text, 'the MQ message').toContain(resolve(data, part));
});

Then('the MQ message property {string} is {string}', async ({ data }, property: string, expected: string) => {
  const value = data.get(Keys.MESSAGE).properties[property];
  expect(value, `the MQ message has the property "${property}"`).toBeDefined();
  expect(String(value), `the MQ message property "${property}"`).toBe(resolve(data, expected));
});

Then('{int} MQ message(s) was/were returned', async ({ data }, count: number) => {
  const messages = data.get(Keys.MESSAGES);
  expect(messages.length, `MQ messages returned: ${messages.map((m) => m.text).join(' | ')}`).toBe(count);
});

Then('one of the MQ messages contains {string}', async ({ data }, part: string) => {
  const text = resolve(data, part);
  const messages = data.get(Keys.MESSAGES);
  expect(messages.some((m) => m.text.includes(text)), `an MQ message contains "${text}": ${messages.map((m) => m.text).join(' | ')}`).toBe(true);
});
