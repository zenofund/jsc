import * as fs from 'fs';
import * as path from 'path';
import * as ts from 'typescript';

const backendSrc = path.resolve(__dirname, '..', '..');
const repoRoot = path.resolve(backendSrc, '..', '..', '..');
const modulesRoot = path.join(backendSrc, 'modules');
const auditDtoPath = path.join(
  modulesRoot,
  'audit',
  'dto',
  'audit.dto.ts',
);
const presentationPath = path.join(
  repoRoot,
  'src',
  'lib',
  'audit-event-presentation.ts',
);

const readSource = (filePath: string) =>
  ts.createSourceFile(
    filePath,
    fs.readFileSync(filePath, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );

const getDecoratorName = (decorator: ts.Decorator) => {
  const expression = decorator.expression;
  const name = ts.isCallExpression(expression) ? expression.expression : expression;
  return ts.isIdentifier(name) ? name.text : name.getText();
};

const getDecorators = (node: ts.Node) =>
  ts.canHaveDecorators(node) ? ts.getDecorators(node) || [] : [];

const listTypeScriptFiles = (directory: string): string[] =>
  fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const filePath = path.join(directory, entry.name);
    if (entry.isDirectory()) return listTypeScriptFiles(filePath);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts')
      ? [filePath]
      : [];
  });

describe('audit event coverage', () => {
  it('requires an explicit audit event or deliberate skip for every mutation route', () => {
    const uncoveredRoutes: string[] = [];

    for (const filePath of listTypeScriptFiles(modulesRoot).filter((file) =>
      file.endsWith('.controller.ts'),
    )) {
      const source = readSource(filePath);
      const visit = (node: ts.Node) => {
        if (ts.isClassDeclaration(node)) {
          const classDecorators = getDecorators(node).map(getDecoratorName);
          const classHasPolicy = classDecorators.some((name) =>
            ['AuditEvent', 'SkipAudit'].includes(name),
          );
          for (const member of node.members) {
            if (!ts.isMethodDeclaration(member)) continue;
            const methodDecorators = getDecorators(member);
            const routeDecorator = methodDecorators
              .map(getDecoratorName)
              .find((name) => ['Post', 'Put', 'Patch', 'Delete'].includes(name));
            if (!routeDecorator) continue;

            const methodHasPolicy = methodDecorators.some((decorator) =>
              ['AuditEvent', 'SkipAudit'].includes(getDecoratorName(decorator)),
            );
            if (!classHasPolicy && !methodHasPolicy) {
              const { line } = source.getLineAndCharacterOfPosition(member.getStart());
              uncoveredRoutes.push(
                `${path.relative(modulesRoot, filePath)}:${line + 1}`,
              );
            }
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(source);
    }

    expect(uncoveredRoutes).toEqual([]);
  });

  it('requires event types on all direct service audit writes', () => {
    const untypedWrites: string[] = [];
    for (const filePath of listTypeScriptFiles(modulesRoot)) {
      const source = readSource(filePath);
      const visit = (node: ts.Node) => {
        if (
          ts.isCallExpression(node) &&
          ts.isPropertyAccessExpression(node.expression) &&
          node.expression.name.text === 'log' &&
          /auditService/i.test(node.expression.expression.getText(source)) &&
          ts.isObjectLiteralExpression(node.arguments[0])
        ) {
          const hasEventType = node.arguments[0].properties.some(
            (property) =>
              ts.isPropertyAssignment(property) &&
              property.name.getText(source).replace(/['"]/g, '') === 'eventType',
          );
          if (!hasEventType) {
            const { line } = source.getLineAndCharacterOfPosition(node.getStart());
            untypedWrites.push(`${path.relative(modulesRoot, filePath)}:${line + 1}`);
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(source);
    }

    expect(untypedWrites).toEqual([]);
  });

  it('requires a presentation for every declared event type', () => {
    const dtoSource = readSource(auditDtoPath);
    const eventTypes = new Set<string>();
    const findEnum = (node: ts.Node) => {
      if (ts.isEnumDeclaration(node) && node.name.text === 'AuditEventType') {
        for (const member of node.members) {
          if (member.initializer && ts.isStringLiteral(member.initializer)) {
            eventTypes.add(member.initializer.text);
          }
        }
      }
      ts.forEachChild(node, findEnum);
    };
    findEnum(dtoSource);

    const presentationSource = readSource(presentationPath);
    const presentationTypes = new Set<string>();
    const findDefinitions = (node: ts.Node) => {
      if (
        ts.isVariableDeclaration(node) &&
        ts.isIdentifier(node.name) &&
        node.name.text === 'eventDefinitions' &&
        node.initializer &&
        ts.isObjectLiteralExpression(node.initializer)
      ) {
        for (const property of node.initializer.properties) {
          if (
            ts.isPropertyAssignment(property) &&
            (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name))
          ) {
            presentationTypes.add(property.name.text);
          }
        }
      }
      ts.forEachChild(node, findDefinitions);
    };
    findDefinitions(presentationSource);

    expect([...eventTypes].filter((type) => !presentationTypes.has(type))).toEqual([]);
  });
});
