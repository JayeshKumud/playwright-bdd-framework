@windows @Sequential:Session
Feature: Home page and roles
  The home page (HomePage) of the real application. Needs the real application: skipped unless REAL_APP=true.
  Every scenario tagged windows starts on the home page. The role below is an example: replace it with a real one.

  Scenario: Select a role on the home page
    When I select the "Admin" role
    Then the home page is displayed

