@api @Parallel @CustomerSuite
Feature: Customers API
  Create, read, update and delete customers. Every customer a scenario creates is deleted after it.

  @smoke @PRGBATR-1003
  Scenario: Create and find a customer
    When I create a customer named "Ada Lovelace"
    Then the API responds with status 201
    And the response contains that customer with status "active"
    And the customer can be found by id with status "active"
    And the customer appears in the customer list

  Scenario: Read a customer
    Given a customer named "Alan Turing" exists
    When I get that customer through the API
    Then the API responds with status 200
    And the response contains that customer with status "active"

  @PRGBATR-1004
  Scenario: Update a customer's status
    Given a customer named "Grace Hopper" exists
    When I change the customer status to "inactive"
    Then the API responds with status 200
    And the customer can be found by id with status "inactive"

  @PRGBATR-1005
  Scenario: Delete a customer
    Given a customer named "Katherine Johnson" exists
    When I delete the customer
    Then the API responds with status 204
    And that customer no longer exists
    And the customer no longer appears in the customer list

  Scenario: An unknown customer is not found
    When I get the customer with id 999999999 through the API
    Then the API responds with status 404
    And the response error says "Customer not found"

  Scenario: A customer needs an email
    When I create a customer without an email through the API
    Then the API responds with status 422
