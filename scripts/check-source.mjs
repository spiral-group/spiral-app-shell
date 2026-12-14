/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

The checks a module must pass before it may be a post — a mirror of the
orchestrator's `generator::check_source`, shared by the generator harness
(gen-eval) and the catalogue packer (catalog-pack), so a template is held
to exactly what a model's module is.
*/
import { transform } from "sucrase";
import ts from "typescript";

// Mirror of the orchestrator's `generator::check_source`.
export const ALLOWED = ["react", "@spiral/sdk", "@spiral/ui", "@spiral/play"];
const SDK = ["Spiral", "useSharedState", "useOwnState", "useRoomMembers", "useNow", "useSpiralContext", "useViewport", "useFrame", "useSound", "useHaptic", "useExpand", "summary", "OWNED_NAMESPACE", "useSeats", "useLeaderboard", "useChanged", "useSealed"];
const PLAY = ["strokePath", "fitCanvas", "animate", "burst", "crossings", "EASE", "spring"];
const UI = ["Text", "Button", "Choice", "Check", "Counter", "Row", "List", "Progress", "Avatar", "Meta", "Input", "Stack", "Fill", "Grid", "Square", "Hero", "Only", "Board", "Card", "Swatch", "accent", "Leaderboard", "Scene", "Picker"];
const FORBIDDEN = ["fetch(", "XMLHttpRequest", "WebSocket", "EventSource", "new Worker", "eval(", "new Function", "import(", "localStorage", "Date.now"];

/*
NATIVE POPUPS (AD68 (3), 2026-11-30). Mirror of the orchestrator's
`native_popups` (generator.rs): what opens a window of its own outside the
post. In Android's posts process a `<select>` opens nothing (its popup has no
window token) and a date field is refused in a sandboxed frame; on iPhone the
same element covers the chat with a system sheet. So posts draw their own:
`<Picker>`, `<Choice>`, `<Counter>` (DESIGNS/android/I1b-surface-spike.md § 6).

Read from the module's SYNTAX TREE, not its text (round 2, 2026-12-02: the
text matcher refused comments, strings, JSX text and a post's own
`confirm`, and each refusal cost the model its one retry):
- a JSX `<select>` / `<datalist>`, or `createElement("select" | "datalist")`;
- an `<input>` whose `type` can yield a popup type (`type="date"`,
  `type={a ? "date" : "text"}`, `type={a || "date"}`; a comparison inside
  it is not a type), and
  `createElement("input", { type: … })` the same;
- a `.showPicker()` call;
- `alert`, `confirm`, `prompt` called bare when the module binds no such
  name anywhere (a declaration, a parameter, a destructured name), or
  through `window`, `globalThis` or `self`.
A type read from data (`type={f.type}`), a spread and a DOM element given
a type by hand are a known residual (POST_DESIGN.md): such a field opens
nothing on Android.
*/

const POPUP_TAGS = ["select", "datalist"];
const POPUP_INPUT_TYPES = ["datetime-local", "date", "time", "month", "week", "color", "file"];
const POPUP_CALLS = ["alert", "confirm", "prompt"];
const GLOBALS = ["window", "globalThis", "self"];

/** A string literal's text, or a template's with nothing substituted. */
const literal = (node) =>
  node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) ? node.text : undefined;

/**
 * Every popup type `node` can YIELD as its value (round 3): a literal, a
 * ternary's two results, both sides of `||` and `??`, the right of `&&`, the
 * last of a comma list, through parentheses, `as`, `satisfies` and `!`. A
 * comparison or a call inside it is not a type: `kind === "date" ? … : …`
 * yields neither "date" nor anything but its branches.
 */
const popupTypesIn = (node, found) => {
  const stack = [node];
  while (stack.length > 0) {
    const n = stack.pop();
    if (!n) continue;
    const text = literal(n);
    if (text !== undefined) {
      if (POPUP_INPUT_TYPES.includes(text)) found.add(text);
    } else if (ts.isJsxExpression(n) || ts.isParenthesizedExpression(n) || ts.isAsExpression(n) || ts.isSatisfiesExpression(n) || ts.isNonNullExpression(n) || ts.isTypeAssertionExpression(n)) {
      stack.push(n.expression);
    } else if (ts.isConditionalExpression(n)) {
      stack.push(n.whenTrue, n.whenFalse);
    } else if (ts.isBinaryExpression(n)) {
      const op = n.operatorToken.kind;
      if (op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.QuestionQuestionToken) stack.push(n.left, n.right);
      else if (op === ts.SyntaxKind.AmpersandAmpersandToken || op === ts.SyntaxKind.CommaToken) stack.push(n.right);
    }
  }
};

/** A member's name: `.name` or `["name"]`. */
const memberName = (node) => {
  if (ts.isPropertyAccessExpression(node)) return node.name.text;
  if (ts.isElementAccessExpression(node)) return literal(node.argumentExpression);
  return undefined;
};

