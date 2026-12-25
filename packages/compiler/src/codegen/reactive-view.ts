import type { NodePath, PluginObj, types as BabelTypes } from "@babel/core";

type Types = typeof BabelTypes;
type Reader = () => BabelTypes.Expression;

/**
 * Keeps values read in `view` live. `view` runs once, so `({ state })` or
 * `const label = ctx.name.trim()` would otherwise hold their first value.
 *
 * - Destructured values become member reads: `state` -> `_view.state`.
 * - A `const` computed from live values becomes a memo: `label` -> `label()`.
 * - `return ready ? <A /> : <B />` and `if (!ready) return <A />` switch when
 *   the condition changes.
 *
 * The same applies to each `<Each>` row. POLYPH420 reports what this cannot
 * handle, such as `let` and loops.
 */
export function reactiveViewPlugin(
  { types: t }: { types: Types },
  options: { readonly moduleName: string },
): PluginObj {
  return {
    name: "polyph-reactive-view",
    visitor: {
      Program(program) {
        let memoName: string | undefined;
        const memo = (expression: BabelTypes.Expression) => {
          if (!memoName) {
            const local = program.scope.generateUidIdentifier("memo");
            memoName = local.name;
            program.unshiftContainer("body", [
              t.importDeclaration(
                [t.importSpecifier(local, t.identifier("memo"))],
                t.stringLiteral(options.moduleName),
              ),
            ]);
          }
          return t.callExpression(t.identifier(memoName), [
            t.arrowFunctionExpression([], expression),
          ]);
        };
        const scopes = new ReactiveScopeRewriter(t, memo);

        program.traverse({
          CallExpression(call) {
            const view = findComponentView(call);
            if (view) scopes.rewrite(view);
          },
          JSXElement(element) {
            const row = findEachRow(element);
            if (row) scopes.rewrite(row);
          },
        });
      },
    },
  };
}

function findComponentView(
  call: NodePath<BabelTypes.CallExpression>,
): NodePath<BabelTypes.Function> | undefined {
  if (!call.get("callee").isIdentifier({ name: "component" })) return undefined;
  const definition = call.get("arguments")[1];
  if (!definition?.isObjectExpression()) return undefined;

  for (const property of definition.get("properties")) {
    if (property.isSpreadElement()) continue;
    const key = property.get("key") as NodePath;
    if (!key.isIdentifier({ name: "view" })) continue;
    if (property.isObjectMethod()) return property;
    const value = property.get("value") as NodePath;
    return value.isFunction() ? value : undefined;
  }
  return undefined;
}

function findEachRow(
  element: NodePath<BabelTypes.JSXElement>,
): NodePath<BabelTypes.Function> | undefined {
  const tag = element.get("openingElement").get("name");
  if (!tag.isJSXIdentifier({ name: "Each" })) return undefined;
  for (const child of element.get("children")) {
    if (!child.isJSXExpressionContainer()) continue;
    const expression = child.get("expression") as NodePath;
    if (expression.isFunction()) return expression;
  }
  return undefined;
}

function toStatements(node: BabelTypes.Statement): BabelTypes.Statement[] {
  return node.type === "BlockStatement" ? node.body : [node];
}

function endsWithReturn(node: BabelTypes.Statement): boolean {
  const last = toStatements(node).at(-1);
  if (last?.type === "IfStatement") {
    return Boolean(
      last.alternate &&
        endsWithReturn(last.consequent) &&
        endsWithReturn(last.alternate),
    );
  }
  return last?.type === "ReturnStatement";
}

class ReactiveScopeRewriter {
  constructor(
    private readonly t: Types,
    private readonly memo: (
      expression: BabelTypes.Expression,
    ) => BabelTypes.Expression,
  ) {}

  rewrite(fn: NodePath<BabelTypes.Function>): void {
    const live = new Set<string>();
    this.rewriteParameter(fn, live);

    this.rewriteBody(fn, live);
  }

