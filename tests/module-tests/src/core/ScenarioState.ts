/**
 * A typed key for {@link ScenarioState}, so reads need no casts.
 *
 *   export const ORDER = DataKey.of<Order>('order');
 */
export class DataKey<T> {
    private constructor(readonly name: string) {}

    /** @param name - the key's name, for errors */
    static of<T>(name: string): DataKey<T> {
        return new DataKey<T>(name);
    }

    /** Never called: keeps T in the type. */
    protected phantom?: T;
}

/** The state a scenario's steps share (the `data` fixture), one per scenario. */
export class ScenarioState {
    private readonly values = new Map<DataKey<unknown>, unknown>();

    put<T>(key: DataKey<T>, value: T): T {
        this.values.set(key, value);
        return value;
    }

    /** @throws Error naming the key if it has no value yet */
    get<T>(key: DataKey<T>): T {
        if (!this.values.has(key)) {
            throw new Error(`No "${key.name}" in this scenario yet: an earlier step has to create or store it`);
        }
        return this.values.get(key) as T;
    }

    find<T>(key: DataKey<T>): T | undefined {
        return this.values.get(key) as T | undefined;
    }

    has(key: DataKey<unknown>): boolean {
        return this.values.has(key);
    }

    /** Adds a value to the key's list and returns it. */
    add<T>(key: DataKey<T[]>, value: T): T[] {
        const list = (this.values.get(key) as T[] | undefined) ?? [];
        list.push(value);
        this.values.set(key, list);
        return list;
    }
}
