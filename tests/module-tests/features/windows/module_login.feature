@login
Feature: Login page of the front-end modules
  Each front-end module opens at its URL (getUrl, src/config/urls.ts) on the login page (LoginPage). In dev-z the URL
  is the namespace's (NAMESPACE); in kt-1 it is composed from FE_<MODULE> / BE_<MODULE> (env/common.env). A module whose URL can't
  be composed is skipped, with the reason in the report.

  Scenario Outline: The login page of <module> is displayed
    When I open the login page of "<module>"
    Then the login page is displayed

    Examples:
      | module     |
      | FE_MODULE  |
      | FE_MODULE2 |
