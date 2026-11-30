@e2e @ui @api @mq @Parallel @CustomerSuite
Feature: Customer events across the GUI, the API and ActiveMQ
  One customer moves between the browser, the REST API and message queues in the same scenario. The GUI and API
  steps share one browser context; the MQ steps use the worker's ActiveMQ connection. Every step works on "that
  customer" stored by the step before it, and every message carries the customer's id, so each check knows it is
  about this scenario's customer. Each scenario gets queues of its own ("a new queue"), so they run in parallel.

  @smoke
  Scenario: A customer added on the page is announced on a queue and found through the API
    Given a new queue "customer-events"
    # GUI -> stores the customer
    When I add a customer named "Mary Jackson" through the form
    # MQ -> announces it
    And I publish a "customer.created" event for that customer to queue "customer-events"
    # MQ <- the event is about the customer added on the page
    Then I read a message from queue "customer-events"
    And the message is a "customer.created" event for that customer
    And queue "customer-events" has no more messages
    # API <- the customer the event names exists
    And the customer can be found by id with status "active"

  Scenario: A status change requested over MQ is applied through the API and shown on the page
    Given a new queue "customer-commands"
    # API -> stores the customer
    And a customer named "Dorothy Vaughan" exists
    # MQ -> a command for that customer
    When I request on queue "customer-commands" that the customer status becomes "inactive"
    # MQ <- the command is read and applied through the API
    And I apply the next customer command from queue "customer-commands" through the API
    Then the customer can be found by id with status "inactive"
    And queue "customer-commands" has no more messages
    # GUI <- the page shows the new status
    When I search the customers page for that customer
    Then the results show only that customer with status "inactive"

  Scenario: A customer deleted after its delete event is gone from the page, the API and the queue
    Given the MQ queue "customer-events" is empty
    # API -> stores the customer; GUI <- shows it
    And a customer named "Annie Easley" exists
    When I search the customers page for that customer
    Then the results show only that customer with status "active"
    # MQ -> announces the delete, which stays on the queue until it is read
    When I publish a "customer.deleted" event for that customer to queue "customer-events"
    Then the MQ queue "customer-events" has 1 message
    # API -> deletes it
    When I delete the customer
    Then the API responds with status 204
    And that customer no longer exists
    # GUI <- no longer shown
    And the customer no longer appears in the customer list
    # MQ <- the delete event is read, and the queue is empty
    When I read all messages from the MQ queue "customer-events"
    Then 1 MQ message was returned
    And one of the MQ messages contains "customer.deleted"
    And the MQ queue "customer-events" has 0 messages
