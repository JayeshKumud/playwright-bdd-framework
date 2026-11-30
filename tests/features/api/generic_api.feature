@api @Parallel @CustomerSuite
Feature: Any REST API with the generic steps
  The generic steps (steps/api/rest.steps.ts) call any API with no code of their own: a request template, a method
  and a path. These scenarios test the customers API that way; for a new API, add a template in testdata/requests/
  and a feature like this one. Paths may hold ${variables} saved from a response, and ${env:SETTING} for another
  service's URL.

  @smoke
  Scenario: Create, read, change and delete a resource with the generic steps
    Given I load the "create-customer" request template
    When I send the request with POST to "/customers"
    Then the API responds with status 201
    And the response matches the request
    When I save the response field "id" as "customerId"
    And "/customers/${customerId}" is deleted after the scenario
    When I send GET to "/customers/${customerId}"
    Then the API responds with status 200
    And the response has
      | name   | Ada Lovelace {unique}    |
      | email  | ada.{unique}@example.com |
      | status | active                   |
    Given I load the "create-customer" request template
    When I set the request field "status" to "inactive"
    And I send the request with PUT to "/customers/${customerId}"
    Then the API responds with status 200
    And the response field "status" is "inactive"
    When I send DELETE to "/customers/${customerId}"
    Then the API responds with status 204
    When I send GET to "/customers/${customerId}"
    Then the API responds with status 404

  Scenario: A resource created with the generic steps is shown on the page
    Given I load the "create-customer" request template
    When I set the request field "name" to "Mary Jackson {unique}"
    And I send the request with POST to "/customers"
    Then the API responds with status 201
    When I save the response field "id" as "customerId"
    And "/customers/${customerId}" is deleted after the scenario
    And I search the customers page for the request's name
    Then the page shows the customer as in the request

  Scenario: A list is read with the generic steps
    Given I load the "create-customer" request template
    And I send the request with POST to "/customers"
    And I save the response field "id" as "customerId"
    And "/customers/${customerId}" is deleted after the scenario
    When I send GET to "/customers"
    Then the API responds with status 200
    And the response field "[0].id" matches "^\d+$"
