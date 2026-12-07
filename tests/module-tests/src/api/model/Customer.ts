/** The sample API's JSON shapes. Types only: nothing checks them at run time. */

/** The API's statuses. */
export const CUSTOMER_STATUSES = ['active', 'inactive'] as const;

export type CustomerStatus = (typeof CUSTOMER_STATUSES)[number];

/** An entry as the API returns it. */
export type Customer = {
    id: number;
    name: string;
    email: string;
    status: CustomerStatus;
};

/** A POST / PUT body; status defaults to "active". */
export type CustomerInput = {
    name: string;
    email: string;
    status?: CustomerStatus;
};

/**
 * A status from a feature, checked.
 *
 * @throws Error if it is not a known status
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
