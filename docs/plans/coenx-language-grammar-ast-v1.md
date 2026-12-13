# Coenx authoring language v1: grammar and typed AST contract

**Document ID:** COX-LANG-001  
**Contract version:** 1.0.0  
**Status:** Engineering specification  
**Plan link:** S09, restricted authoring language and typed behavior  
**Tracker item:** COX-1.4  
**Reviewed:** 2026-12-13

## 1. Purpose and scope

This document defines the first versioned source-language and compiler-AST contract for the approved Coenx authoring surface.

The language is TypeScript-inspired, statically checked, deterministic and intentionally smaller than TypeScript. It is not a JavaScript runtime and is not compiled by transpiling to JavaScript. The compiler parses the approved syntax, resolves symbols and types, checks resource bounds, then lowers it to a Coenx-owned typed intermediate representation and bounded execution form.

CML remains the declarative scene, layout, asset and style format. The restricted source language expresses behavior and higher-level composition logic. Both surfaces compile into the same versioned composition model. The structured composition API is a machine-oriented third authoring surface over that same model, not a separate runtime.

This specification defines source version identity, grammar, type categories, typed AST envelope and node families, validation, resource limits, compiler boundaries, diagnostics, compatibility and the current prototype gap.

This is a design contract. It does not claim that the TypeScript-like parser, type checker, LSP or bytecode runtime has already been implemented.

## 2. Normative decisions

1. Language identifier: coenx-ts.
2. Language version: integer 1.
3. AST contract version: integer 1.
4. Source extension: .coenx.ts.
5. The source profile is a closed allowlist. Syntax not defined here is rejected.
6. Source text is never evaluated or loaded as a JavaScript module. Generated JavaScript is never executed.
7. Imports, dynamic imports, ambient globals, reflection, arbitrary host calls, filesystem access and network access are unavailable.
8. Execution is deterministic for a given input, state, seed and engine version.
9. Every program has an explicit execution budget. Loops, call depth, allocations and total execution steps are bounded.
10. CML and structured composition remain independently valid inputs to the common composition compiler. A source program cannot bypass that model or introduce unregistered runtime capabilities.

## 3. Version identity

Language, AST and composition schema versions are independent axes.

Compiler input must include a descriptor equivalent to:

~~~ts
interface CoenxSourceDescriptorV1 {
  language: "coenx-ts"
  languageVersion: 1
  astVersion: 1
  sourcePath: string
  entry: string
  sourceSha256: string
}
~~~

The descriptor is compiler input, not executable source syntax. Version identity must not depend on comments, filename guesses, the installed TypeScript version or package version.

Compiled output records language ID/version, AST version, compiler build, source hash, entry symbol, capability requirements, execution-budget profile and deterministic seed policy.

A missing or unsupported version is a validation error unless an explicit import/migration operation selects a documented legacy adapter. The compiler must not silently reinterpret future syntax as v1.

## 4. Lexical profile

- UTF-8 source; a BOM may be ignored only at the beginning.
- Case-sensitive ASCII identifiers matching [A-Za-z_$][A-Za-z0-9_$]*.
- Reserved keywords cannot be identifiers.
- Finite decimal numeric literals only. Hex, binary, octal, BigInt, NaN and Infinity literals are excluded.
- Single- or double-quoted strings with explicit escapes. Template literals and interpolation are excluded.
- Boolean and null literals are supported.
- Line and block comments are supported.
- The canonical formatter emits semicolons. Parser tolerance for omitted semicolons must not change statement meaning.
- Regular expressions, JSX, decorators, private fields and automatic-semicolon-insertion edge cases are excluded.

Whitespace and comments are semantically insignificant except inside strings.

## 5. Grammar

The grammar is an allowlist. It is not a promise to accept all TypeScript constructs resembling these productions.

~~~ebnf
SourceFile          ::= SourceElement* EOF ;
SourceElement       ::= VariableDeclaration
                      | FunctionDeclaration
                      | EntryDeclaration ;
EntryDeclaration    ::= "entry" Identifier ";" ;

VariableDeclaration ::= ("const" | "let") Identifier
                        TypeAnnotation? "=" Expression ";" ;
TypeAnnotation      ::= ":" Type ;
FunctionDeclaration ::= "function" Identifier
                        "(" ParameterList? ")" ReturnType? Block ;
