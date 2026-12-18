/** Why an input was rejected. `code` is for branching, `message` is plain words for the reader. */
export interface NetError {
  code: string;
  message: string;
}

export type Failure = { ok: false; error: NetError };
export type Parsed<Value> = { ok: true; value: Value } | Failure;

export const ok = <Value>(value: Value): Parsed<Value> => ({ ok: true, value });

export const fail = (error: NetError): Failure => ({ ok: false, error });

export const isFailure = <Value>(result: Parsed<Value>): result is Failure => !result.ok;
