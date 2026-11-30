@e2e @Parallel @CustomerSuite
Feature: Customer journey across API and GUI
  API and GUI steps share one browser context (same cookies and session), so data created through the API is
  checked in the GUI in the same scenario. Every step works on "the customer" that the previous steps stored in
  the scenario's data (Keys.CUSTOMER), so no step needs ids, names or emails written in the feature file.

  @smoke @PRGBATR-1008
  Scenario: A customer created through the API appears on the page
    Given a customer named "Ada Lovelace" exists
    When I search the customers page for that customer
    Then the results show only that customer with status "active"

  Scenario: A customer deleted through the API is no longer on the page
    Given a customer named "Alan Turing" exists
    When I delete that customer through the API
    And I search the customers page for that customer
    Then the page says no customers were found

  @PRGBATR-1014
  Scenario: A customer added on the page is updated and deleted through the API
    # UI -> stores the customer (looked up by its unique name)
    When I add a customer named "Katherine Johnson" through the form
    # API <- uses the stored id
    Then the customer can be found by id with status "active"
    # API -> stores the updated customer
    When I change the customer status to "inactive"
    Then the API responds with status 200
    # UI <- searches for the stored name and compares the row with the stored customer
    When I search the customers page for that customer
    Then the results show only that customer with status "inactive"
    # API <- deletes by the stored id
    When I delete the customer
    Then the API responds with status 204
    # UI <- the page no longer shows it
    When I search the customers page for that customer
    Then the page says no customers were found

  @mq
  Scenario: A customer event is published and read after the customer is created
    Given a new queue "customer-events"
    And a customer named "Grace Hopper" exists
    When I send the JSON message to queue "customer-events":
      """
      { "event": "customer.created", "source": "e2e" }
      """
    Then I read a message from queue "customer-events"
    And the message field "event" is "customer.created"
    When I search the customers page for that customer
    Then the results show only that customer with status "active"
