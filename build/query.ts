import { SourceFile, SyntaxKind } from "ts-morph"
import { parse } from "yaml"

type PathItem = Record<string, unknown>

export function prepareQueryOperations(yaml: string) {
  const spec: { paths: Record<string, PathItem> } = parse(yaml)
  const queryPaths = new Map<string, string>()

  for (const [path, item] of Object.entries(spec.paths)) {
    if (!path.startsWith("/") || !("x-query" in item)) continue

    // OpenAPI 3.0 の POST として生成し、同じパスの本来の POST と区別する。
    const temporaryPath = `/__query${path}`
    if (temporaryPath in spec.paths) {
      throw new Error(`Conflicting QUERY path: ${temporaryPath}`)
    }

    spec.paths[temporaryPath] = {
      parameters: item.parameters,
      post: item["x-query"],
    }

    delete item["x-query"]
    queryPaths.set(temporaryPath, path)
  }

  return { spec, queryPaths }
}

export function restoreQueryOperations(api: SourceFile, queryPaths: ReadonlyMap<string, string>) {
  if (!queryPaths.size) return

  const pending = new Map(queryPaths)

  for (const literal of api.getDescendantsOfKind(SyntaxKind.NoSubstitutionTemplateLiteral)) {
    const temporaryPath = literal.getLiteralText()
    const path = queryPaths.get(temporaryPath)
    if (!path) continue

    const block = literal.getFirstAncestorByKindOrThrow(SyntaxKind.Block)
    const method = block.getVariableDeclarationOrThrow("localVarRequestOptions")
      .getInitializerIfKindOrThrow(SyntaxKind.ObjectLiteralExpression)
      .getPropertyOrThrow("method")
      .asKindOrThrow(SyntaxKind.PropertyAssignment)

    method.setInitializer("'QUERY'")
    literal.setLiteralValue(path)
    pending.delete(temporaryPath)
  }

  if (pending.size) {
    throw new Error(`Missing generated QUERY operations: ${[...pending.keys()].join(", ")}`)
  }
}