ParameterList       ::= Parameter ("," Parameter)* ;
Parameter           ::= Identifier TypeAnnotation ;
ReturnType          ::= ":" Type ;

Type                ::= PrimitiveType | VectorType | EntityType
                      | EventType | ArrayType | RecordType ;
PrimitiveType       ::= "number" | "string" | "boolean" | "null" | "void" ;
VectorType          ::= "Vec2" | "Vec3" ;
EntityType          ::= "EntityRef" ;
EventType           ::= "Event" "<" EventKind ">" ;
EventKind           ::= "PointerEvent" | "KeyEvent" | "CollisionEvent"
                      | "TimerEvent" | "InputEvent" ;
ArrayType           ::= "ReadonlyArray" "<" Type ">" ;
RecordType          ::= "{" RecordField ("," RecordField)* ","? "}" ;
RecordField         ::= Identifier "?"? ":" Type ;

Block               ::= "{" Statement* "}" ;
Statement           ::= Block | VariableDeclaration | AssignmentStatement
                      | IfStatement | SwitchStatement | ForStatement
                      | ReturnStatement | ExpressionStatement ;
AssignmentStatement ::= Identifier ("=" | "+=" | "-=") Expression ";" ;
IfStatement         ::= "if" "(" Expression ")" Block
                        ("else" (Block | IfStatement))? ;
SwitchStatement     ::= "switch" "(" Expression ")" "{"
                        SwitchArm* DefaultArm? "}" ;
SwitchArm           ::= "case" Literal ":" Statement* ;
DefaultArm          ::= "default" ":" Statement* ;

ForStatement        ::= CountedFor | ForOf ;
CountedFor          ::= "for" "(" ("let" | "const") Identifier
                        "=" IntegerLiteral ";" Expression ";"
                        UpdateExpression ")" Block ;
ForOf               ::= "for" "(" "const" Identifier "of" Expression ")" Block ;
UpdateExpression    ::= Identifier ("++" | "--"
                      | "+=" IntegerLiteral | "-=" IntegerLiteral) ;
ReturnStatement     ::= "return" Expression? ";" ;
ExpressionStatement ::= ApprovedCallExpression ";" ;

Expression          ::= ConditionalExpression ;
ConditionalExpression
                    ::= LogicalExpression
                        ("?" Expression ":" Expression)? ;
LogicalExpression   ::= EqualityExpression
                        (("&&" | "||") EqualityExpression)* ;
EqualityExpression  ::= RelationalExpression
                        (("===" | "!==") RelationalExpression)* ;
RelationalExpression
                    ::= AdditiveExpression
                        (("<" | "<=" | ">" | ">=") AdditiveExpression)* ;
AdditiveExpression  ::= MultiplicativeExpression
                        (("+" | "-") MultiplicativeExpression)* ;
MultiplicativeExpression
                    ::= UnaryExpression
                        (("*" | "/" | "%") UnaryExpression)* ;
UnaryExpression     ::= ("!" | "+" | "-") UnaryExpression
                      | PostfixExpression ;
PostfixExpression   ::= PrimaryExpression MemberAccess* ;
MemberAccess        ::= "." Identifier | "[" IntegerLiteral "]" ;
PrimaryExpression   ::= Literal | Identifier | ArrayLiteral
                      | RecordLiteral | "(" Expression ")"
                      | ApprovedCallExpression ;
ApprovedCallExpression
                    ::= ApprovedBuiltinPath "(" ArgumentList? ")" ;
ApprovedBuiltinPath ::= "coenx" "." Identifier ("." Identifier)+ ;
ArgumentList        ::= Expression ("," Expression)* ;
ArrayLiteral        ::= "[" ArgumentList? "]" ;
RecordLiteral       ::= "{" RecordEntry ("," RecordEntry)* ","? "}" ;
RecordEntry         ::= Identifier ":" Expression ;
Literal             ::= NumberLiteral | StringLiteral
                      | "true" | "false" | "null" ;
IntegerLiteral      ::= "0" | NonZeroDigit Digit* ;
NumberLiteral       ::= IntegerLiteral ("." Digit+)? Exponent?
                      | "." Digit+ Exponent? ;
StringLiteral       ::= SingleQuotedString | DoubleQuotedString ;
SingleQuotedString  ::= "'" StringCharacter* "'" ;
DoubleQuotedString  ::= "\"" StringCharacter* "\"" ;
StringCharacter     ::= EscapeSequence | NonQuoteCharacter ;
EscapeSequence      ::= "\\\\" ("n" | "r" | "t" | "b" | "f" | "\\\\"
                      | "'" | "\"" | "u" HexDigit HexDigit HexDigit HexDigit) ;
