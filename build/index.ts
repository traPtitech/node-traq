import { mkdir, writeFile } from "node:fs/promises";
import { prepareQueryOperations } from "./query";
import runCmdAsync from "./runCmdAsync";
import addApis from "./addApis";

const TRAQ_REF = process.env.TRAQ_REF || "master";
const SWAGGER_URL = `https://raw.githubusercontent.com/traPtitech/traQ/${encodeURIComponent(TRAQ_REF)}/docs/v3-api.yaml`;

const SPEC_PATH = "bin/openapi.yaml";
const GENERATED_FOLDER = "bin/generated";

const npx = process.platform === "win32" ? "npx.cmd" : "npx";

const generateCmd = [
    "openapi-generator-cli",
    "generate",
    "-i",
    `/local/${SPEC_PATH}`,
    "-g",
    "typescript-axios",
    "-o",
    `/local/${GENERATED_FOLDER}`, // docker container内のパスを指定
    "--skip-validate-spec",
    "--generate-alias-as-model",
    "--reserved-words-mappings public=public",
];

(async () => {
    try {
        const response = await fetch(SWAGGER_URL);
        if (!response.ok) {
            throw new Error(`Failed to fetch traQ OpenAPI spec: ${response.status}`);
        }

        const yaml = await response.text();
        const { spec, queryPaths } = prepareQueryOperations(yaml);
        await mkdir("bin", { recursive: true });
        await writeFile(SPEC_PATH, queryPaths.size ? JSON.stringify(spec) : yaml);

        await runCmdAsync(npx, generateCmd);
        await runCmdAsync("sudo", [
            "chown",
            "-R",
            `${process.getuid?.() ?? 1000}:${process.getgid?.() ?? 1000}`,
            "./bin",
        ]);

        console.log("Start adding Apis class...");
        await addApis(GENERATED_FOLDER, queryPaths);
        console.log("Finished adding Apis class");
    } catch (e) {
        console.error(e);
        process.exit(1);
    }
})();
