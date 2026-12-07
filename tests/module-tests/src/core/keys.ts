import { APIResponse } from '@playwright/test';
import { Customer } from '../api/model/Customer';
import type { RequestTemplate } from './RequestTemplate';
import { DataKey, ScenarioState } from './ScenarioState';
import { uniqueSuffix } from './unique';

/** Keys of the data steps share in a scenario. */
export const Keys = {
    /** The suffix of all data this scenario creates. */
    SUFFIX: DataKey.of<string>('unique suffix'),
    /** The entry the scenario works with. */
    CUSTOMER: DataKey.of<Customer>('customer'),
    /** The last API response, for status and body checks. */
    RESPONSE: DataKey.of<APIResponse>('last API response'),
    /** A name tag shared by entries created together. */
    NAME_TAG: DataKey.of<string>('customer name tag'),
    /** The scenario's zone id. */
    ZONE_ID: DataKey.of<number>('zone id'),
    /** The request being built from a template. */
    REQUEST: DataKey.of<RequestTemplate>('request'),
    /** Entries created from a batch request. */
    CUSTOMERS: DataKey.of<Customer[]>('customers'),
    /** Values a feature reads as ${name}. */
    VARIABLES: DataKey.of<Map<string, string>>('variables'),
    /** The base test data folder. */
    BASE_DATA_PATH: DataKey.of<string>('base test data path'),
    /** The scenario's test data folder. */
    SCENARIO_PATH: DataKey.of<string>('scenario test data path'),
} as const;

/** The scenario's unique suffix, created on first use. */
export function suffixOf(data: ScenarioState): string {
    return data.find(Keys.SUFFIX) ?? data.put(Keys.SUFFIX, uniqueSuffix());
}

/** A name with the scenario's suffix: "Ada Lovelace 3f9c2a1b". */
export function scenarioName(data: ScenarioState, name: string): string {
    return `${name} ${suffixOf(data)}`;
}
