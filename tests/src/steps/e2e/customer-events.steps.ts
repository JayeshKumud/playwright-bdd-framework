import { Customer, customerStatus } from '../../api/model/Customer';
import { Keys } from '../../core/keys';
import { expect, Then, When } from '../../fixtures/test';
import { destination } from '../../mq/destinations';

// Steps that tie "that customer" (Keys.CUSTOMER, stored by the API or GUI steps) to MQ messages, for end-to-end
// scenarios that mix the GUI, the API and ActiveMQ in one scenario. The messages carry the customer's id, name and
// status, so a later step can check that a message is about the customer the scenario works with.
//
//   When I publish a "customer.created" event for that customer to queue "customer-events"
//   Then I read a message from queue "customer-events"
//   And the message is a "customer.created" event for that customer
//
// A command message asks for a change; "I apply the next customer command ..." reads it and makes the change
// through the API, as the service that listens on that queue would:
//
//   When I request on queue "customer-commands" that the customer status becomes "inactive"
//   And I apply the next customer command from queue "customer-commands" through the API

/** The event published for a customer. */
type CustomerEvent = { event: string; customerId: number; name: string; email: string; status: string };

/** A command asking for a change of a customer. */
type CustomerCommand = { command: 'change-status'; customerId: number; status: string };

When(
  'I publish a {string} event for that customer to queue {string}',
  async ({ mq, data }, event: string, queueName: string) => {
    const { id, name, email, status } = data.get(Keys.CUSTOMER);
    const body: CustomerEvent = { event, customerId: id, name, email, status };
    await mq.send(destination(data, 'queue', queueName), { body, properties: { event } });
  },
);

Then('the message is a {string} event for that customer', async ({ data }, event: string) => {
  const message = data.get(Keys.MESSAGE);
  const customer = data.get(Keys.CUSTOMER);
  expect(message.json, `the message is JSON: ${message.text}`).toBeDefined();
  expect(message.json as CustomerEvent).toMatchObject({ event, customerId: customer.id, name: customer.name });
  expect(String(message.properties.event), 'the "event" property of the message').toBe(event);
});

When(
  'I request on queue {string} that the customer status becomes {string}',
  async ({ mq, data }, queueName: string, status: string) => {
    const body: CustomerCommand = { command: 'change-status', customerId: data.get(Keys.CUSTOMER).id, status };
    await mq.send(destination(data, 'queue', queueName), { body, correlationId: `customer-${body.customerId}` });
  },
);

When(
  'I apply the next customer command from queue {string} through the API',
  async ({ mq, customersApi, data }, queueName: string) => {
    const message = data.put(Keys.MESSAGE, await mq.receive(destination(data, 'queue', queueName)));
    const command = message.json as CustomerCommand | undefined;
    expect(command?.command, `a customer command: ${message.text}`).toBe('change-status');
    const customer: Customer = await customersApi.get(command!.customerId);
    data.put(
      Keys.CUSTOMER,
      await customersApi.update(customer.id, { name: customer.name, email: customer.email, status: customerStatus(command!.status) }),
    );
  },
);
