@mq @Parallel
Feature: ActiveMQ queue messages
  Sends, browses and reads queue messages, with the steps worded as agentic-qa-java's MqSteps. "out" is the
  scenario's own out queue: "the MQ queue "out" is empty" gives it a new queue, so these scenarios can run in
  parallel (agentic-qa-java purges one shared out queue and runs them one at a time). Browse steps leave messages on
  the queue; read steps take them. Needs a running broker: npm run mq:start (Docker) or your own.

  @PRGBATR-1019
  Scenario: Read all messages of the out queue
    Given the MQ queue "out" is empty
    When I send to the MQ queue "out":
      """
      {"orderId": "A-1"}
      """
    And I send to the MQ queue "out":
      """
      {"orderId": "A-2"}
      """
    And I browse all messages on the MQ queue "out"
    Then 2 MQ messages were returned
    And the MQ queue "out" has 2 messages
    When I read all messages from the MQ queue "out"
    Then 2 MQ messages were returned
    And one of the MQ messages contains "A-2"
    And the MQ queue "out" has 0 messages

  @PRGBATR-1020
  Scenario: Read one specific message by property, correlation id and text
    Given the MQ queue "out" is empty
    When I send to the MQ queue "out" with properties
      | orderId | 42                |
      | body    | {"orderId": "42"} |
    And I send to the MQ queue "out" with correlation id "CORR-7":
      """
      {"orderId": "7"}
      """
    And I send to the MQ queue "out":
      """
      {"orderId": "99"}
      """
    When I read the MQ message matching "orderId = '42'" from the MQ queue "out" within 10 seconds
    Then the MQ message property "orderId" is "42"
    When I read the MQ message with correlation id "CORR-7" from the MQ queue "out" within 10 seconds
    Then the MQ message contains "7"
    And the MQ queue "out" has a message containing "99" within 5 seconds
    When I read the MQ message containing "99" from the MQ queue "out" within 5 seconds
    Then the MQ message contains "99"
    And the MQ queue "out" has 0 messages

  Scenario: A saved value is used in the message and in the checks
    Given the MQ queue "out" is empty
    And a unique number is saved as "orderNumber"
    When I send to the MQ queue "out" with correlation id "order-${orderNumber}":
      """
      {"orderId": "${orderNumber}"}
      """
    Then the MQ queue "out" has 1 message
    When I read the MQ message with correlation id "order-${orderNumber}" from the MQ queue "out" within 10 seconds
    Then the MQ message contains "${orderNumber}"
    And the MQ queue "out" has 0 messages
