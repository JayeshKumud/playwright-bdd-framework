@login
Feature: Login page of the front-end modules
  kt-1's front-end module (FE_MODULE, env/kt-1.env) opens at its URL (getUrl, src/config/urls.ts) on the login page
  (LoginPage), where APP_USERNAME / APP_PASSWORD sign in. dev-z has no FE_MODULE (its modules open without a sign in:
  module_pages.feature), so there this scenario is skipped, with the reason in the report.

  Scenario Outline: The login page of <module> is displayed
    When I open the login page of "<module>"
    Then the login page is displayed

    Examples:
      | module    |
      | FE_MODULE |
