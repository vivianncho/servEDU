export type Ok<T extends object = object> = { ok: true } & T;
export type Err = { ok: false; error: string };
export type Result<T extends object = object> = Ok<T> | Err;

export const ok = <T extends object>(v: T = {} as T): Ok<T> => ({ ok: true, ...v });
export const err = (error: string): Err => ({ ok: false, error });