/** Every name the module binds: declarations, parameters, destructured names. */
const boundNames = (sourceFile) => {
  const names = new Set();
  const visit = (n) => {
    if (
      (ts.isVariableDeclaration(n) || ts.isParameter(n) || ts.isBindingElement(n) || ts.isFunctionDeclaration(n) ||
        ts.isFunctionExpression(n) || ts.isClassDeclaration(n) || ts.isClassExpression(n)) &&
      n.name && ts.isIdentifier(n.name)
    ) {
      names.add(n.name.text);
    }
    ts.forEachChild(n, visit);
  };
  visit(sourceFile);
  return names;
};

/** Each native popup the module opens, by the name a model would recognise. */
export const nativePopups = (source) => {
  const file = ts.createSourceFile("app.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const bound = boundNames(file);
  const tags = new Set();
  const types = new Set();
  const calls = new Set();
  let showPicker = false;
  const visit = (n) => {
    if (ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) {
      const name = ts.isIdentifier(n.tagName) ? n.tagName.text : undefined;
      if (POPUP_TAGS.includes(name)) tags.add(name);
      if (name === "input") {
        for (const attribute of n.attributes.properties) {
          if (ts.isJsxAttribute(attribute) && ts.isIdentifier(attribute.name) && attribute.name.text === "type" && attribute.initializer) {
            popupTypesIn(attribute.initializer, types);
          }
        }
      }
    }
    if (ts.isCallExpression(n)) {
      const callee = n.expression;
      const name = ts.isIdentifier(callee) ? callee.text : memberName(callee);
      if (name === "createElement") {
        const tag = literal(n.arguments[0]);
        if (POPUP_TAGS.includes(tag)) tags.add(tag);
        const props = n.arguments[1];
        if (tag === "input" && props && ts.isObjectLiteralExpression(props)) {
          for (const property of props.properties) {
            const key = property.name && (ts.isIdentifier(property.name) ? property.name.text : literal(property.name));
            if (key === "type" && ts.isPropertyAssignment(property)) popupTypesIn(property.initializer, types);
          }
        }
      }
      if (name === "showPicker" && !ts.isIdentifier(callee)) showPicker = true;
      if (POPUP_CALLS.includes(name)) {
        if (ts.isIdentifier(callee) ? !bound.has(name) : ts.isIdentifier(callee.expression) && GLOBALS.includes(callee.expression.text)) {
          calls.add(name);
        }
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(file);
  return [
    ...POPUP_TAGS.filter((tag) => tags.has(tag)).map((tag) => `<${tag}>`),
    ...POPUP_INPUT_TYPES.filter((type) => types.has(type)).map((type) => `<input type="${type}">`),
    ...(showPicker ? ["showPicker()"] : []),
    ...POPUP_CALLS.filter((name) => calls.has(name)).map((name) => `${name}()`),
  ];
};

/** What the model is told, word for word the orchestrator's `ParseError::NativePopup`. */
export const popupProblem = (what) =>
  `the source uses ${what}, which opens a window outside the post: on Android nothing opens, on iPhone it covers the chat. Draw it in the post instead: <Picker> or <Choice> from @spiral/ui for a list, preset <Choice>s or a <Counter> for a date or a time, the post's own words and buttons for a question`;

export const checkSource = (source) => {
  const problems = [];
  // DOES IT PARSE? The artifact ships raw source and the phone transpiles it,
  // so an unclosed tag is published, downloaded, and dies at mount with no
  // trace on the server. One edit in fifty-two did exactly that, at BOTH
  // thinking levels (2026-09-21). Mirrors the orchestrator's `check_parses`,
  // and uses the transpiler that actually runs rather than a second opinion.
  try {
    transform(source, { transforms: ["jsx", "typescript"], filePath: "app.jsx" });
  } catch (e) {
    problems.push(`the source is not valid JSX and cannot run at all: ${String(e.message).split("\n")[0]}`);
    return problems;
  }
  if (source.length > 64 * 1024) problems.push("too large");
  if (!source.includes("export default")) problems.push("no default export");
  for (const line of source.split("\n")) {
    const t = line.trimStart();
    if (!t.startsWith("import ")) continue;
    const m = /from\s+["']([^"']+)["']/.exec(t);
    if (!m) continue;
    if (!ALLOWED.includes(m[1])) problems.push(`forbidden import ${m[1]}`);
    const names = /\{([^}]*)\}/.exec(t)?.[1];
    if (!names) continue;
    const exports = m[1] === "@spiral/sdk" ? SDK : m[1] === "@spiral/ui" ? UI : m[1] === "@spiral/play" ? PLAY : null;
    if (!exports) continue;
    for (const raw of names.split(",")) {
      const name = raw.trim().split(/\s+/)[0];
      if (name && !exports.includes(name)) problems.push(`${name} is not exported by ${m[1]}`);
    }
  }
  for (const f of FORBIDDEN) if (source.includes(f)) problems.push(`uses ${f}`);
  for (const what of nativePopups(source)) problems.push(popupProblem(what));
  // Layout and motion (step 6.10): the box is ≤ 300 px and never scrolls;
  // motion is CSS on transform/opacity, never a JS loop.
  // A bare number is pixels; `300%` or `300cqi` is relative and fine (it was read as 300 px).
  for (const m of source.matchAll(/\b(width|height|minWidth|minHeight)\s*:\s*(\d{3,})(?:\.\d+)?(?![\d.%a-zA-Z])/g)) {
    if (Number(m[2]) >= 160) problems.push(`fixed ${m[1]}: ${m[2]}px will not fit a 225–300 px box; size relative to the box`);
  }
  for (const m of source.matchAll(/\b(width|height)\s*:\s*["'](\d{3,})px["']/g)) {
    if (Number(m[2]) >= 160) problems.push(`fixed ${m[1]}: ${m[2]}px will not fit a 225–300 px box; size relative to the box`);
  }
  if (/overflow(Y|X)?\s*:\s*["'](auto|scroll)["']/.test(source)) problems.push("overflow: auto/scroll — the box never scrolls; use <Fill scroll> (viewer only) or show less");
  if (/\d+(vw|vh|vmin|vmax)\b/.test(source)) problems.push("vw/vh — that is the phone, not the box; use the kit's Stack/Square/Grid or % of the parent");
  // A loop is allowed now (step 6.12) — but through `useFrame`, which waits
  // for the first touch (WebKit throttles rAF in this frame until then) and
  // stops when the post scrolls away. A raw loop does neither.
  if (/requestAnimationFrame/.test(source) && !/useFrame/.test(source)) {
    problems.push("raw requestAnimationFrame — use useFrame from @spiral/sdk (it waits for the first touch and pauses off screen)");
  }
  // The other half of the import check, mirroring the orchestrator: a name
  // USED but never imported compiles, renders, and throws on the first tap.
  const importLines = source.split("\n").filter((l) => l.trimStart().startsWith("import ")).join("\n");
  const imported = (name) => new RegExp(`\\b${name}\\b`).test(importLines);
  for (const name of SDK) {
    const used = name === "Spiral" ? source.includes("Spiral.") : source.includes(`${name}(`);
    if (used && !imported(name)) problems.push(`uses ${name} without importing it from @spiral/sdk`);
  }
  for (const name of UI) {
    if ((source.includes(`<${name} `) || source.includes(`<${name}>`)) && !imported(name)) {
      problems.push(`uses <${name}> without importing it from @spiral/ui`);
    }
  }
  for (const name of PLAY) {
    if (source.includes(`${name}(`) && !imported(name)) problems.push(`uses ${name} without importing it from @spiral/play`);
  }
  if (/path:\s*(""|''|\[\s*\]|\[\s*(""|'')\s*\])/.test(source)) {
    problems.push("the source writes to the WHOLE state (path: \"\"), which replaces everything and loses whatever the other person did between your read and your write — name the path you are changing");
  }
  if (/<button/.test(source)) {
    problems.push("the source builds its own <button>; use <Button>, <Choice> or <Swatch> — a hand-made one comes out too small to hit");
  }
  if (/setInterval\s*\(/.test(source)) {
    problems.push("setInterval — use useFrame for motion, or useNow for a clock");
  }
  // Mirror of `check_lengths_have_units`: `height: "100"` — a length in quotes
  // with no unit, which CSS drops. The model wrote it for "100%" on edits.
  const LENGTHS = ["width", "height", "minWidth", "minHeight", "maxWidth", "maxHeight", "top", "left", "right", "bottom", "inset", "gap", "rowGap", "columnGap", "fontSize", "borderRadius", "padding", "paddingTop", "paddingBottom", "paddingLeft", "paddingRight", "margin", "marginTop", "marginBottom", "marginLeft", "marginRight"];
  for (const m of source.matchAll(new RegExp(`(?<![\\w$])(${LENGTHS.join("|")})\\s*:\\s*(["'])(\\d+(?:\\.\\d*)?|\\.\\d+)\\2`, "g"))) {
    if (Number(m[3]) !== 0) {
      problems.push(`\`${m[1]}: ${m[2]}${m[3]}${m[2]}\` is not a CSS length — a string needs its unit ("100%", "100px"); a bare number is pixels (100); write the one you mean`);
      break;
    }
  }
  // Mirror of `check_no_member_is_written_in`: a Matrix user id in the code.
  // Letters on both sides of the colon, so `@media (`, `@spiral/sdk` and a
  // clock `@12:30` pass; exact on the 263 corpus modules (2026-09-22).
  for (const m of source.matchAll(/@([A-Za-z0-9._=\-/+]+):([A-Za-z0-9.\-]+)/g)) {
    if (/[A-Za-z]/.test(m[1]) && /[A-Za-z]/.test(m[2])) {
      problems.push(`the source names the Matrix user \`${m[0]}\` — a post is read in whatever room it is shown in, so its people come from useRoomMembers(), never from the code; remove the list and read them`);
      break;
    }
  }
  return problems;
};

