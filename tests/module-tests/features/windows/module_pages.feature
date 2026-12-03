@modules
Feature: Pages of the front-end modules
  dev-z's front-end modules (FE_MODULE01 and FE_MODULE02, env/dev-z.env) are individual components: each opens at
  the namespace's URL (NAMESPACE) on its own page, without a sign in, checked by its page title (Module01Page,
  Module02Page). kt-1 does not have them, so there these scenarios are skipped, with the reason in the report.

  Scenario Outline: The page of <module> is displayed
    When I open the module "<module>"
    Then the page of the module "<module>" is displayed

    Examples:
      | module      |
      | FE_MODULE01 |
      | FE_MODULE02 |
