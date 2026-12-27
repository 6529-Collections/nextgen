// Mutate one expression at a time. solc indexes UTF-8 bytes, not characters.
const assert = require("node:assert/strict")
const replacements = {
  "+": ["-"], "-": ["+"], "*": ["/"], "/": ["*"], "%": ["/"],
  "&&": ["||"], "||": ["&&"], "==": ["!="], "!=": ["=="],
  "<": ["<=", ">="], "<=": ["<", ">"], ">": [">=", "<="], ">=": [">", "<"],
}

function counterStep(source) {
  return /^(?:(?:\+\+|--)\s*\w+|\w+\s*(?:\+\+|--))\s*;$/.test(source)
}

function generate(file, ast, content) {
  const bytes = Buffer.from(content)
  const cases = []
  const counts = new Map()
  function span(node) {
    const [offset, length] = node.src.split(":").map(Number)
    return { offset, end: offset + length }
  }
  function text(node) {
    const { offset, end } = span(node)
    return bytes.subarray(offset, end).toString()
  }
  function visit(node, method, parent) {
    if (!node || typeof node !== "object") return
    if (node.nodeType === "FunctionDefinition") {
      if (!node.body || !node.name) return
      return visit(node.body, node.name, node)
    }
    // Leave loop control, types, constructors and assembly alone.
    if (["WhileStatement", "ForStatement", "DoWhileStatement"].includes(node.nodeType)) {
      return visit(node.body, method, node)
    }
    if (["InlineAssembly", "VariableDeclaration"].includes(node.nodeType)) return

    function emit(kind, from, to, offset = span(node).offset) {
      const base = file.slice(0, -4) + "." + method + "." + kind
      const index = counts.get(base) || 0
      counts.set(base, index + 1)
      const line = bytes.subarray(0, offset).toString().split("\n").length
      cases.push({ id: base + "." + index, file, method, kind, line, offset, from, to })
    }

    if (method && node.nodeType === "BinaryOperation" && Object.hasOwn(replacements, node.operator)) {
      const op = node.operator
      const left = span(node.leftExpression).end
      const middle = bytes.subarray(left, span(node.rightExpression).offset).toString()
      assert.equal(middle.trim(), op)
      const kind = ["&&", "||"].includes(op) ? "logic" :
        ["+", "-", "*", "/", "%"].includes(op) ? "arithmetic" : "comparison"
      for (const to of replacements[op]) {
        // The fast check already flips strictness at these sites.
        if (kind === "comparison" && text(node).includes("block.timestamp") && op[0] === to[0]) continue
        emit(kind, op, to, left + middle.indexOf(op))
      }
    }
    if (method && node.nodeType === "Literal" && node.kind === "number" &&
        !node.subdenomination && /^\d+$/.test(node.value) &&
        ["BinaryOperation", "Assignment", "IndexAccess", "Return"].includes(parent.nodeType)) {
      const value = BigInt(node.value)
      emit("number", text(node), String(value + 1n))
      if (value > 0n) emit("decrement", text(node), String(value - 1n))
    }
    if (method && node.nodeType === "Literal" && node.kind === "bool" &&
        ["Assignment", "Return"].includes(parent.nodeType)) {
      emit("boolean", text(node), node.value === "true" ? "false" : "true")
    }
    // Default single-value returns. Leave tuples, arrays and literal returns alone.
    if (method && node.nodeType === "Return" && node.expression && node.expression.nodeType !== "Literal") {
      const defaults = { bool: "false", uint256: "0", address: "address(0)", bytes32: "bytes32(0)",
        "string memory": '""', "string storage ref": '""' }
      const type = node.expression.typeDescriptions.typeString
      if (Object.hasOwn(defaults, type)) {
        const start = span(node.expression).offset
        const separator = bytes[start - 1] === "n".charCodeAt(0) ? " " : ""
        emit("readback", text(node.expression), separator + defaults[type], start)
      }
    }
    function omit(kind) {
      const end = span(node).end
      const suffix = bytes.subarray(end, end + 32).toString().match(/^\s*;/)
      assert(suffix, "Missing statement terminator")
      emit(kind, text(node) + suffix[0], "{}")
    }
    if (method && node.nodeType === "EmitStatement") omit("event")
    if (method && node.nodeType === "ExpressionStatement") {
      const expr = node.expression
      if (expr.nodeType === "Assignment" || expr.nodeType === "UnaryOperation" ||
          (expr.nodeType === "FunctionCall" && !["require", "assert", "revert"].includes(expr.expression.name))) {
        omit("statement")
      }
    }
    if (method && node.nodeType === "IfStatement") {
      const condition = text(node.condition)
      emit("branch", condition, "!(" + condition + ")", span(node.condition).offset)
    }
    if (method && node.nodeType === "IndexAccess" && node.indexExpression?.nodeType === "Identifier" &&
        /\[\d*\]/.test(node.baseExpression.typeDescriptions.typeString)) {
      emit("index", text(node.indexExpression), "0", span(node.indexExpression).offset)
    }
    for (const child of Object.values(node)) visit(child, method, node)
  }
  visit(ast)
  // Some functions put the loop step in an unchecked block in the body.
  // Reserve its source ordinal, but never omit a standalone counter update.
  return cases.filter(c => c.kind !== "statement" || !counterStep(c.from))
}

module.exports = generate
module.exports.counterStep = counterStep
