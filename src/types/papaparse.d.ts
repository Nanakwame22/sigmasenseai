// Minimal types for the parts of papaparse the app uses (Papa.parse with a
// File and callbacks). The package ships no types of its own.
declare module 'papaparse' {
  export interface ParseError {
    type: string;
    code: string;
    message: string;
    row?: number;
  }

  export interface ParseResult<T> {
    data: T[];
    errors: ParseError[];
    meta: { fields?: string[]; delimiter: string; aborted: boolean; truncated: boolean };
  }

  export interface ParseConfig<T> {
    header?: boolean;
    skipEmptyLines?: boolean | 'greedy';
    dynamicTyping?: boolean;
    complete?: (results: ParseResult<T>) => void;
    error?: (error: Error) => void;
  }

  export function parse<T = Record<string, unknown>>(input: File | string, config: ParseConfig<T>): void;

  const Papa: { parse: typeof parse };
  export default Papa;
}