Identifier          ::= IdentifierStart IdentifierPart* ;
IdentifierStart     ::= Letter | "_" | "$" ;
IdentifierPart      ::= IdentifierStart | Digit ;
Letter              ::= "A" | "B" | "C" | "D" | "E" | "F" | "G" | "H"
                      | "I" | "J" | "K" | "L" | "M" | "N" | "O" | "P"
                      | "Q" | "R" | "S" | "T" | "U" | "V" | "W" | "X"
                      | "Y" | "Z" | "a" | "b" | "c" | "d" | "e" | "f"
                      | "g" | "h" | "i" | "j" | "k" | "l" | "m" | "n"
                      | "o" | "p" | "q" | "r" | "s" | "t" | "u" | "v"
                      | "w" | "x" | "y" | "z" ;
Digit               ::= "0" | NonZeroDigit ;
NonZeroDigit        ::= "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" ;
HexDigit            ::= Digit | "a" | "b" | "c" | "d" | "e" | "f"
                      | "A" | "B" | "C" | "D" | "E" | "F" ;
Exponent            ::= ("e" | "E") ("+" | "-")? Digit+ ;
NonQuoteCharacter   ::= ? any scalar except the active quote, backslash,
                        carriage return, or line feed ? ;
~~~

### 5.1 Grammar interpretation

- The type checker and capability registry refine this grammar. A syntactically valid API call is rejected if its path is not registered for the current profile.
- Member access is allowed only on statically known record, vector, event or Coenx API types. Dynamic property names are not supported.
- Initial array indexing uses integer literals. Dynamic indexing requires a future version or a proven runtime bound.
- Record keys are static identifiers. Prototype-sensitive keys are invalid.
- Let bindings are local. Reassignment is permitted only through AssignmentStatement to a mutable local identifier; captured mutation, property mutation and shared mutable objects are excluded.
- Exactly one entry declaration is required, and it must match the compiler descriptor.
- Loops must have a proven static bound or an explicit runtime iteration ceiling.
- Switch selectors must be finite scalar or enum-like values, with deterministic matching and at most one default arm. V1 switch arms do not fall through; each arm terminates implicitly at its end.

## 6. Type system

The type checker is closed-world and rejects unknown or unresolved types.

| Type | Meaning | Runtime representation |
|---|---|---|
| number | Finite scalar | IEEE-754 binary64 with finite-value checks |
| string | Bounded UTF-8 text | Immutable string |
| boolean | Truth value | Boolean |
| null | Explicit absence | Null |
| void | No return value | No value |
| Vec2 / Vec3 | 2D / 3D vector | Fixed number of finite components |
| EntityRef | Entity handle in the current composition | Opaque entity ID, never a host object |
| Event<T> | Typed event payload | Immutable event record |
| ReadonlyArray<T> | Bounded immutable array | Length-limited value |
| Record | Fixed-key typed record | Immutable, schema-checked value |

Reject NaN, infinities, implicit string/number/boolean coercion, unsafe nullable use and incompatible assignment. There is no any/unknown escape hatch, arbitrary index signature or runtime reflection.

Functions are pure by default. Side effects occur only through explicitly declared Coenx APIs. Parameters and returns are statically typed; every call target is statically resolved. Function values, closures, dynamic dispatch, generators, async functions and arbitrary callbacks are excluded. Recursion is rejected in v1 unless a future revision defines a statically bounded form.

Arrays and records have bounded sizes. Arrays are immutable in the initial profile; state changes go through typed state APIs. Collection iteration is bounded by validated length and the execution budget.

## 7. Typed AST v1

The AST is compiler-owned. It is not source text, a JavaScript AST or a serialized copy of arbitrary user objects.

### 7.1 Program envelope

~~~ts
type SourceSpan = {
  start: number
  end: number
  startLine: number
  startColumn: number
  endLine: number
  endColumn: number
}

type ProgramV1 = {
  kind: "Program"
  language: "coenx-ts"
  languageVersion: 1
  astVersion: 1
  source: { path: string; sha256: string }
  entry: string
  body: Declaration[]
  requiredCapabilities: string[]
  span: SourceSpan
}
~~~