  private rewriteBody(
    fn: NodePath<BabelTypes.Function>,
    live: Set<string>,
  ): void {
    const body = fn.get("body") as NodePath;
    if (body.isExpression()) {
      this.rewriteReturned(body, live);
      return;
    }
    if (!body.isBlockStatement()) return;

    for (const statement of body.get("body")) {
      if (statement.isVariableDeclaration({ kind: "const" })) {
        for (const declarator of statement.get("declarations")) {
          this.rewriteConst(declarator, live);
        }
      } else if (statement.isReturnStatement()) {
        const returned = statement.get("argument");
        if (returned.isExpression()) this.rewriteReturned(returned, live);
      } else if (
        statement.isIfStatement() &&
        this.readsLiveValue(statement.get("test"), live)
      ) {
        this.rewriteEarlyReturn(statement, live);
        return;
      }
    }
  }

  /** The JSX transform re-evaluates conditions only inside JSX. */
  private rewriteReturned(
    returned: NodePath<BabelTypes.Expression>,
    live: ReadonlySet<string>,
  ): void {
    if (returned.isJSXElement() || returned.isJSXFragment()) return;
    if (!this.readsLiveValue(returned, live)) return;
    returned.replaceWith(this.fragment(returned.node));
  }

  /** `if (a) return b; rest` -> `return <>{a ? b : (() => { rest })()}</>`. */
  private rewriteEarlyReturn(
    statement: NodePath<BabelTypes.IfStatement>,
    live: Set<string>,
  ): void {
    const { t } = this;
    const { test, consequent, alternate } = statement.node;
    const following = statement.getAllNextSiblings();
    if (
      !endsWithReturn(consequent) ||
      (alternate && !endsWithReturn(alternate)) ||
      following.some((sibling) => sibling.isFunctionDeclaration())
    ) {
      return;
    }

    const rest = alternate
      ? toStatements(alternate)
      : following.map((sibling) => sibling.node as BabelTypes.Statement);
    const branches = [toStatements(consequent), rest].map((statements) =>
      t.arrowFunctionExpression([], t.blockStatement(statements)),
    );
    for (const sibling of following) sibling.remove();
    const [returnStatement] = statement.replaceWith(
      t.returnStatement(
        this.fragment(
          t.conditionalExpression(
            test,
            t.callExpression(branches[0]!, []),
            t.callExpression(branches[1]!, []),
          ),
        ),
      ),
    );
    returnStatement.scope.crawl();
    returnStatement.traverse({
      ArrowFunctionExpression: (branch) => {
        branch.skip();
        if (branches.includes(branch.node)) this.rewriteBody(branch, live);
      },
    });
  }

  private fragment(expression: BabelTypes.Expression): BabelTypes.JSXFragment {
    const { t } = this;
    return t.jsxFragment(t.jsxOpeningFragment(), t.jsxClosingFragment(), [
      t.jsxExpressionContainer(expression),
    ]);
  }

  private rewriteParameter(
    fn: NodePath<BabelTypes.Function>,
    live: Set<string>,
  ): void {
    const parameter = fn.get("params")[0];
    if (!parameter) return;
    if (parameter.isIdentifier()) {
      live.add(parameter.node.name);
      return;
    }
    if (!parameter.isObjectPattern()) return;

    const source = fn.scope.generateUidIdentifier("view");
    const readers = this.collectReaders(parameter.node, () =>
      this.t.cloneNode(source),
    );
    if (!readers || !this.canReplaceAll(fn, readers.keys())) return;

    for (const [name, read] of readers) {
      this.replaceReferences(fn, name, read);
    }
    live.add(source.name);
    parameter.replaceWith(source);
    fn.scope.crawl();
  }

