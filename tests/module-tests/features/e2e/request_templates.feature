@e2e @api @ui @Parallel @CustomerSuite
Feature: JSON request templates changed at run time and used on the page
  Each scenario reads a JSON request from testdata/requests/<name>.json, changes it in the next steps, checks it,
  sends it to the API and then checks the page with the same data. {unique} in a template is the scenario's unique
  suffix (so names never clash between parallel scenarios); ${name} is a variable saved by an earlier step.

  @smoke
  Scenario: A customer created from a template changed at run time is shown on the page
    Given I load the "create-customer" request template
    When I update the request
      | name   | Grace Hopper {unique} |
      | status | inactive              |
    Then the request field "name" is "Grace Hopper {unique}"
    And the request field "status" is "inactive"
    And the request has the fields "name, email, status"
    And the request field "email" matches "^ada\.[0-9a-f]{8}@example\.com$"
    When I send the request to create a customer
    Then the API responds with status 201
    And the response matches the request
    When I search the customers page for the request's name
    Then the page shows the customer as in the request

  Scenario: A customer is updated with a template filled from the customer created before
    Given a customer named "Alan Turing" exists
    And I save the customer's fields as variables
    And I load the "update-customer" request template
    Then the request field "name" is "${customerName}"
    And the request field "status" is "inactive"
    When I set the request field "email" to "alan.changed.{unique}@example.com"
    And I send the request to update that customer
    Then the API responds with status 200
    And the response matches the request
    And the customer can be found by id with status "inactive"
    When I search the customers page for the request's name
    Then the page shows the customer as in the request

  Scenario: The customers of a batch template are created and shown on the page
    Given I load the "customer-batch" request template
    When I update the request
      | customers[1].status | inactive                          |
      | customers[2].email  | grace.changed.{unique}@example.com |
    Then the request field "customers" has 3 items
    And the request field "customers[1].status" is "inactive"
    When I create the customers of the request
    Then the customers page shows the customers of the request

  Scenario: The page is searched with the data of a search template
    Given I load the "customer-batch" request template
    And I create the customers of the request
    And I load the "customer-search" request template
    When I update the request
      | expected.rows | 3 |
    Then the request field "expected.rows" is "3"
    When I search the customers page with the request
    Then the page shows what the request expects
