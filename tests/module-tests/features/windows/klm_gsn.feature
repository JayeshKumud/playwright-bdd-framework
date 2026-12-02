Feature: KLM and GSN GUIs
  The KLM GUI (KlmPage) and the GSN GUI (GsnPage) are separate applications with a Keycloak login form. They use
  the sign in of APP_USERNAME / APP_PASSWORD (env/local.env). Skipped while their URL can't be composed (getUrl('FE_KLM') / getUrl('FE_GSN'): NAMESPACE in dev-z, FE_KLM / FE_GSN elsewhere).

  @klm
  Scenario: Log in to the KLM GUI
    When I open the KLM GUI and log in
    Then I am logged in to the KLM GUI

  @gsn
  Scenario: Log in to the GSN GUI
    When I open the GSN GUI and log in
    Then I am logged in to the GSN GUI