  private rewriteConst(
    declarator: NodePath<BabelTypes.VariableDeclarator>,
    live: Set<string>,
  ): void {
    const init = declarator.get("init");
    if (!init.isExpression() || !this.readsLiveValue(init, live)) return;
    const scope = declarator.scope;
    const id = declarator.get("id");

    if (id.isIdentifier()) {
      const { name } = id.node;
      if (init.isJSXElement() || init.isJSXFragment()) return;
      if (!this.canReplaceAll(declarator, [name])) return;
      this.replaceReferences(declarator, name, () =>
        this.t.callExpression(this.t.identifier(name), []),
      );
      init.replaceWith(this.memo(init.node));
      live.add(name);
      return;
    }

    if (!id.isObjectPattern() && !id.isArrayPattern()) return;
    const source = scope.generateUidIdentifier("live");
    const readers = this.collectReaders(id.node, () =>
      this.t.callExpression(this.t.cloneNode(source), []),
    );
    if (!readers || !this.canReplaceAll(declarator, readers.keys())) return;
    for (const [name, read] of readers) {
      this.replaceReferences(declarator, name, read);
    }
    id.replaceWith(source);
    init.replaceWith(this.memo(init.node));
    live.add(source.name);
    scope.crawl();
  }

  /** How to read each name a pattern binds, or nothing for rest patterns. */
  private collectReaders(
    pattern: BabelTypes.ObjectPattern | BabelTypes.ArrayPattern,
    source: Reader,
    readers = new Map<string, Reader>(),
  ): Map<string, Reader> | undefined {
    const { t } = this;
    const targets: Array<readonly [BabelTypes.Node, Reader]> = [];

    if (t.isObjectPattern(pattern)) {
      for (const property of pattern.properties) {
        if (t.isRestElement(property)) return undefined;
        const { key, computed } = property;
        if (!t.isExpression(key)) return undefined;
        targets.push([
          property.value,
          () =>
            t.memberExpression(
              source(),
              t.cloneNode(key),
              computed || !t.isIdentifier(key),
            ),
        ]);
      }
    } else {
      for (const [index, element] of pattern.elements.entries()) {
        if (!element) continue;
        targets.push([
          element,
          () => t.memberExpression(source(), t.numericLiteral(index), true),
        ]);
      }
    }

    for (const [target, read] of targets) {
      if (!this.collectTarget(target, read, readers)) return undefined;
    }
    return readers;
  }

  private collectTarget(
    target: BabelTypes.Node,
    read: Reader,
    readers: Map<string, Reader>,
  ): boolean {
    const { t } = this;
    if (t.isIdentifier(target)) {
      readers.set(target.name, read);
      return true;
    }
    if (t.isAssignmentPattern(target)) {
      const withDefault = () =>
        t.conditionalExpression(
          t.binaryExpression("===", read(), t.unaryExpression("void", t.numericLiteral(0))),
          t.cloneNode(target.right),
          read(),
        );
      return this.collectTarget(target.left, withDefault, readers);
    }
    if (t.isObjectPattern(target) || t.isArrayPattern(target)) {
      return this.collectReaders(target, read, readers) !== undefined;
    }
    return false;
  }

  private canReplaceAll(path: NodePath, names: Iterable<string>): boolean {
    for (const name of names) {
      const binding = path.scope.getBinding(name);
      if (!binding || !binding.constant) return false;
      if (binding.referencePaths.some((reference) => reference.isJSXIdentifier())) {
        return false;
      }
    }
    return true;
  }

  private replaceReferences(path: NodePath, name: string, read: Reader): void {
    const binding = path.scope.getBinding(name);
    for (const reference of binding?.referencePaths ?? []) {
      if (reference.findParent((parent) => parent.isTSType())) continue;
      const { parentPath } = reference;
      if (parentPath?.isObjectProperty({ shorthand: true })) {
        parentPath.node.shorthand = false;
      }
      reference.replaceWith(read());
    }
  }

  /**
   * Whether evaluating `expression` reads a live value. Functions run later, so
   * they count only when passed to a call, as in `items.filter(...)`.
   */
  private readsLiveValue(
    expression: NodePath<BabelTypes.Expression>,
    live: ReadonlySet<string>,
  ): boolean {
    if (expression.isFunction()) return false;
    if (expression.isIdentifier()) return live.has(expression.node.name);
    let found = false;
    expression.traverse({
      Function(fn) {
        if (!fn.parentPath.isCallExpression()) fn.skip();
      },
      Identifier(identifier) {
        if (!identifier.isReferencedIdentifier()) return;
        if (!live.has(identifier.node.name)) return;
        found = true;
        identifier.stop();
      },
    });
    return found;
  }
}
