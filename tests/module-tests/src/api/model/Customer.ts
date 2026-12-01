/**
 * The customer models, the same as agentic-qa-java's apis/model/Customer.java: the shape of the JSON the customers API
 * returns and accepts. They are TypeScript types, so they exist only while compiling: an API response is a plain
 * object that `response.json() as Customer` promises has this shape (nothing checks it at run time; the steps'
 * `expect` checks do). Read fields directly: `customer.name`, no getters.
 */

/** The statuses the customers API uses. */
export const CUSTOMER_STATUSES = ['active', 'inactive'] as const;

export type CustomerStatus = (typeof CUSTOMER_STATUSES)[number];

/** A customer as the API returns it. */
export type Customer = {
    id: number;
    name: string;
    email: string;
    status: CustomerStatus;
};

/** What the API needs to create or update a customer (POST / PUT body); the status is "active" when left out. */
export type CustomerInput = {
    name: string;
    email: string;
    status?: CustomerStatus;
};

/**
 * A status written in a feature or read from a message, as a {@link CustomerStatus}.
 *
 * @throws Error if it is not one of {@link CUSTOMER_STATUSES}, so a typo in a feature fails at once
 */
export function customerStatus(text: string): CustomerStatus {
    const status = text.trim() as CustomerStatus;
    if (!CUSTOMER_STATUSES.includes(status)) {
        throw new Error(
            `Unknown customer status "${text}": use ${CUSTOMER_STATUSES.map((s) => `"${s}"`).join(' or ')}`,
        );
    }
    return status;
}
