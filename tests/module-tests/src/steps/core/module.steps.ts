import { hasUrl, missingUrlReason } from '../../config/urls';
import { Given, Then, When } from '../../fixtures/test';

// The modules of the environment (src/config/urls.ts). The same features run in dev-z and kt-1; a scenario for a
// module the environment does not have is skipped, not failed, with the reason in the report.
//
//   Given the module "BE_MODULE01" is available
//   When I open the module "FE_MODULE01"
//   Then the page of the module "FE_MODULE01" is displayed

// Any module, front end or back end: put it first in a scenario that needs the module.
Given('the module {string} is available', async ({ $test }, moduleName: string) => {
    $test.skip(!hasUrl(moduleName), missingUrlReason(moduleName));
});

// A front-end module that opens on its own page, without a sign in (dev-z's FE_MODULE01 and FE_MODULE02).
When('I open the module {string}', async ({ $test, pages }, moduleName: string) => {
    $test.skip(!hasUrl(moduleName), missingUrlReason(moduleName));
    await pages.module(moduleName).open();
});

Then('the page of the module {string} is displayed', async ({ pages }, moduleName: string) => {
    await pages.module(moduleName).verifyDisplayed();
});