Offsets are half-open UTF-16 code-unit offsets for direct LSP mapping. Lines and columns are zero-based UTF-16 positions. Every span must be within the source document and have start less than or equal to end.

### 7.2 Declaration and statement nodes

~~~ts
type Declaration = VariableDeclarationNode | FunctionDeclarationNode
type Statement =
  | BlockStatementNode | VariableDeclarationNode | AssignmentStatementNode
  | IfStatementNode | SwitchStatementNode | ForStatementNode
  | ReturnStatementNode | ExpressionStatementNode

type VariableDeclarationNode = {
  kind: "VariableDeclaration"
  mutable: boolean
  name: string
  declaredType?: TypeNode
  initializer: ExpressionNode
  span: SourceSpan
}

type FunctionDeclarationNode = {
  kind: "FunctionDeclaration"
  name: string
  parameters: ParameterNode[]
  returnType: TypeNode
  body: BlockStatementNode
  effect: "pure" | "state" | "scene" | "input" | "physics" | "audio" | "host-message"
  span: SourceSpan
}

type ParameterNode = {
  kind: "Parameter"
  name: string
  type: TypeNode
  span: SourceSpan
}

type AssignmentStatementNode = {
  kind: "AssignmentStatement"
  target: IdentifierNode
  operator: "=" | "+=" | "-="
  value: ExpressionNode
  span: SourceSpan
}

type BlockStatementNode = {
  kind: "BlockStatement"
  body: Statement[]
  span: SourceSpan
}

type IfStatementNode = {
  kind: "IfStatement"
  test: ExpressionNode
  consequent: BlockStatementNode
  alternate?: BlockStatementNode | IfStatementNode
  span: SourceSpan
}

type SwitchStatementNode = {
  kind: "SwitchStatement"
  discriminant: ExpressionNode
  cases: Array<{ test: LiteralNode; body: Statement[] }>
  defaultBody?: Statement[]
  span: SourceSpan
}

type ForStatementNode = {
  kind: "ForStatement"
  mode: "counted" | "for-of"
  iterator: string
  iterableOrInitial: ExpressionNode
  test?: ExpressionNode
  update?: ExpressionNode
  body: BlockStatementNode
  maxIterations: number
  span: SourceSpan
}

type ReturnStatementNode = {
  kind: "ReturnStatement"
  argument?: ExpressionNode
  span: SourceSpan
}

type ExpressionStatementNode = {
  kind: "ExpressionStatement"
  expression: CoenxCallExpressionNode
  span: SourceSpan
}
~~~

### 7.3 Expression nodes

~~~ts
type ExpressionNode =
  | LiteralNode | IdentifierNode | ArrayExpressionNode
  | RecordExpressionNode | UnaryExpressionNode | BinaryExpressionNode
  | ConditionalExpressionNode | MemberExpressionNode
  | CoenxCallExpressionNode

type LiteralNode = {
  kind: "Literal"
  value: string | number | boolean | null
  span: SourceSpan
}

type IdentifierNode = {
  kind: "Identifier"
  name: string
  bindingId: string
  resolvedType: TypeNode
  span: SourceSpan
}

type ArrayExpressionNode = {
  kind: "ArrayExpression"
  elements: ExpressionNode[]
  elementType: TypeNode
  span: SourceSpan
}

type RecordExpressionNode = {
  kind: "RecordExpression"
  fields: Array<{ name: string; value: ExpressionNode }>
  resolvedType: TypeNode
  span: SourceSpan
}

type UnaryExpressionNode = {
  kind: "UnaryExpression"
  operator: "!" | "+" | "-"
  argument: ExpressionNode
  resolvedType: TypeNode
  span: SourceSpan
}

type BinaryExpressionNode = {
  kind: "BinaryExpression"
  operator: "&&" | "||" | "===" | "!==" | "<" | "<=" | ">" | ">="
    | "+" | "-" | "*" | "/" | "%"
  left: ExpressionNode
  right: ExpressionNode
  resolvedType: TypeNode
  span: SourceSpan
}

type ConditionalExpressionNode = {
  kind: "ConditionalExpression"
  test: ExpressionNode
  consequent: ExpressionNode
  alternate: ExpressionNode
  resolvedType: TypeNode
  span: SourceSpan
}

type MemberExpressionNode = {
  kind: "MemberExpression"
  object: ExpressionNode
  property: string | number
  computed: boolean
  resolvedType: TypeNode
  span: SourceSpan
}

