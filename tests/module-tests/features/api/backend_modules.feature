@api @Parallel @backend
Feature: The back-end modules
  BE_MODULE01 and BE_MODULE02 (env/common.env) are APIs that every environment has: dev-z composes their URL from
  NAMESPACE, kt-1 from the key's value. ${url:<KEY>} is the module's URL (getUrl, src/config/urls.ts), so the same
  scenario calls the module in either environment. Skipped where the URL can't be composed.

  Scenario Outline: <module> answers a GET
    Given the module "<module>" is available
    When I send GET to "${url:<module>}"
    Then the API responds with status 200

    Examples:
      | module      |
      | BE_MODULE01 |
      | BE_MODULE02 |
