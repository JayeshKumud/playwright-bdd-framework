import { APIResponse } from '@playwright/test';
import { Customer } from '../api/model/Customer';
import type { Unique } from '../helpers/BackUniqueTransit';
import type { RequestTemplate } from './RequestTemplate';
import { ReceivedMessage, Subscription } from '../mq/MessageClient';
import { DataKey, ScenarioState } from './ScenarioState';
import { uniqueSuffix } from './unique';

/** The keys of the data steps share within a scenario. Add new ones here, so every key is typed and named once. */
export const Keys = {
  /** A suffix shared by all the data this scenario creates, so it can find exactly its own data. */
  SUFFIX: DataKey.of<string>('unique suffix'),
  /** The customer the scenario works with ("that customer"). */
  CUSTOMER: DataKey.of<Customer>('customer'),
  /** The last API response, for status and body checks. */
  RESPONSE: DataKey.of<APIResponse>('last API response'),
  /** Queue and topic names the scenario created, by the name used in the feature: "orders" -> "orders.3f9c2a1b". */
  DESTINATIONS: DataKey.of<Map<string, string>>('queues and topics'),
  /** The last message read from a queue or topic. */
  MESSAGE: DataKey.of<ReceivedMessage>('last message'),
  /** Open topic subscriptions, by the name used in the feature. */
  SUBSCRIPTIONS: DataKey.of<Map<string, Subscription>>('topic subscriptions'),
  /** The messages the last browse or read-all step returned, oldest first. */
  MESSAGES: DataKey.of<ReceivedMessage[]>('last messages'),
  /** The name tag shared by the customers of "{int} customers share a unique name tag". */
  NAME_TAG: DataKey.of<string>('customer name tag'),
  /** The scenario's zone id ("a unique zone id is set"). */
  ZONE_ID: DataKey.of<number>('zone id'),
  /** Uniques stored by their base name ("the unique "U1" has registration id ..."), read by BackUniqueTransit. */
  BASE_UNIQUES: DataKey.of<Map<string, Unique>>('base uniques'),
  /** The JSON request the scenario loaded from a template and is changing (core/RequestTemplate.ts). */
  REQUEST: DataKey.of<RequestTemplate>('request'),
  /** The customers the scenario created from a request (a batch). */
  CUSTOMERS: DataKey.of<Customer[]>('customers'),
  /** Values a feature reads as ${name} (core/variables.ts). */
  VARIABLES: DataKey.of<Map<string, string>>('variables'),
  /** Folder of the scenario's base test data ("the test data is" | BaseData | xyz |). */
  BASE_DATA_PATH: DataKey.of<string>('base test data path'),
  /** Folder of the scenario's own test data ("the test data is" | Scenario | scenario001 |). */
  SCENARIO_PATH: DataKey.of<string>('scenario test data path'),
} as const;

/** The scenario's unique suffix, created on first use. */
export function suffixOf(data: ScenarioState): string {
  return data.find(Keys.SUFFIX) ?? data.put(Keys.SUFFIX, uniqueSuffix());
}

/** A name made unique for this scenario: "Ada Lovelace" -> "Ada Lovelace 3f9c2a1b" (same suffix all scenario). */
export function scenarioName(data: ScenarioState, name: string): string {
  return `${name} ${suffixOf(data)}`;
}
