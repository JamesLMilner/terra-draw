import { execFileSync } from "node:child_process";
import { globSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { defineConfig } from "rolldown";

const require = createRequire(import.meta.url);
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const dependencies = Object.keys({
	...pkg.dependencies,
	...pkg.peerDependencies,
});

const bundle = defineConfig({
	input: resolve(pkg.source),
	external: (id) =>
		dependencies.some(
			(dependency) => id === dependency || id.startsWith(`${dependency}/`),
		),
	transform: {
		target: "es2015",
		// Match the class field semantics of the previous TypeScript build.
		assumptions: { setPublicClassFields: false },
		typescript: { removeClassFieldsWithoutInitializer: false },
	},
});

const output = {
	esModule: false,
	generatedCode: { symbols: false },
	sourcemap: true,
	minify: true,
};

const modern = defineConfig({
	...bundle,
	output: { ...output, file: pkg.exports.default, format: "es" },
	watch: { watcher: { usePolling: true, pollInterval: 250 } },
	checks: { bundlerTimings: false },
	plugins: [
		{
			name: "typescript-declarations",
			buildEnd(error) {
				if (error) return;

				execFileSync(
					process.execPath,
					[
						require.resolve("typescript/bin/tsc"),
						"--emitDeclarationOnly",
						"--skipLibCheck",
					],
					{ stdio: "inherit" },
				);

				// TypeScript leaves outputs from previously included source files in dist.
				const dist = dirname(pkg.types);
				const staleFiles = globSync(
					["**/*.spec.*", "**/*.benchmark.*", "test", "benchmark"],
					{ cwd: dist },
				);
				for (const file of staleFiles) {
					rmSync(resolve(dist, file), { force: true, recursive: true });
				}
			},
		},
	],
});

export default defineConfig(
	process.env.TERRA_DRAW_WATCH
		? [modern]
		: [
				modern,
				{
					...bundle,
					output: [
						{ ...output, file: pkg.main, format: "cjs" },
						{ ...output, file: pkg.module, format: "es" },
						{
							...output,
							file: pkg.unpkg,
							format: "umd",
							name: pkg.name.replace(/-([a-z])/g, (_, letter) =>
								letter.toUpperCase(),
							),
							globals: { "terra-draw": "terraDraw", leaflet: "leaflet" },
						},
					],
				},
			],
);
