import { hasUrl, missingUrlReason } from '../../config/urls';
import { Given, Then, When } from '../../fixtures/test';

// Module steps (src/config/urls.ts). A scenario for a module the environment lacks is skipped, with the reason.
//
//   Given the module "BE_MODULE01" is available
//   When I open the module "FE_MODULE01"

// Any module: put it first in a scenario that needs it.
Given('the module {string} is available', async ({ $test }, moduleName: string) => {
    $test.skip(!hasUrl(moduleName), missingUrlReason(moduleName));
});

// A front-end module that opens without sign in.
When('I open the module {string}', async ({ $test, pages }, moduleName: string) => {
    $test.skip(!hasUrl(moduleName), missingUrlReason(moduleName));
    await pages.module(moduleName).open();
});

Then('the page of the module {string} is displayed', async ({ pages }, moduleName: string) => {
    await pages.module(moduleName).verifyDisplayed();
});
