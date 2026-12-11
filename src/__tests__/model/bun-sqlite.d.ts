// The slice of bun:sqlite the model tests use. Declared here rather than
// pulling in @types/bun, whose globals clash with @cloudflare/workers-types.
declare module "bun:sqlite" {
  export type SQLQueryBindings =
    string | number | bigint | boolean | null | Uint8Array;

  export interface Statement {
    all: (...params: Array<SQLQueryBindings>) => Array<unknown>;
    get: (...params: Array<SQLQueryBindings>) => unknown;
    values: (...params: Array<SQLQueryBindings>) => Array<Array<unknown>>;
  }

  export class Database {
    constructor(filename?: string);
    query: (sql: string) => Statement;
    exec: (sql: string) => void;
    transaction: <T>(fn: () => T) => () => T;
    close: () => void;
  }
}