type CoenxCallExpressionNode = {
  kind: "CoenxCallExpression"
  api: string
  capability: string
  arguments: ExpressionNode[]
  resolvedType: TypeNode
  effect: "pure" | "state" | "scene" | "input" | "physics" | "audio" | "host-message"
  span: SourceSpan
}
~~~

~~~ts
type TypeNode =
  | { kind: "PrimitiveType"; name: "number" | "string" | "boolean" | "null" | "void"; canonical: string; span: SourceSpan }
  | { kind: "VectorType"; name: "Vec2" | "Vec3"; canonical: string; span: SourceSpan }
  | { kind: "EntityRefType"; canonical: "EntityRef"; span: SourceSpan }
  | { kind: "EventType"; eventKind: "PointerEvent" | "KeyEvent" | "CollisionEvent" | "TimerEvent" | "InputEvent"; canonical: string; span: SourceSpan }
  | { kind: "ArrayType"; element: TypeNode; readonly: true; canonical: string; span: SourceSpan }
  | { kind: "RecordType"; fields: Array<{ name: string; optional: boolean; type: TypeNode }>; canonical: string; span: SourceSpan }
  | { kind: "FunctionType"; parameters: TypeNode[]; returns: TypeNode; effect: "pure" | "state" | "scene" | "input" | "physics" | "audio" | "host-message"; canonical: string; span: SourceSpan }
~~~

A TypeNode represents only built-in types, fixed record shapes, immutable arrays, event payloads, entity references and declared function signatures. It carries a canonical identity and source span. Any aliases are resolved before lowering and cannot create recursive or dynamically computed types.

After resolution/type-checking, the AST carries binding IDs, canonical types, capability/effect labels, loop bounds, budget references and precise source spans. It never carries executable JavaScript strings, host object references, arbitrary closures, filesystem paths, network clients or untrusted objects borrowed from the server process.

## 8. Built-in API boundary

Calls are accepted only when their exact path exists in the versioned Coenx API registry and the active execution profile grants the capability.

| API group | Intended operations | Effect |
|---|---|---|
| scene/entity | Read and update declared scene/entity properties | scene/state |
| transform | Query or set transforms using typed vectors/scalars | scene |
| timeline/animation | Schedule bounded deterministic animation | scene |
| input/events | Read typed events and register declared reactions | input/state |
| state | Read/write explicit scalar or record state | state |
| physics | Apply bounded forces/impulses and query permitted state | physics |
| audio | Trigger declared audio cues/tracks | audio |
| host messages | Emit schema-validated host-bridge messages | host-message |
| math/random | Deterministic math and seeded random | pure |

The canonical registry owns exact method names, argument/return schemas, effects, capabilities and examples. Documentation, LSP completion/hover/diagnostics/code actions and runtime validation must be derived from or checked against that same registry. Do not invent convenient API names.

Ambient Math.random, Date, timers, performance clocks, environment variables and process state are not deterministic built-ins. Seeded randomness is an explicit Coenx API and part of replay state.

## 9. Static validation and execution safety

Before execution, a program must pass:
1. source-size and lexical validation;
2. grammar parsing with unknown syntax rejected;
3. symbol resolution with duplicate and unknown bindings rejected;
4. type checking without implicit any or unchecked casts;
5. API allowlist and capability checks;
6. control-flow validation, including all-path return checks;
7. bounded loop, call-depth and aggregate instruction-budget validation;
8. array, record, string and aggregate allocation limits;
9. determinism validation excluding ambient clock/random/system dependencies;
10. lowering to a versioned typed representation that does not embed source for evaluation.

The explicit execution budget contains at least:
- maximum VM instructions/fuel;
- maximum call depth;
- maximum loop iterations per loop and in aggregate;
- maximum collection length;
- maximum aggregate value/string bytes;
- maximum scheduled timeline events;
- maximum state writes per frame.

A missing budget is a compile failure. Exhaustion produces a deterministic typed error and terminates the script invocation. It cannot silently skip arbitrary statements and continue in an unknown state.

V1 prohibits imports/requires, DOM/browser/Node/Deno/Bun/process globals, filesystem/network/sockets/environment/device access, eval/Function/dynamic modules/reflection, async/await/arbitrary promises/workers/generators/microtasks, classes/constructors/prototype mutation/proxies/symbols/decorators, unbounded while/do loops or recursion, ambient time/random, nondeterministic iteration order, arbitrary callbacks and dynamically selected call targets.

