import { env } from '../../config/env';
import { When, Then } from '../../fixtures/test';

// Home page, KLM and GSN steps. KLM and GSN are separate apps with a Keycloak login, signed in as APP_USERNAME.
//
//   When I select the "Admin" role
//   When I open the KLM GUI and log in
//   Then I am logged in to the KLM GUI

When('I select the {string} role', async ({ pages }, role: string) => {
    await pages.home().selectRole(role);
});

When('I select {string} on the home page', async ({ pages }, name: string) => {
    await pages.home().selectByName(name);
});

When('I open the KLM GUI and log in', async ({ pages }) => {
    await (await pages.klm().open()).login(env.appUsername, env.appPassword);
});

Then('I am logged in to the KLM GUI', async ({ pages }) => {
    await pages.klm().verifyLoggedIn();
});

When('I open the GSN GUI and log in', async ({ pages }) => {
    await (await pages.gsn().open()).login(env.appUsername, env.appPassword);
});

Then('I am logged in to the GSN GUI', async ({ pages }) => {
    await pages.gsn().verifyLoggedIn();
});
