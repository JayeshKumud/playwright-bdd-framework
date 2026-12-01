@windows @Sequential:Session
Feature: Home page, roles and sign in
  The home page (HomePage) and the login page (LoginPage) of the real application. Signing in uses APP_USERNAME and
  APP_PASSWORD (env/local.env). Needs the real application: skipped unless REAL_APP=true. Every @windows scenario
  starts on the home page, signed in. The role below is an example: replace it with a real one.

  Scenario: Select a role on the home page
    When I select the "Admin" role
    Then the home page is displayed

  Scenario: Log out and sign in again
    When I log out
    Then the login page is displayed
    When I sign in
    Then the home page is displayed
