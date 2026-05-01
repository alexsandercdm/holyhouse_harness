declare const console: {
  log(message?: unknown, ...optionalParams: unknown[]): void;
  error(message?: unknown, ...optionalParams: unknown[]): void;
  warn(message?: unknown, ...optionalParams: unknown[]): void;
};

declare const process: {
  argv: string[];
  cwd(): string;
  execPath: string;
  exitCode?: number;
  stdin: NodeReadable;
};

type NodePathLike = string;
type NodeEncoding = "utf8";

interface NodeReadable extends AsyncIterable<string | Uint8Array> {
  isTTY?: boolean;
}

interface NodeWritable {
  isTTY?: boolean;
}

declare module "node:fs" {
  export function existsSync(path: NodePathLike): boolean;
  export function readFileSync(path: NodePathLike, encoding: NodeEncoding): string;
}

declare module "node:fs/promises" {
  export function appendFile(path: NodePathLike, data: string, encoding: NodeEncoding): Promise<void>;
  export function chmod(path: NodePathLike, mode: number): Promise<void>;
  export function mkdir(path: NodePathLike, options?: { recursive?: boolean }): Promise<string | undefined>;
  export function readFile(path: NodePathLike, encoding: NodeEncoding): Promise<string>;
  export function rename(oldPath: NodePathLike, newPath: NodePathLike): Promise<void>;
  export function rm(path: NodePathLike, options?: { recursive?: boolean; force?: boolean }): Promise<void>;
  export function writeFile(path: NodePathLike, data: string, encoding: NodeEncoding): Promise<void>;
}

declare module "node:path" {
  const path: {
    dirname(path: string): string;
    join(...paths: string[]): string;
    relative(from: string, to: string): string;
  };
  export default path;
}

declare module "node:process" {
  export const stdin: NodeReadable;
  export const stdout: NodeWritable;
}

declare module "node:readline/promises" {
  export function createInterface(options: { input: NodeReadable; output: NodeWritable }): {
    question(query: string): Promise<string>;
    close(): void;
  };
}
