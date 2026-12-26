const assert = require("node:assert/strict")
const { setTimeout: delay } = require("node:timers/promises")
const { Interface, toQuantity } = require("ethers")

// All remote reads are explicit. Never log a provider URL, headers or response bodies.
async function remote(url, options, label) {
  for (let i = 0; i < 4; i++) {
    try {
      const res = await fetch(url, { ...options, signal: AbortSignal.timeout(30000) })
      if (res.ok) return await res.json()
      label = label.split(" HTTP")[0] + " HTTP " + res.status
      if (res.status < 500 && res.status !== 429) break
    } catch { /* Retry transient transport or decoding errors. */ }
    await delay(1500 * (i + 1))
  }
  throw new Error("Could not read " + label)
}

async function rpc(method, ...params) {
  assert(process.env.MAINNET_RPC_URL, "Set MAINNET_RPC_URL to an Ethereum archive RPC")
  await delay(400)
  const url = method === "eth_getLogs" && process.env.MAINNET_LOG_RPC_URL || process.env.MAINNET_RPC_URL
  for (let attempt = 0; attempt < 4; attempt++) {
    const reply = await remote(url, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ method, params, id: 1, jsonrpc: "2.0" }),
    }, method)
    if (reply.result != null) return reply.result
    if (!/pruned|rate limit|capacity/i.test(reply.error?.message)) break
    await delay(2000 * (attempt + 1))
  }
  throw new Error(method + " failed, check archive access and rate limits")
}

async function block(number) {
  const b = await rpc("eth_getBlockByNumber", toQuantity(number), false)
  assert.equal(Number(b.number), number)
  return { number, hash: b.hash, utc: new Date(Number(b.timestamp) * 1000).toISOString() }
}

function reader(address, abi, number) {
  const iface = new Interface(abi)
  return async (name, ...args) => {
    const data = iface.encodeFunctionData(name, args)
    const raw = await rpc("eth_call", { to: address, data }, toQuantity(number))
    const result = iface.decodeFunctionResult(name, raw)
    return result.length === 1 ? result[0] : result
  }
}

async function transaction(hash, address, creation = false) {
  const tx = await rpc("eth_getTransactionByHash", hash)
  const receipt = await rpc("eth_getTransactionReceipt", hash)
  assert.equal(tx.hash, hash)
  assert.equal(receipt.transactionHash, hash)
  assert.equal(receipt.blockHash, tx.blockHash)
  assert.equal(receipt.status, "0x1")
  assert.equal(creation ? receipt.contractAddress : tx.to, address.toLowerCase())
  if (creation) assert.equal(tx.to, null)
  return tx
}

module.exports = { block, rpc, reader, remote, transaction }
