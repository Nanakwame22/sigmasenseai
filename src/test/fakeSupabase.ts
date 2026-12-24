// A stand-in for the Supabase client in tests. Every query is recorded in
// `calls`, and `respond` decides what each one returns, so a test can say
// "reading metric_data fails" or "this alert already exists" and then check
// exactly which writes were attempted. No network, no database.
export type Op = 'select' | 'insert' | 'update' | 'upsert' | 'delete';

export interface Call {
  table: string;
  op: Op;
  payload?: unknown;
  filters: Array<[string, ...unknown[]]>;
  single?: boolean;
}

export type Responder = (call: Call) => { data?: unknown; error?: unknown } | undefined;

export function fakeSupabase(respond: Responder = () => undefined) {
  const calls: Call[] = [];

  function from(table: string) {
    const call: Call = { table, op: 'select', filters: [] };
    let started = false;
    const builder: Record<string, unknown> = {};
    const chain = (name: string) => (...args: unknown[]) => {
      call.filters.push([name, ...args]);
      return builder;
    };
    for (const name of ['eq', 'neq', 'in', 'is', 'not', 'or', 'ilike', 'like', 'gte', 'lte', 'gt', 'lt', 'contains', 'order', 'limit', 'range']) {
      builder[name] = chain(name);
    }
    const write = (op: Op) => (payload?: unknown) => {
      call.op = op;
      call.payload = payload;
      started = true;
      return builder;
    };
    builder.insert = write('insert');
    builder.update = write('update');
    builder.upsert = (payload: unknown, opts?: unknown) => {
      write('upsert')(payload);
      if (opts) call.filters.push(['upsertOptions', opts]);
      return builder;
    };
    builder.delete = write('delete');
    // select() after a write just asks for the written rows back.
    builder.select = (cols?: unknown) => {
      if (!started) call.op = 'select';
      call.filters.push(['select', cols]);
      return builder;
    };
    builder.single = () => { call.single = true; return builder; };
    builder.maybeSingle = () => { call.single = true; return builder; };
    builder.then = (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => {
      calls.push(call);
      const res = respond(call) ?? {};
      return Promise.resolve({ data: res.data ?? (call.single ? null : []), error: res.error ?? null }).then(resolve, reject);
    };
    return builder;
  }

  const client = {
    from,
    rpc: async () => ({ data: null, error: null }),
    auth: { getUser: async () => ({ data: { user: { id: 'user-1' } } }) },
  };

  const writes = (table?: string) =>
    calls.filter(c => c.op !== 'select' && (!table || c.table === table));

  return { client, calls, writes };
}

/** True if a recorded call has filter `name` whose first argument is `field`. */
export function hasFilter(call: Call, name: string, field?: string) {
  return call.filters.some(f => f[0] === name && (field === undefined || f[1] === field));
}