## 10. Compiler pipeline

1. Decode source using the declared language version.
2. Tokenize and parse syntax nodes.
3. Resolve symbols and the entry point.
4. Resolve API paths against the capability registry.
5. Type-check and annotate the AST.
6. Check determinism and resource constraints.
7. Lower to Coenx typed IR.
8. Validate IR against AST/IR schema v1.
9. Produce bounded instructions and a verification report tied to source hash, compiler version and capability-registry version.
10. Execute only through the Coenx runtime with declared budget and seeded state.

There is no stage that runs transpiled JavaScript, uses eval, dynamically imports user source or grants host runtime globals.

## 11. Diagnostics

Every diagnostic contains a stable code, severity, human-readable message, source span and optional related spans, version/capability ID or safe deterministic fix metadata.

Unknown syntax, unsupported APIs, version mismatch, type mismatch, invalid control flow, nondeterminism and budget violations produce distinct diagnostic classes. Errors are never reported as successful partial compilation.

LSP and CLI diagnostics use the same compiler diagnostics and source-span convention. LSP metadata is generated from the same API registry used by the compiler, not maintained in a separate list.

## 12. Compatibility and evolution

- Language v1, AST v1 and composition schema v1 are separate version axes.
- A source-language version change requires a new grammar/profile and conformance fixtures.
- A breaking AST shape change requires a new AST version.
- Unsupported future versions fail with an actionable message.
- Compatibility adapters are explicit and one-way.
- No automatic rewrite of a user's source file is allowed.
- Compiled composition declares its composition schema version independently.
- Existing .coenx4 packages remain readable through their own versioned container/schema path. The language compiler does not mutate them in place.

## 13. Current prototype boundary

The current code must not be mistaken for the complete language specified here.

Observed implementation:
- packages/coenx-video/src/format/script.ts exports parseCoenxScript.
- ScriptLiteralParser accepts bounded literal objects, arrays, strings, numbers, booleans and null; it does not parse general TypeScript statements/declarations.
- The parser unwraps an export-default or module.exports wrapper, then reads state and events.
- Limits include 512 KiB source, 24 levels of literal nesting, 20,000 characters per string, 2,000 array items, 128 state values, 500 events, expression depth 16 and 1-24 operands for logical and/or expressions.
- The expression converter currently accepts literal, state, a limited event-key set, not, and/or, contains and comparison operators.
- The action converter currently accepts set, increment, goto, show, hide, feedback, playAudio and emit.
- packages/coenx-video/src/model/types.ts defines a broader composition expression/action model: arithmetic, min/max/concat, numeric unary operators, clamp, random and conditional expressions; hover/drag/collision triggers; gotoFrame, run, setNode and impulse actions.
- The parser subset and model type unions are not yet a canonical reconciled .coenx.ts executable AST.
- packages/coenx-video/src/format/compiler.ts compiles CML input to VideoComposition. It is not the restricted TypeScript parser/type-checker.

This document closes the design/contract documentation task only. Parser/type-checker implementation, LSP, generated API metadata, runtime budgets and conformance testing remain later implementation work.

## 14. Implementation conformance tests

The eventual implementation must test:
- every grammar production and each excluded syntax family;
- all supported type rules and errors;
- unknown identifiers and API paths;
- registry-derived type/effect/capability metadata for every call;
- static and runtime loop/call budget enforcement;
- deterministic replay for the same seed/state/input sequence;
- correct UTF-16 LSP diagnostic spans;
- fail-closed unsupported source/AST versions;
- proof that neither source nor transpiled JavaScript is evaluated;
- equivalence with CML/structured composition for shared features.

## 15. Source references

- Approved decision: docs/plans/coenx-canvas-first-interactive-simulation-plan.md, S09.
- Current literal parser: packages/coenx-video/src/format/script.ts.
- Current CML compiler: packages/coenx-video/src/format/compiler.ts.
- Current composition AST fragments: packages/coenx-video/src/model/types.ts.
- Follow-on implementation: COX-6.2 parser/type-checker/AST lowering, COX-6.3 active LSP, COX-6.5 language/API docs.

---

**COX-1.4 completion boundary:** this versioned grammar and AST contract is the design deliverable. It does not mark the parser, type checker, LSP or interpreter as implemented.
