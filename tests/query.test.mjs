import assert from "node:assert/strict";
import { test } from "node:test";
import { Project } from "ts-morph";
import { prepareQueryOperations, restoreQueryOperations } from "../build/query.ts";

test("keeps standard operations and shared path parameters alongside QUERY", () => {
  const { spec, queryPaths } = prepareQueryOperations(`
paths:
  /channels/{id}:
    parameters: [{ name: id, in: path }]
    post: { operationId: createChannel }
    x-query: { operationId: queryChannel }
  /messages:
    get: { operationId: searchMessages }
`);

  assert.equal(queryPaths.size, 1);
  const [[temporaryPath, path]] = queryPaths;
  assert.equal(path, "/channels/{id}");
  assert.ok(!("x-query" in spec.paths[path]));
  assert.equal(spec.paths[path].post.operationId, "createChannel");
  assert.deepEqual(spec.paths[temporaryPath].parameters, spec.paths[path].parameters);
  assert.equal(spec.paths[temporaryPath].post.operationId, "queryChannel");

  const api = new Project({ useInMemoryFileSystem: true }).createSourceFile("api.ts", `
    function request(id) {
      const localVarPath = \`${temporaryPath}\`.replace("{id}", id);
      const localVarRequestOptions = { method: 'POST', ...options };
    }
    function create() {
      const localVarPath = \`${path}\`;
      const localVarRequestOptions = { method: 'POST' };
    }
  `);

  restoreQueryOperations(api, queryPaths);

  assert.ok(api.getFunctionOrThrow("request").getText().includes("`/channels/{id}`.replace"));
  assert.match(api.getFunctionOrThrow("request").getText(), /method: 'QUERY'/);
  assert.match(api.getFunctionOrThrow("create").getText(), /method: 'POST'/);
});

test("fails the build when the generator omits a QUERY operation", () => {
  const { queryPaths } = prepareQueryOperations("paths: { /messages: { x-query: { operationId: queryMessages } } }");
  const api = new Project({ useInMemoryFileSystem: true }).createSourceFile("api.ts", "");

  assert.throws(() => restoreQueryOperations(api, queryPaths), /Missing generated QUERY/);
});
