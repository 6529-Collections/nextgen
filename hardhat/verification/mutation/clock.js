// Flip strictness at every relational comparison containing block.timestamp.
// solc's source offsets count UTF-8 bytes, including any CR in a line ending.
const assert = require("node:assert/strict")
const operators = { "<": "<=", "<=": "<", ">": ">=", ">=": ">" }
const selections = {
  freezeCollection: "freezes edits after close",
  setFinalSupply: "freezes edits after close",
  mint: "changes phase at the exact end",
  burnToMint: "accepts internal exchanges",
  burnOrSwapExternalToMint: "changes external exchanges",
  mintAndAuction: "Hardhat requires at least",
  getPrice: "Pricing quotes interpolated",
  participateToAuction: "accepts bids at the extension boundary",
  claimAuction: "refunds the displaced bidder",
}

function clockCases(file, ast, content) {
  const bytes = Buffer.from(content)
  const cases = []
  function visit(node, method) {
    if (!node || typeof node !== "object") return
    if (node.nodeType === "FunctionDefinition") method = node.name
    if (node.nodeType === "BinaryOperation" && Object.hasOwn(operators, node.operator)) {
      const [start, size] = node.src.split(":").map(Number)
      const expression = bytes.subarray(start, start + size).toString()
      if (expression.includes("block.timestamp")) {
        const [left, length] = node.leftExpression.src.split(":").map(Number)
        const [right] = node.rightExpression.src.split(":").map(Number)
        const between = bytes.subarray(left + length, right).toString()
        assert.equal(between.trim(), node.operator)
        const from = node.operator
        const offset = left + length + between.indexOf(from)
        let grep = selections[method]
        if (method === "mint" && expression.includes("public")) grep = "opens and closes on inclusive"
        if (expression.includes("getAuctionStartTime")) grep = "root stores the start"
        assert(grep, "Select a baseline test for " + expression)
        const id = "clock-" + method + "-" + cases.filter(c => c.method === method).length
        cases.push({ id, method, file, expression, offset, from, to: operators[from], grep })
      }
    }
    for (const child of Object.values(node)) visit(child, method)
  }
  visit(ast)
  return cases
}

module.exports = clockCases
