import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { execSync } from "node:child_process";
import path from "node:path";
import ts from "typescript";

const root = process.cwd();
const files = ["index.ts", "cli.ts"];

await mkdir(path.join(root, "dist"), { recursive: true });
execSync("node_modules/.bin/tsc --noEmit", { stdio: "inherit" });

for (const file of files) {
  const sourcePath = path.join(root, "src", file);
  const source = await readFile(sourcePath, "utf8");
  const result = ts.transpileModule(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2023,
      module: ts.ModuleKind.NodeNext,
      moduleResolution: ts.ModuleResolutionKind.NodeNext,
      esModuleInterop: true,
      strict: true,
      sourceMap: false
    },
    fileName: sourcePath.replace(/\.ts$/, ".mts"),
    reportDiagnostics: true
  });

  const diagnostics = result.diagnostics ?? [];
  const errors = diagnostics.filter((diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error);
  if (errors.length > 0) {
    const formatted = ts.formatDiagnosticsWithColorAndContext(errors, {
      getCanonicalFileName: (name) => name,
      getCurrentDirectory: () => root,
      getNewLine: () => "\n"
    });
    throw new Error(formatted);
  }

  const outFile = path.join(root, "dist", file.replace(/\.ts$/, ".js"));
  await writeFile(outFile, result.outputText, "utf8");
}

execSync("node_modules/.bin/tsc --declaration --emitDeclarationOnly", { stdio: "inherit" });
await chmod(path.join(root, "dist", "cli.js"), 0o755);
