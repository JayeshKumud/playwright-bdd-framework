import { Keys, suffixOf } from '../core/keys';
import { ScenarioState } from '../core/ScenarioState';
import { Destination, queue, topic } from './MessageClient';

/**
 * The queues and topics a feature names. A name is the real destination, unless the scenario created it with
 * "a new queue/topic" or "the MQ queue ... is empty": then it gets a unique name ("orders" -> "qa.orders.3f9c2a1b"),
 * so parallel scenarios never read each other's messages. Every MQ step resolves names here.
 */

/** The destination a feature's queue or topic name stands for in this scenario. */
export function destination(data: ScenarioState, type: 'queue' | 'topic', name: string): Destination {
  const real = data.find(Keys.DESTINATIONS)?.get(`${type}:${name}`) ?? name;
  return type === 'queue' ? queue(real) : topic(real);
}

/** Gives the name a new unique destination for the rest of the scenario. */
export function newDestination(data: ScenarioState, type: 'queue' | 'topic', name: string): Destination {
  const names = data.find(Keys.DESTINATIONS) ?? data.put(Keys.DESTINATIONS, new Map());
  names.set(`${type}:${name}`, `qa.${name}.${suffixOf(data)}`);
  return destination(data, type, name);
}
